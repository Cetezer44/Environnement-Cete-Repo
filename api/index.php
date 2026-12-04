<?php
// Environnement Cete — point d'entrée unique de l'API (JSON). Route : /api/index.php?r=<action>
declare(strict_types=1);
require __DIR__ . '/lib.php';

set_exception_handler(function (Throwable $e) {
    error_log('[cete] ' . $e->getMessage());
    fail(500, 'Erreur serveur. Réessaie dans un instant.');
});

$route = (string)($_GET['r'] ?? '');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$installed = config() !== null;

if ($route === 'status') {
    $user = null;
    $csrf = null;
    if ($installed) {
        start_session();
        if (!empty($_SESSION['uid'])) {
            $st = db()->prepare('SELECT id, email, name FROM users WHERE id = ?');
            $st->execute([$_SESSION['uid']]);
            $user = $st->fetch() ?: null;
            $csrf = $_SESSION['csrf'] ?? null;
        }
    }
    out(['installed' => $installed, 'user' => $user, 'csrf' => $csrf]);
}

if ($method !== 'POST' && $route !== 'data') fail(405, 'Méthode non autorisée.');
// Les écritures n'acceptent que du JSON envoyé par l'application elle-même.
if ($method === 'POST' && !str_starts_with((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json')) fail(415, 'Format non accepté.');

if ($route === 'setup') {
    if ($installed) fail(409, 'Application déjà installée.');
    $in = body();
    $email = strtolower(trim((string)($in['email'] ?? '')));
    $name = trim((string)($in['name'] ?? ''));
    $pass = (string)($in['password'] ?? '');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail(422, 'Adresse e-mail invalide.');
    if ($name === '') fail(422, 'Indique ton nom.');
    if (strlen($pass) < 12) fail(422, 'Choisis un mot de passe d\'au moins 12 caractères.');
    $db = ['driver' => 'mysql', 'host' => trim((string)($in['db_host'] ?? '')), 'port' => (int)($in['db_port'] ?? 3306) ?: 3306,
        'name' => trim((string)($in['db_name'] ?? '')), 'user' => trim((string)($in['db_user'] ?? '')), 'pass' => (string)($in['db_pass'] ?? '')];
    // Seules les bases de l'hébergement (ou locales) sont acceptées : l'installation ne peut pas être détournée vers une base externe.
    if (!getenv('CETE_SQLITE') && !preg_match('/^([a-z0-9-]+\.)*mysql\.db$|^localhost$|^127\.0\.0\.1$/i', $db['host'])) fail(422, 'Serveur de base de données non autorisé (attendu : une adresse OVH en .mysql.db).');
    if (getenv('CETE_SQLITE')) $db = ['driver' => 'sqlite', 'path' => getenv('CETE_SQLITE')]; // développement local uniquement
    try {
        $pdo = connect($db);
    } catch (Throwable $e) {
        fail(422, 'Connexion à la base impossible. Vérifie le serveur, le nom de la base, l\'utilisateur et le mot de passe.');
    }
    foreach (schema($db['driver']) as $sql) $pdo->exec($sql);
    if ((int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn() > 0) fail(409, 'Cette base contient déjà un compte. Utilise une base vide.');
    $pdo->prepare('INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)')->execute([$email, $name, password_hash($pass, PASSWORD_DEFAULT)]);
    foreach (default_settings($email) as $k => $v) setting_set($k, $v, $pdo);
    setting_set('schema_version', SCHEMA_VERSION, $pdo);
    $php = "<?php\n// Généré par l'installation le " . date('c') . ". Ne pas versionner.\nreturn " . var_export(['db' => $db], true) . ";\n";
    if (file_put_contents(CONFIG_FILE, $php, LOCK_EX) === false) fail(500, 'Impossible d\'écrire config.php sur le serveur.');
    @chmod(CONFIG_FILE, 0600);
    out(['ok' => true]);
}

if (!$installed) fail(503, 'Application non installée.');

if ($route === 'login') {
    start_session();
    $in = body();
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '?');
    $pdo = db();
    $pdo->prepare('DELETE FROM login_attempts WHERE ts < ?')->execute([time() - 900]);
    $st = $pdo->prepare('SELECT COUNT(*) FROM login_attempts WHERE ip = ?');
    $st->execute([$ip]);
    if ((int)$st->fetchColumn() >= 8) fail(429, 'Trop de tentatives. Réessaie dans 15 minutes.');
    $st = $pdo->prepare('SELECT id, email, name, password_hash FROM users WHERE email = ?');
    $st->execute([strtolower(trim((string)($in['email'] ?? '')))]);
    $u = $st->fetch();
    // Vérification systématique pour ne pas révéler si l'adresse existe.
    $hash = $u['password_hash'] ?? '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG';
    if (!password_verify((string)($in['password'] ?? ''), $hash) || !$u) {
        $pdo->prepare('INSERT INTO login_attempts (ip, ts) VALUES (?, ?)')->execute([$ip, time()]);
        fail(401, 'E-mail ou mot de passe incorrect.');
    }
    open_session((int)$u['id'], !empty($in['remember']));
    out(['user' => ['id' => (int)$u['id'], 'email' => $u['email'], 'name' => $u['name']], 'csrf' => $_SESSION['csrf']]);
}

if ($route === 'logout') {
    require_auth(true);
    $_SESSION = [];
    session_destroy();
    setcookie(session_name(), '', ['expires' => 1, 'path' => '/']);
    out(['ok' => true]);
}

if ($route === 'data') {
    require_auth(false);
    $pdo = db();
    $data = [];
    $order = ['clients' => 'ca DESC, name', 'invoices' => 'date DESC, id DESC', 'tasks' => 'position, id', 'transactions' => 'date DESC, id',
        'subscriptions' => 'amount DESC', 'optimisations' => 'position, id'];
    foreach ($order as $e => $by) $data[$e] = $pdo->query("SELECT * FROM $e ORDER BY $by")->fetchAll();
    $numeric = ['id', 'client_id', 'position', 'active', 'done'];
    $decimal = ['ca', 'encours', 'amount_ht', 'amount'];
    foreach ($data as &$rows) {
        foreach ($rows as &$r) {
            foreach ($r as $k => $v) {
                if ($v === null) continue;
                if (in_array($k, $numeric, true)) $r[$k] = (int)$v;
                elseif (in_array($k, $decimal, true)) $r[$k] = (float)$v;
            }
        }
    }
    unset($rows, $r);
    $data['settings'] = [];
    foreach ($pdo->query('SELECT k, v FROM settings')->fetchAll() as $s) $data['settings'][$s['k']] = json_decode($s['v'], true);
    out($data);
}

$uid = require_auth(true);
$in = body();

switch ($route) {
    case 'save':
        $entity = (string)($in['entity'] ?? '');
        if (!isset(ENTITIES[$entity]) || !is_array($in['row'] ?? null)) fail(422, 'Requête invalide.');
        $id = save_row($entity, $in['row']);
        $st = db()->prepare("SELECT * FROM $entity WHERE id = ?");
        $st->execute([$id]);
        out(['row' => $st->fetch() ?: null]);

    case 'delete':
        $entity = (string)($in['entity'] ?? '');
        if (!isset(ENTITIES[$entity])) fail(422, 'Requête invalide.');
        db()->prepare("DELETE FROM $entity WHERE id = ?")->execute([(int)($in['id'] ?? 0)]);
        out(['ok' => true]);

    case 'reorder': // kanban : [{id, col, position}]
        $pdo = db();
        $pdo->beginTransaction();
        $st = $pdo->prepare('UPDATE tasks SET col = ?, position = ? WHERE id = ?');
        foreach ((array)($in['items'] ?? []) as $it) {
            if (!in_array($it['col'] ?? '', ['todo', 'doing', 'review', 'done'], true)) fail(422, 'Colonne invalide.');
            $st->execute([$it['col'], (int)$it['position'], (int)$it['id']]);
        }
        $pdo->commit();
        out(['ok' => true]);

    case 'settings':
        $k = (string)($in['k'] ?? '');
        if (!in_array($k, ['company', 'billing', 'connections', 'notifications'], true) || !is_array($in['v'] ?? null)) fail(422, 'Requête invalide.');
        setting_set($k, $in['v']);
        out(['ok' => true]);

    case 'sync_request': // bouton « Mettre à jour depuis Tiime »
        setting_set('sync_request', ['requestedAt' => date('c')]);
        out(['requestedAt' => date('c')]);

    case 'sync':
        out(['ok' => true, 'stats' => apply_sync($in, db())]);

    case 'import':
        out(['ok' => true, 'stats' => apply_import($in, db())]);

    case 'account':
        $st = db()->prepare('SELECT password_hash FROM users WHERE id = ?');
        $st->execute([$uid]);
        $changesPassword = ($in['password'] ?? '') !== '';
        if ($changesPassword && !password_verify((string)($in['current'] ?? ''), (string)$st->fetchColumn())) fail(422, 'Mot de passe actuel incorrect.');
        $name = trim((string)($in['name'] ?? ''));
        if ($name !== '') db()->prepare('UPDATE users SET name = ? WHERE id = ?')->execute([mb_substr($name, 0, 190), $uid]);
        if (($in['password'] ?? '') !== '') {
            if (strlen((string)$in['password']) < 12) fail(422, 'Choisis un mot de passe d\'au moins 12 caractères.');
            db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([password_hash((string)$in['password'], PASSWORD_DEFAULT), $uid]);
        }
        out(['ok' => true]);
}

fail(404, 'Action inconnue.');
