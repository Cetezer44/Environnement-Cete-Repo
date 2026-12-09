<?php
// Environnement Cete — point d'entrée unique de l'API (JSON). Route : /api/index.php?r=<action>
declare(strict_types=1);
require __DIR__ . '/lib.php';
require __DIR__ . '/google.php';
require __DIR__ . '/documents.php';
require __DIR__ . '/proposals.php';
require __DIR__ . '/site.php';
require __DIR__ . '/mail.php';
require __DIR__ . '/ai.php';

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

if ($method !== 'POST' && !in_array($route, ['data', 'doc_file'], true)) fail(405, 'Méthode non autorisée.');
// Les écritures n'acceptent que du JSON envoyé par l'application elle-même.
// Seules exceptions : l'envoi d'un document de l'espace personnel, d'une image ou d'un mail avec pièces jointes (multipart), toujours protégé par le jeton X-CSRF.
$ctype = (string)($_SERVER['CONTENT_TYPE'] ?? '');
$upload = in_array($route, ['doc_upload', 'prop_upload', 'site_upload', 'mail_send'], true) && str_starts_with($ctype, 'multipart/form-data');
if ($method === 'POST' && !$upload && !str_starts_with($ctype, 'application/json')) fail(415, 'Format non accepté.');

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
    docs_schema($pdo); // tables des modules, sinon absentes d'une installation neuve (la version du schéma est posée juste après)
    props_schema($pdo);
    site_schema($pdo);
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

if ($route === 'doc_file') { // document de l'espace personnel, déchiffré pour l'utilisateur connecté
    require_auth(false);
    doc_send(db(), (int)($_GET['id'] ?? 0), !empty($_GET['dl']));
}

if ($route === 'data') {
    require_auth(false);
    $pdo = db();
    $data = [];
    $order = ['clients' => 'ca DESC, name', 'invoices' => 'date DESC, id DESC', 'tasks' => 'position, id', 'transactions' => 'date DESC, id',
        'subscriptions' => 'amount DESC', 'optimisations' => 'position, id', 'contacts' => 'client_id, position, id'];
    foreach ($order as $e => $by) $data[$e] = $pdo->query("SELECT * FROM $e ORDER BY $by")->fetchAll();
    // Coffre : jamais le mot de passe dans la liste, seulement s'il existe ; il se dévoile un par un (route reveal).
    $data['credentials'] = $pdo->query("SELECT id, client_id, site, login, position, CASE WHEN secret IS NULL OR secret = '' THEN 0 ELSE 1 END AS has_password FROM credentials ORDER BY client_id, position, id")->fetchAll();
    $numeric = ['id', 'client_id', 'position', 'active', 'done', 'has_password'];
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
    foreach ($pdo->query('SELECT k, v FROM settings')->fetchAll() as $s) if (!in_array($s['k'], ['calendars', 'google', 'mail', 'mail_boxes', 'ai'], true)) $data['settings'][$s['k']] = json_decode($s['v'], true);
    $data['google'] = g_public(); // sans secret ni jeton
    $data += docs_public($pdo); // espace personnel : jamais les numéros
    $data += props_public($pdo); // propositions : jamais les mots de passe
    $data += site_public($pdo); // CMS du site cete.studio
    $data['mail'] = mail_public(); // messagerie : jamais le mot de passe
    $data['ai'] = ai_public(); // rédaction assistée : jamais la clé API
    $data['settings']['proposals'] = ($data['settings']['proposals'] ?? []) + props_defaults();
    out($data);
}

$uid = require_auth(true);
$in = $upload ? (json_decode((string)($_POST['data'] ?? ''), true) ?: []) : body();

try {
switch ($route) {
    case 'save':
        $entity = (string)($in['entity'] ?? '');
        if (!isset(ENTITIES[$entity]) || !is_array($in['row'] ?? null)) fail(422, 'Requête invalide.');
        $id = save_row($entity, $in['row']);
        $st = db()->prepare("SELECT * FROM $entity WHERE id = ?");
        $st->execute([$id]);
        out(['row' => $st->fetch() ?: null]);

    case 'credential': // ajout ou modification d'un accès ; mot de passe vide = inchangé
        $pdo = db();
        $id = (int)($in['id'] ?? 0);
        $site = mb_substr(trim((string)($in['site'] ?? '')), 0, 190);
        $login = mb_substr(trim((string)($in['login'] ?? '')), 0, 190);
        $pass = (string)($in['password'] ?? '');
        if ($site === '') fail(422, 'Indique le nom du site.');
        if (strlen($pass) > 500) fail(422, 'Mot de passe trop long.');
        if ($id) {
            $pdo->prepare('UPDATE credentials SET site = ?, login = ? WHERE id = ?')->execute([$site, $login, $id]);
            if ($pass !== '') $pdo->prepare('UPDATE credentials SET secret = ? WHERE id = ?')->execute([vault_seal($pass), $id]);
        } else {
            $cid = (int)($in['client_id'] ?? 0);
            $st = $pdo->prepare('SELECT COUNT(*) FROM clients WHERE id = ?');
            $st->execute([$cid]);
            if (!$st->fetchColumn()) fail(422, 'Client introuvable.');
            $pos = $pdo->prepare('SELECT COALESCE(MAX(position), 0) + 1 FROM credentials WHERE client_id = ?');
            $pos->execute([$cid]);
            $pdo->prepare('INSERT INTO credentials (client_id, site, login, secret, position) VALUES (?, ?, ?, ?, ?)')
                ->execute([$cid, $site, $login, $pass === '' ? '' : vault_seal($pass), (int)$pos->fetchColumn()]);
        }
        out(['ok' => true]);

    case 'credential_delete':
        db()->prepare('DELETE FROM credentials WHERE id = ?')->execute([(int)($in['id'] ?? 0)]);
        out(['ok' => true]);

    case 'calendar': // événements Google Agenda sur une période (≤ 62 jours)
        out(g_events((string)($in['from'] ?? ''), (string)($in['to'] ?? '')));

    case 'google_client':
        out(['google' => g_set_client($in)]);

    case 'google_auth':
        out(['url' => g_auth_url()]);

    case 'google_refresh':
        out(['google' => g_refresh_calendars()]);

    case 'google_toggle':
        out(['google' => g_toggle_calendar((string)($in['id'] ?? ''), !empty($in['on']))]);

    case 'google_disconnect':
        out(['google' => g_disconnect()]);

    case 'doc_import':
        out(doc_import(db(), $in));

    case 'doc_upload':
        if (!$upload) fail(415, 'Envoi de fichier attendu.');
        out(doc_upload(db()));

    case 'doc_save':
        out(doc_save(db(), $in));

    case 'doc_category':
        out(doc_category_save(db(), $in));

    case 'doc_category_move':
        doc_category_move(db(), (int)($in['id'] ?? 0), (int)($in['dir'] ?? 0));
        out(['ok' => true]);

    case 'doc_category_delete':
        doc_category_delete(db(), (int)($in['id'] ?? 0));
        out(['ok' => true]);

    case 'doc_number':
        out(doc_number_save(db(), $in));

    case 'doc_number_delete':
        db()->prepare('DELETE FROM doc_numbers WHERE id = ?')->execute([(int)($in['id'] ?? 0)]);
        out(['ok' => true]);

    case 'doc_reveal':
        out(['value' => doc_reveal(db(), (int)($in['id'] ?? 0))]);

    case 'doc_delete':
        doc_delete(db(), (int)($in['id'] ?? 0));
        out(['ok' => true]);

    case 'prop_save':
        out(prop_save(db(), $in));

    case 'prop_publish':
        out(prop_publish(db(), (int)($in['id'] ?? 0), !empty($in['on'])));

    case 'prop_upload':
        if (!$upload) fail(415, 'Envoi de fichier attendu.');
        out(prop_upload(db()));

    case 'prop_reveal':
        out(['value' => prop_reveal(db(), (int)($in['id'] ?? 0))]);

    case 'prop_duplicate':
        out(prop_duplicate(db(), (int)($in['id'] ?? 0), (string)($in['name'] ?? '')));

    case 'prop_delete':
        prop_delete(db(), (int)($in['id'] ?? 0));
        out(['ok' => true]);

    case 'site_slide_save':
        out(site_slide_save(db(), $in));

    case 'site_slide_delete':
        site_slide_delete(db(), (int)($in['id'] ?? 0));
        out(['ok' => true]);

    case 'site_reorder':
        site_reorder(db(), (array)($in['ids'] ?? []));
        out(['ok' => true]);

    case 'site_upload':
        if (!$upload) fail(415, 'Envoi de fichier attendu.');
        out(site_upload(db()));

    case 'site_settings':
        out(site_settings_save($in));

    case 'mail_settings':
        out(['mail' => mail_save_settings($in)]);

    case 'mail_disconnect':
        out(['mail' => mail_disconnect()]);

    case 'mail_test':
        mail_release();
        out(mail_test());

    case 'mail_folders':
        mail_release();
        out(['folders' => mail_folders(true, !empty($in['fresh'])), 'gmail' => mail_imap()->gmail]);

    case 'ai_settings':
        out(['ai' => ai_save($in)]);

    case 'ai_disconnect':
        out(['ai' => ai_disconnect()]);

    case 'mail_ai_draft':
        out(ai_mail_draft($in));

    case 'mail_move_suggest':
        out(mail_move_suggest($in));

    case 'mail_wrote_today':
        out(mail_wrote_today($in));

    case 'mail_label_create':
        out(mail_label_create($in));

    case 'mail_boot':
        out(mail_boot($in));

    case 'mail_list':
        out(mail_list($in));

    case 'mail_snippets':
        out(mail_snippets($in));

    case 'mail_unread':
        out(mail_unread($in));

    case 'mail_thread':
        out(mail_thread($in));

    case 'mail_text':
        out(mail_text($in));

    case 'mail_action':
        out(mail_action($in));

    case 'mail_send': // JSON, ou multipart (champ « data » + fichiers « files[] ») avec pièces jointes
        $files = [];
        if ($upload && isset($_FILES['files']['name']) && is_array($_FILES['files']['name'])) {
            foreach ($_FILES['files']['name'] as $i => $n) $files[] = ['name' => $n, 'tmp_name' => $_FILES['files']['tmp_name'][$i], 'error' => $_FILES['files']['error'][$i]];
        }
        out(mail_send($in, $files));

    case 'event_save':
        out(g_event_save($in));

    case 'event_delete':
        out(g_event_delete($in));

    case 'reveal': // dévoile un seul mot de passe, à la demande
        $st = db()->prepare('SELECT secret FROM credentials WHERE id = ?');
        $st->execute([(int)($in['id'] ?? 0)]);
        $sealed = $st->fetchColumn();
        if ($sealed === false) fail(404, 'Accès introuvable.');
        out(['password' => vault_open($sealed)]);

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
        if (!in_array($k, ['company', 'billing', 'connections', 'notifications', 'proposals'], true) || !is_array($in['v'] ?? null)) fail(422, 'Requête invalide.');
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
} catch (RuntimeException $e) { // erreurs des modules d'agenda (api_error)
    fail($e->getCode() >= 400 && $e->getCode() < 600 ? $e->getCode() : 500, $e->getMessage());
}

fail(404, 'Action inconnue.');
