<?php
// Environnement Cete — socle de l'API : configuration, base de données, session, réponses JSON.
declare(strict_types=1);

const CONFIG_FILE = __DIR__ . '/../config.php';

// Champs modifiables par entité (liste blanche). Tout le reste est ignoré.
const ENTITIES = [
    'clients' => ['name', 'initials', 'tone', 'contact', 'email', 'status', 'logo', 'ca', 'encours', 'notes', 'dropbox_url', 'figma_url', 'website', 'phone'],
    'contacts' => ['client_id', 'name', 'role', 'email', 'phone', 'position'],
    'invoices' => ['client_id', 'number', 'label', 'date', 'amount_ht', 'status'],
    'tasks' => ['client_id', 'title', 'col', 'tag', 'due_date', 'amount', 'position', 'notes'],
    'transactions' => ['date', 'label', 'category', 'amount'],
    'subscriptions' => ['name', 'usage_label', 'amount', 'active'],
    'optimisations' => ['position', 'title', 'detail', 'gain', 'done'],
];
const SETTING_KEYS = ['company', 'billing', 'connections', 'notifications', 'snapshot', 'sync_request', 'proposals', 'site'];

function config(): ?array
{
    static $cfg = false;
    if ($cfg === false) {
        $cfg = is_file(CONFIG_FILE) ? require CONFIG_FILE : null;
    }
    return $cfg;
}

/**
 * Clé de chiffrement du coffre d'accès : générée au premier usage et ajoutée à config.php (hors dépôt, illisible depuis le web).
 * Les mots de passe sont chiffrés en base (libsodium, secretbox) : une copie de la base seule ne les révèle pas.
 */
function vault_key(): string
{
    static $key = null;
    if ($key !== null) return $key;
    $cfg = config();
    if (!$cfg) fail(503, 'Application non installée.');
    if (!empty($cfg['vault_key'])) return $key = sodium_base642bin($cfg['vault_key'], SODIUM_BASE64_VARIANT_ORIGINAL);
    $new = sodium_crypto_secretbox_keygen();
    $cfg['vault_key'] = sodium_bin2base64($new, SODIUM_BASE64_VARIANT_ORIGINAL);
    $php = "<?php\n// Généré par l'installation. Ne pas versionner. vault_key : clé du coffre d'accès, à conserver.\nreturn " . var_export($cfg, true) . ";\n";
    if (file_put_contents(CONFIG_FILE, $php, LOCK_EX) === false) fail(500, 'Impossible d\'enregistrer la clé du coffre.');
    @chmod(CONFIG_FILE, 0600);
    return $key = $new;
}

function vault_seal(string $plain): string
{
    $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
    return base64_encode($nonce . sodium_crypto_secretbox($plain, $nonce, vault_key()));
}

function vault_open(?string $sealed): string
{
    if ($sealed === null || $sealed === '') return '';
    $raw = base64_decode($sealed, true);
    $n = SODIUM_CRYPTO_SECRETBOX_NONCEBYTES;
    $plain = $raw === false || strlen($raw) <= $n ? false : sodium_crypto_secretbox_open(substr($raw, $n), substr($raw, 0, $n), vault_key());
    if ($plain === false) fail(500, 'Mot de passe illisible (clé du coffre différente).');
    return $plain;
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
        migrate($pdo);
    }
    return $pdo;
}

const SCHEMA_VERSION = 11;

/** Met la base au niveau du code (une requête de contrôle par appel, les modifications ne passent qu'une fois). */
function migrate(PDO $pdo): void
{
    $v = (int)($pdo->query("SELECT v FROM settings WHERE k = 'schema_version'")->fetchColumn() ?: 1);
    if ($v >= SCHEMA_VERSION) return;
    if ($v < 2) { // origine Tiime des brouillons et des tâches créées automatiquement
        foreach (['invoices', 'tasks'] as $t) {
            try { $pdo->exec("ALTER TABLE $t ADD COLUMN source VARCHAR(64) NOT NULL DEFAULT ''"); } catch (Throwable $e) { /* colonne déjà présente */ }
        }
    }
    if ($v < 3) { // notes libres sur les tâches
        try { $pdo->exec('ALTER TABLE tasks ADD COLUMN notes TEXT') ; } catch (Throwable $e) { /* colonne déjà présente */ }
    }
    if ($v < 4) { // coffre d'accès par client (mots de passe chiffrés)
        foreach (schema(($pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite') ? 'sqlite' : 'mysql') as $sql) if (str_contains($sql, 'credentials')) $pdo->exec($sql);
    }
    if ($v < 5) { // raccourcis de la fiche client : dossier Dropbox, fichier Figma, site internet
        foreach (['dropbox_url', 'figma_url', 'website'] as $c) {
            try { $pdo->exec("ALTER TABLE clients ADD COLUMN $c VARCHAR(500) NOT NULL DEFAULT ''"); } catch (Throwable $e) { /* colonne déjà présente */ }
        }
    }
    if ($v < 6) { // contacts : téléphone du contact de facturation + contacts supplémentaires
        try { $pdo->exec("ALTER TABLE clients ADD COLUMN phone VARCHAR(64) NOT NULL DEFAULT ''"); } catch (Throwable $e) { /* colonne déjà présente */ }
        foreach (schema(($pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite') ? 'sqlite' : 'mysql') as $sql) if (str_contains($sql, 'TABLE IF NOT EXISTS contacts')) $pdo->exec($sql);
    }
    if ($v < 8 && function_exists('docs_schema')) docs_schema($pdo); // espace personnel : documents chiffrés, numéros (v7), catégories (v8)
    if ($v < 10 && function_exists('props_schema')) props_schema($pdo); // propositions prospects (v10 : bandeau image)
    if ($v < 11 && function_exists('site_schema')) site_schema($pdo); // CMS du site cete.studio : projets du slider
    setting_set('schema_version', SCHEMA_VERSION, $pdo);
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
        "CREATE TABLE IF NOT EXISTS clients (id $pk, name VARCHAR(190) NOT NULL, initials VARCHAR(4) NOT NULL DEFAULT '', tone VARCHAR(16) NOT NULL DEFAULT 'forest', contact VARCHAR(190) NOT NULL DEFAULT '', email VARCHAR(190) NOT NULL DEFAULT '', status VARCHAR(16) NOT NULL DEFAULT 'actif', logo $long, ca DECIMAL(12,2) NOT NULL DEFAULT 0, encours DECIMAL(12,2) NOT NULL DEFAULT 0, notes TEXT, dropbox_url VARCHAR(500) NOT NULL DEFAULT '', figma_url VARCHAR(500) NOT NULL DEFAULT '', website VARCHAR(500) NOT NULL DEFAULT '', phone VARCHAR(64) NOT NULL DEFAULT '')$end",
        "CREATE TABLE IF NOT EXISTS contacts (id $pk, client_id INT NOT NULL, name VARCHAR(190) NOT NULL DEFAULT '', role VARCHAR(190) NOT NULL DEFAULT '', email VARCHAR(190) NOT NULL DEFAULT '', phone VARCHAR(64) NOT NULL DEFAULT '', position INT NOT NULL DEFAULT 0, FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE)$end",
        "CREATE TABLE IF NOT EXISTS invoices (id $pk, client_id INT NOT NULL, number VARCHAR(32) NOT NULL DEFAULT '', label VARCHAR(255) NOT NULL DEFAULT '', date DATE NULL, amount_ht DECIMAL(12,2) NOT NULL DEFAULT 0, status VARCHAR(16) NOT NULL DEFAULT 'a_facturer', source VARCHAR(64) NOT NULL DEFAULT '', FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE)$end",
        "CREATE TABLE IF NOT EXISTS tasks (id $pk, client_id INT NOT NULL, title VARCHAR(255) NOT NULL, col VARCHAR(16) NOT NULL DEFAULT 'todo', tag VARCHAR(32) NOT NULL DEFAULT '', due_date DATE NULL, amount DECIMAL(12,2) NULL, position INT NOT NULL DEFAULT 0, source VARCHAR(64) NOT NULL DEFAULT '', notes TEXT, FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE)$end",
        "CREATE TABLE IF NOT EXISTS credentials (id $pk, client_id INT NOT NULL, site VARCHAR(190) NOT NULL DEFAULT '', login VARCHAR(190) NOT NULL DEFAULT '', secret TEXT, position INT NOT NULL DEFAULT 0, FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE)$end",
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

/** Erreur métier levée par les modules (agendas) : rattrapable, convertie en réponse JSON par le routeur. */
function api_error(int $code, string $message): never
{
    throw new RuntimeException($message, $code);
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
        } elseif (in_array($f, ['dropbox_url', 'figma_url', 'website'], true)) {
            $v = trim((string)$v);
            if ($v !== '' && !preg_match('#^https?://#i', $v)) $v = 'https://' . $v; // « monsite.fr » suffit
            if ($v !== '' && (strlen($v) > 500 || !filter_var($v, FILTER_VALIDATE_URL))) fail(422, 'Lien invalide.');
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
    if (in_array($entity, ['tasks', 'invoices', 'contacts'], true) && (!$id || array_key_exists('client_id', $clean))) {
        $st = $pdo->prepare('SELECT COUNT(*) FROM clients WHERE id = ?');
        $st->execute([$clean['client_id'] ?? 0]);
        if (!$st->fetchColumn()) {
            fail(422, ['tasks' => 'Une tâche ne peut pas être créée sans client.', 'invoices' => 'Une facture doit être reliée à un client.', 'contacts' => 'Un contact doit être relié à un client.'][$entity]);
        }
    }
    if ($entity === 'tasks' && !$id && ($clean['title'] ?? '') === '') fail(422, 'Le titre de la tâche est obligatoire.');
    if ($entity === 'contacts' && !$id && ($clean['name'] ?? '') === '' && ($clean['email'] ?? '') === '') fail(422, 'Indique au moins un nom ou un e-mail.');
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
    $provided = isset($d['months']) || isset($d['m' . substr((string)$year, 2)]); // sinon : totaux recalculés depuis les factures en base
    $months = $d['months'] ?? [];
    foreach ([$year => 'm' . substr((string)$year, 2), $year - 1 => 'm' . substr((string)($year - 1), 2)] as $y => $legacy) {
        if (!isset($months[$y]) && isset($d[$legacy])) $months[$y] = $d[$legacy];
    }
    foreach ($months as $y => $list) {
        if (!is_array($list) || count($list) !== 12) fail(422, "Lecture Tiime invalide : 12 mois attendus pour $y.");
        $months[$y] = array_map(fn($v) => round((float)$v, 2), array_values($list));
    }
    if ($provided && !isset($months[$year])) fail(422, "Lecture Tiime invalide : mois de l'année $year manquants.");
    $snap = $provided ? [] : (setting_get('snapshot') ?: []); // lecture partielle : on garde les valeurs non relues
    $snap = ['asOf' => (string)($d['asOf'] ?? date('c')), 'year' => $year, 'months' => $provided ? $months : ($snap['months'] ?? [])] + $snap;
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
        $rows = array_values(array_filter($d['transactions'], fn($t) => is_array($t) && !empty($t['date']) && isset($t['label'])));
        if (($d['transactions_mode'] ?? 'replace') === 'merge') {
            // Lecture partielle (dernières opérations) : on ne remplace que la période couverte.
            $pdo->prepare('DELETE FROM transactions WHERE date >= ?')->execute([min(array_column($rows, 'date'))]);
        } else {
            $pdo->exec('DELETE FROM transactions');
        }
        foreach ($rows as $tx) {
            save_row('transactions', $tx, $pdo);
            $stats['transactions']++;
        }
    }
    if (isset($d['drafts']) && is_array($d['drafts'])) $stats += sync_drafts($d['drafts'], $pdo);
    if (!$provided) $snap = recompute($snap, $pdo);
    setting_set('snapshot', $snap, $pdo);
    setting_set('sync_request', ['requestedAt' => null], $pdo);
    $pdo->commit();
    return $stats;
}

/**
 * Brouillons de facture lus dans Tiime. Un brouillon nouveau, issu d'un devis, crée une tâche « À faire » reliée au client.
 * Un brouillon qui a disparu de Tiime (facture émise ou supprimée) est retiré ; la tâche, elle, reste.
 */
function sync_drafts(array $drafts, PDO $pdo): array
{
    $stats = ['drafts' => 0, 'tasks_created' => 0];
    $keep = [];
    foreach ($drafts as $dr) {
        if (!is_array($dr) || empty($dr['client'])) continue;
        $cid = client_id_by_name($pdo, (string)$dr['client']);
        $label = mb_substr(trim((string)($dr['label'] ?? '')), 0, 250);
        $amount = round((float)($dr['amount_ht'] ?? 0), 2);
        $quote = preg_replace('/\D/', '', (string)($dr['quote'] ?? ''));
        // Même client et même montant : c'est le même brouillon (déjà connu, ou saisi à la main avant cette lecture).
        $st = $pdo->prepare("SELECT id FROM invoices WHERE status = 'brouillon' AND client_id = ? AND ABS(amount_ht - ?) < 0.005 ORDER BY id");
        $st->execute([$cid, $amount]);
        $known = array_values(array_diff(array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN)), $keep));
        $id = $known[0] ?? 0;
        if ($known) {
            $pdo->prepare("UPDATE invoices SET source = 'tiime', label = ? WHERE id = ?")->execute([$label, $id]);
            $keep[] = $id;
            $stats['drafts']++;
            continue;
        }
        $pdo->prepare("INSERT INTO invoices (client_id, number, label, date, amount_ht, status, source) VALUES (?, '', ?, NULL, ?, 'brouillon', 'tiime')")->execute([$cid, $label, $amount]);
        $keep[] = (int)$pdo->lastInsertId();
        $stats['drafts']++;
        if ($quote === '') continue; // seul un brouillon issu d'un devis ouvre une tâche
        $source = 'tiime-devis:' . $quote;
        $st = $pdo->prepare('SELECT COUNT(*) FROM tasks WHERE source = ?');
        $st->execute([$source]);
        if ($st->fetchColumn()) continue;
        $pos = (int)$pdo->query('SELECT COALESCE(MAX(position), 0) FROM tasks')->fetchColumn() + 1;
        $pdo->prepare("INSERT INTO tasks (client_id, title, col, tag, due_date, amount, position, source) VALUES (?, ?, 'todo', 'Normale', NULL, ?, ?, ?)")
            ->execute([$cid, mb_substr($label !== '' ? $label : 'Devis n° ' . $quote, 0, 250), $amount, $pos, $source]);
        $stats['tasks_created']++;
    }
    $gone = $pdo->query("SELECT id FROM invoices WHERE status = 'brouillon' AND source = 'tiime'")->fetchAll(PDO::FETCH_COLUMN);
    foreach (array_diff(array_map('intval', $gone), $keep) as $id) $pdo->prepare('DELETE FROM invoices WHERE id = ?')->execute([$id]);
    return $stats;
}

/** Recalcule totaux mensuels, CA et encours par client et URSSAF de l'année à partir de la base (lecture partielle de Tiime). */
function recompute(array $snap, PDO $pdo): array
{
    $year = (int)$snap['year'];
    $months = [];
    $ca = [];
    $due = [];
    $n = 0;
    $small = 0;
    foreach ($pdo->query("SELECT client_id, label, date, amount_ht, status FROM invoices WHERE status <> 'brouillon' AND status <> 'a_facturer' AND date IS NOT NULL") as $i) {
        $y = (int)substr((string)$i['date'], 0, 4);
        $m = (int)substr((string)$i['date'], 5, 2) - 1;
        $amount = (float)$i['amount_ht'];
        $months[$y] ??= array_fill(0, 12, 0.0);
        $months[$y][$m] += $amount;
        if ($y === $year) {
            $ca[$i['client_id']] = ($ca[$i['client_id']] ?? 0) + $amount;
            if ($i['status'] !== 'annulee' && !preg_match('/^(Avoir|Acompte) · /u', (string)$i['label'])) {
                $n++;
                if ($amount < 300) $small++;
            }
        }
        if ($i['status'] === 'envoyee') $due[$i['client_id']] = ($due[$i['client_id']] ?? 0) + $amount;
    }
    krsort($months);
    $snap['months'] = array_map(fn($l) => array_map(fn($v) => round($v, 2), $l), $months);
    $snap['months'][$year] ??= array_fill(0, 12, 0.0);
    $pdo->exec('UPDATE clients SET ca = 0, encours = 0');
    $st = $pdo->prepare('UPDATE clients SET ca = ?, encours = ? WHERE id = ?');
    foreach (array_unique([...array_keys($ca), ...array_keys($due)]) as $cid) $st->execute([round($ca[$cid] ?? 0, 2), round($due[$cid] ?? 0, 2), $cid]);
    $snap['unpaidHT'] = round(array_sum($due), 2);
    $snap['nInv'] = $n;
    $snap['small'] = $small;
    $urssaf = 0.0;
    $count = 0;
    $st = $pdo->prepare('SELECT label, category, amount FROM transactions WHERE amount < 0 AND date >= ? AND date <= ?');
    $st->execute(["$year-01-01", "$year-12-31"]);
    foreach ($st as $t) {
        if (stripos($t['label'] . ' ' . $t['category'], 'urssaf') !== false) { $urssaf -= (float)$t['amount']; $count++; }
    }
    if ($count) { $snap['urssaf'] = round($urssaf, 2); $snap['urssafDetail'] = "$count prélèvements en $year"; }
    return $snap;
}

/** Import d'un jeu de données complet (remplace le contenu existant). Les références client se font par nom. */
function apply_import(array $d, PDO $pdo): array
{
    $stats = [];
    $pdo->beginTransaction();
    if (isset($d['clients']) && is_array($d['clients']) && (int)$pdo->query('SELECT (SELECT COUNT(*) FROM credentials) + (SELECT COUNT(*) FROM contacts)')->fetchColumn() > 0) {
        fail(409, 'Import refusé : remplacer les clients effacerait les accès et les contacts enregistrés dans leurs fiches.');
    }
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
