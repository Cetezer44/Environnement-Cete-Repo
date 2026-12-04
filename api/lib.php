<?php
// Environnement Cete — socle de l'API : configuration, base de données, session, réponses JSON.
declare(strict_types=1);

const CONFIG_FILE = __DIR__ . '/../config.php';

// Champs modifiables par entité (liste blanche). Tout le reste est ignoré.
const ENTITIES = [
    'clients' => ['name', 'initials', 'tone', 'contact', 'email', 'status', 'logo', 'ca', 'encours', 'notes'],
    'invoices' => ['client_id', 'number', 'label', 'date', 'amount_ht', 'status'],
    'tasks' => ['client_id', 'title', 'col', 'tag', 'due_date', 'amount', 'position'],
    'transactions' => ['date', 'label', 'category', 'amount'],
    'subscriptions' => ['name', 'usage_label', 'amount', 'active'],
    'optimisations' => ['position', 'title', 'detail', 'gain', 'done'],
];
const SETTING_KEYS = ['company', 'billing', 'connections', 'notifications', 'snapshot', 'sync_request'];

function config(): ?array
{
    static $cfg = false;
    if ($cfg === false) {
        $cfg = is_file(CONFIG_FILE) ? require CONFIG_FILE : null;
    }
    return $cfg;
}

function connect(array $db): PDO
{
    $opt = [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false];
    if (($db['driver'] ?? 'mysql') === 'sqlite') {
        $pdo = new PDO('sqlite:' . $db['path'], null, null, $opt);
        $pdo->exec('PRAGMA foreign_keys = ON');
        return $pdo;
    }
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $db['host'], (int)($db['port'] ?? 3306), $db['name']);
    return new PDO($dsn, $db['user'], $db['pass'], $opt);
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $cfg = config();
        if (!$cfg) fail(503, 'Application non installée.');
        $pdo = connect($cfg['db']);
    }
    return $pdo;
}

function schema(string $driver): array
{
    $pk = $driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $end = $driver === 'sqlite' ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    $long = $driver === 'sqlite' ? 'TEXT' : 'MEDIUMTEXT';
    return [
        "CREATE TABLE IF NOT EXISTS users (id $pk, email VARCHAR(190) NOT NULL UNIQUE, name VARCHAR(190) NOT NULL, password_hash VARCHAR(255) NOT NULL)$end",
        "CREATE TABLE IF NOT EXISTS settings (k VARCHAR(64) PRIMARY KEY, v $long NOT NULL)$end",
        "CREATE TABLE IF NOT EXISTS login_attempts (id $pk, ip VARCHAR(64) NOT NULL, ts INT NOT NULL)$end",
        "CREATE TABLE IF NOT EXISTS clients (id $pk, name VARCHAR(190) NOT NULL, initials VARCHAR(4) NOT NULL DEFAULT '', tone VARCHAR(16) NOT NULL DEFAULT 'forest', contact VARCHAR(190) NOT NULL DEFAULT '', email VARCHAR(190) NOT NULL DEFAULT '', status VARCHAR(16) NOT NULL DEFAULT 'actif', logo $long, ca DECIMAL(12,2) NOT NULL DEFAULT 0, encours DECIMAL(12,2) NOT NULL DEFAULT 0, notes TEXT)$end",
        "CREATE TABLE IF NOT EXISTS invoices (id $pk, client_id INT NOT NULL, number VARCHAR(32) NOT NULL DEFAULT '', label VARCHAR(255) NOT NULL DEFAULT '', date DATE NULL, amount_ht DECIMAL(12,2) NOT NULL DEFAULT 0, status VARCHAR(16) NOT NULL DEFAULT 'a_facturer', FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE)$end",
        "CREATE TABLE IF NOT EXISTS tasks (id $pk, client_id INT NOT NULL, title VARCHAR(255) NOT NULL, col VARCHAR(16) NOT NULL DEFAULT 'todo', tag VARCHAR(32) NOT NULL DEFAULT '', due_date DATE NULL, amount DECIMAL(12,2) NULL, position INT NOT NULL DEFAULT 0, FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE)$end",
        "CREATE TABLE IF NOT EXISTS transactions (id $pk, date DATE NOT NULL, label VARCHAR(190) NOT NULL, category VARCHAR(190) NOT NULL DEFAULT '', amount DECIMAL(12,2) NOT NULL)$end",
        "CREATE TABLE IF NOT EXISTS subscriptions (id $pk, name VARCHAR(190) NOT NULL, usage_label VARCHAR(190) NOT NULL DEFAULT '', amount DECIMAL(12,2) NOT NULL DEFAULT 0, active TINYINT NOT NULL DEFAULT 1)$end",
        "CREATE TABLE IF NOT EXISTS optimisations (id $pk, position INT NOT NULL DEFAULT 0, title VARCHAR(255) NOT NULL, detail VARCHAR(255) NOT NULL DEFAULT '', gain VARCHAR(64) NOT NULL DEFAULT '', done TINYINT NOT NULL DEFAULT 0)$end",
    ];
}

function out($data, int $code = 200): never
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(int $code, string $message): never
{
    out(['error' => $message], $code);
}

function body(): array
{
    $raw = file_get_contents('php://input') ?: '';
    if (strlen($raw) > 3_000_000) fail(413, 'Envoi trop volumineux.');
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function start_session(bool $remember = false): void
{
    if (session_status() === PHP_SESSION_ACTIVE) return;
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    session_name('cete_session');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Lax']);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.gc_maxlifetime', (string)(30 * 86400));
    session_start();
    // Expiration côté serveur : 12 h par défaut, 30 jours avec « Rester connecté ».
    if (isset($_SESSION['uid'])) {
        $ttl = !empty($_SESSION['remember']) ? 30 * 86400 : 12 * 3600;
        if (time() - (int)($_SESSION['seen'] ?? 0) > $ttl) {
            $_SESSION = [];
            session_regenerate_id(true);
        } else {
            $_SESSION['seen'] = time();
        }
    }
}

function open_session(int $uid, bool $remember): void
{
    session_regenerate_id(true);
    $_SESSION = ['uid' => $uid, 'remember' => $remember, 'seen' => time(), 'csrf' => bin2hex(random_bytes(24))];
    if ($remember) {
        $p = session_get_cookie_params();
        setcookie(session_name(), session_id(), ['expires' => time() + 30 * 86400, 'path' => '/', 'secure' => $p['secure'], 'httponly' => true, 'samesite' => 'Lax']);
    }
}

function require_auth(bool $write): int
{
    start_session();
    if (empty($_SESSION['uid'])) fail(401, 'Connexion requise.');
    if ($write && !hash_equals((string)($_SESSION['csrf'] ?? ''), (string)($_SERVER['HTTP_X_CSRF'] ?? ''))) {
        fail(403, 'Jeton de sécurité invalide. Recharge la page.');
    }
    return (int)$_SESSION['uid'];
}

function setting_get(string $k)
{
    $st = db()->prepare('SELECT v FROM settings WHERE k = ?');
    $st->execute([$k]);
    $v = $st->fetchColumn();
    return $v === false ? null : json_decode((string)$v, true);
}

function setting_set(string $k, $v, ?PDO $pdo = null): void
{
    $pdo ??= db();
    $pdo->prepare('DELETE FROM settings WHERE k = ?')->execute([$k]);
    $pdo->prepare('INSERT INTO settings (k, v) VALUES (?, ?)')->execute([$k, json_encode($v, JSON_UNESCAPED_UNICODE)]);
}

function clean_row(string $entity, array $row): array
{
    $clean = [];
    foreach (ENTITIES[$entity] as $f) {
        if (!array_key_exists($f, $row)) continue;
        $v = $row[$f];
        if (in_array($f, ['date', 'due_date'], true)) {
            $v = ($v === null || $v === '') ? null : (preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$v) ? $v : fail(422, 'Date invalide.'));
        } elseif (in_array($f, ['ca', 'encours', 'amount_ht'], true) || ($f === 'amount' && $entity !== 'tasks')) {
            $v = round((float)$v, 2);
        } elseif ($f === 'amount') {
            $v = ($v === null || $v === '') ? null : round((float)$v, 2);
        } elseif (in_array($f, ['client_id', 'position', 'active', 'done'], true)) {
            $v = (int)$v;
        } elseif ($f === 'logo') {
            $v = (string)$v;
            if ($v !== '' && !preg_match('#^data:image/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$#', $v)) fail(422, 'Logo invalide.');
            if (strlen($v) > 400_000) fail(422, 'Logo trop lourd (300 Ko maximum).');
        } else {
            $v = mb_substr(trim((string)$v), 0, $f === 'notes' ? 4000 : 250);
        }
        $clean[$f] = $v;
    }
    return $clean;
}

function initials(string $name): string
{
    $words = preg_split('/\s+/', trim(preg_replace('/^(the|la|le|les)\s+/i', '', $name))) ?: [];
    $ini = count($words) > 1 ? mb_substr($words[0], 0, 1) . mb_substr($words[1], 0, 1) : mb_substr($words[0] ?? '?', 0, 2);
    return mb_strtoupper($ini);
}

/** Insère ou met à jour une ligne ; applique les règles métier (tâche toujours reliée à un client existant). */
function save_row(string $entity, array $row, ?PDO $pdo = null): int
{
    $pdo ??= db();
    $id = isset($row['id']) ? (int)$row['id'] : 0;
    $clean = clean_row($entity, $row);
    if ($entity === 'clients') {
        if (!$id && ($clean['name'] ?? '') === '') fail(422, 'Le nom du client est obligatoire.');
        if (isset($clean['name']) && ($clean['initials'] ?? '') === '') $clean['initials'] = initials($clean['name']);
    }
    if (in_array($entity, ['tasks', 'invoices'], true) && (!$id || array_key_exists('client_id', $clean))) {
        $st = $pdo->prepare('SELECT COUNT(*) FROM clients WHERE id = ?');
        $st->execute([$clean['client_id'] ?? 0]);
        if (!$st->fetchColumn()) {
            fail(422, $entity === 'tasks' ? 'Une tâche ne peut pas être créée sans client.' : 'Une facture doit être reliée à un client.');
        }
    }
    if ($entity === 'tasks' && !$id && ($clean['title'] ?? '') === '') fail(422, 'Le titre de la tâche est obligatoire.');
    if (!$clean) return $id;
    if ($id) {
        $set = implode(', ', array_map(fn($f) => "$f = ?", array_keys($clean)));
        $pdo->prepare("UPDATE $entity SET $set WHERE id = ?")->execute([...array_values($clean), $id]);
        return $id;
    }
    $cols = implode(', ', array_keys($clean));
    $marks = implode(', ', array_fill(0, count($clean), '?'));
    $pdo->prepare("INSERT INTO $entity ($cols) VALUES ($marks)")->execute(array_values($clean));
    return (int)$pdo->lastInsertId();
}

function client_id_by_name(PDO $pdo, string $name, bool $create = true): int
{
    $st = $pdo->prepare('SELECT id FROM clients WHERE LOWER(name) = LOWER(?)');
    $st->execute([trim($name)]);
    $id = $st->fetchColumn();
    if ($id) return (int)$id;
    return $create ? save_row('clients', ['name' => $name, 'tone' => ['forest', 'taupe', 'light', 'dark'][abs(crc32($name)) % 4]], $pdo) : 0;
}

/**
 * Applique une lecture de Tiime : instantané chiffré + mise à jour des clients (CA, encours) et des factures (par numéro).
 * Format accepté : { asOf, year, months: {"2026":[12], "2025":[12]}, treso, dueTTC, unpaidHT, tvaEst, urssaf,
 *   clients: [[nom, CA HT]], unpaid: [[nom, encours HT]], invoices: [{number, client, label, date, amount_ht, status}],
 *   transactions: [{date, label, category, amount}] }
 */
function apply_sync(array $d, PDO $pdo): array
{
    $year = (int)($d['year'] ?? date('Y'));
    $months = $d['months'] ?? [];
    foreach ([$year => 'm' . substr((string)$year, 2), $year - 1 => 'm' . substr((string)($year - 1), 2)] as $y => $legacy) {
        if (!isset($months[$y]) && isset($d[$legacy])) $months[$y] = $d[$legacy];
    }
    foreach ($months as $y => $list) {
        if (!is_array($list) || count($list) !== 12) fail(422, "Lecture Tiime invalide : 12 mois attendus pour $y.");
        $months[$y] = array_map(fn($v) => round((float)$v, 2), array_values($list));
    }
    if (!isset($months[$year])) fail(422, "Lecture Tiime invalide : mois de l'année $year manquants.");
    $snap = ['asOf' => (string)($d['asOf'] ?? date('c')), 'year' => $year, 'months' => $months];
    foreach (['treso', 'dueTTC', 'unpaidHT', 'tvaEst', 'urssaf', 'draft', 'nInv', 'small', 'median'] as $k) {
        if (isset($d[$k]) && is_numeric($d[$k])) $snap[$k] = round((float)$d[$k], 2);
    }
    foreach (['urssafDetail', 'tvaDetail'] as $k) {
        if (isset($d[$k])) $snap[$k] = mb_substr((string)$d[$k], 0, 120);
    }
    $stats = ['clients' => 0, 'invoices' => 0, 'transactions' => 0];
    $pdo->beginTransaction();
    if (isset($d['clients']) && is_array($d['clients'])) {
        $pdo->exec('UPDATE clients SET ca = 0');
        foreach ($d['clients'] as [$name, $ca]) {
            $pdo->prepare('UPDATE clients SET ca = ? WHERE id = ?')->execute([round((float)$ca, 2), client_id_by_name($pdo, (string)$name)]);
            $stats['clients']++;
        }
    }
    if (isset($d['unpaid']) && is_array($d['unpaid'])) {
        $pdo->exec('UPDATE clients SET encours = 0');
        foreach ($d['unpaid'] as [$name, $amount]) {
            $pdo->prepare('UPDATE clients SET encours = ? WHERE id = ?')->execute([round((float)$amount, 2), client_id_by_name($pdo, (string)$name)]);
        }
    }
    foreach ((array)($d['invoices'] ?? []) as $inv) {
        if (!is_array($inv) || empty($inv['number']) || empty($inv['client'])) continue;
        $inv['client_id'] = client_id_by_name($pdo, (string)$inv['client']);
        $st = $pdo->prepare('SELECT id FROM invoices WHERE number = ?');
        $st->execute([(string)$inv['number']]);
        if ($id = $st->fetchColumn()) $inv['id'] = (int)$id; else unset($inv['id']);
        save_row('invoices', $inv, $pdo);
        $stats['invoices']++;
    }
    if (isset($d['transactions']) && is_array($d['transactions']) && $d['transactions']) {
        $pdo->exec('DELETE FROM transactions');
        foreach ($d['transactions'] as $tx) {
            if (is_array($tx) && !empty($tx['date']) && isset($tx['label'])) {
                save_row('transactions', $tx, $pdo);
                $stats['transactions']++;
            }
        }
    }
    setting_set('snapshot', $snap, $pdo);
    setting_set('sync_request', ['requestedAt' => null], $pdo);
    $pdo->commit();
    return $stats;
}

/** Import d'un jeu de données complet (remplace le contenu existant). Les références client se font par nom. */
function apply_import(array $d, PDO $pdo): array
{
    $stats = [];
    $pdo->beginTransaction();
    foreach (['tasks', 'invoices', 'transactions', 'subscriptions', 'optimisations', 'clients'] as $e) {
        if (isset($d[$e]) && is_array($d[$e])) $pdo->exec("DELETE FROM $e");
    }
    foreach (['clients', 'invoices', 'tasks', 'transactions', 'subscriptions', 'optimisations'] as $e) {
        if (!isset($d[$e]) || !is_array($d[$e])) continue;
        $n = 0;
        foreach ($d[$e] as $i => $row) {
            if (!is_array($row)) continue;
            unset($row['id']);
            if (in_array($e, ['invoices', 'tasks'], true)) {
                if (empty($row['client'])) continue;
                $row['client_id'] = client_id_by_name($pdo, (string)$row['client']);
            }
            if (in_array($e, ['tasks', 'optimisations'], true) && !isset($row['position'])) $row['position'] = $i + 1;
            save_row($e, $row, $pdo);
            $n++;
        }
        $stats[$e] = $n;
    }
    foreach (['company', 'billing', 'connections', 'notifications'] as $k) {
        if (isset($d['settings'][$k]) && is_array($d['settings'][$k])) setting_set($k, $d['settings'][$k], $pdo);
    }
    $pdo->commit();
    if (isset($d['snapshot']) && is_array($d['snapshot'])) $stats['snapshot'] = apply_sync($d['snapshot'], $pdo);
    return $stats;
}

function default_settings(string $email): array
{
    return [
        'company' => ['name' => '', 'legal' => '', 'siren' => '', 'vat' => '', 'seat' => '', 'email' => $email],
        'billing' => ['delay' => '30 jours', 'deposit' => '30 %', 'minimum' => '300 € HT', 'vat_rate' => '20 %'],
        'connections' => [],
        'notifications' => [],
        'sync_request' => ['requestedAt' => null],
    ];
}
