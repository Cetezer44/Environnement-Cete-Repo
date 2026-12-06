<?php
// Environnement Cete — Propositions prospects : pages de présentation d'un projet (identité visuelle, site Webflow, Shopify…)
// rédigées dans l'outil et publiées sur /p/<adresse>, avec un mot de passe facultatif.
// Le contenu est un JSON structuré (sections du modèle « projets clients » du site Cété Studio), rendu côté serveur par p.php.
// Couverture, logo et bandeau : fichiers dans private/proposals (inaccessible depuis le web), servis par p.php aux seuls visiteurs autorisés.
// Le mot de passe est chiffré par le coffre (et non haché) pour pouvoir le recopier au moment de l'envoyer au client.
declare(strict_types=1);

const PROP_IMG_MAX = 10_000_000;
const PROP_IMG_MIMES = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp', 'image/svg+xml' => 'svg'];
const PROP_CONTENT_MAX = 600_000;

const PROP_IMG_KINDS = ['cover', 'logo', 'banner'];

function props_dir(): string
{
    $dir = __DIR__ . '/../private/proposals';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
        @file_put_contents(__DIR__ . '/../private/.htaccess', "Require all denied\n");
    }
    return $dir;
}

function props_schema(PDO $pdo): void
{
    $sqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $long = $sqlite ? 'TEXT' : 'MEDIUMTEXT';
    $end = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    $pdo->exec("CREATE TABLE IF NOT EXISTS proposals (id $pk, client_id INT NULL, name VARCHAR(190) NOT NULL, slug VARCHAR(120) NOT NULL UNIQUE,
        services VARCHAR(120) NOT NULL DEFAULT '', status VARCHAR(16) NOT NULL DEFAULT 'draft', secret TEXT, content $long,
        cover VARCHAR(120) NOT NULL DEFAULT '', logo VARCHAR(120) NOT NULL DEFAULT '', views INT NOT NULL DEFAULT 0, last_view VARCHAR(32) NOT NULL DEFAULT '',
        created_at VARCHAR(32) NOT NULL DEFAULT '', updated_at VARCHAR(32) NOT NULL DEFAULT '', published_at VARCHAR(32) NOT NULL DEFAULT '',
        banner VARCHAR(120) NOT NULL DEFAULT '')$end");
    // v10 : bandeau image entre l'arborescence et le référencement (colonne ajoutée aux tables existantes).
    $cols = $sqlite ? array_column($pdo->query('PRAGMA table_info(proposals)')->fetchAll(), 'name')
        : $pdo->query('SHOW COLUMNS FROM proposals')->fetchAll(PDO::FETCH_COLUMN);
    if (!in_array('banner', $cols, true)) $pdo->exec("ALTER TABLE proposals ADD COLUMN banner VARCHAR(120) NOT NULL DEFAULT ''");
}

function prop_slugify(string $s): string
{
    $s = strtolower((string)preg_replace('/[\x{0300}-\x{036f}]/u', '', Normalizer::normalize($s, Normalizer::FORM_D) ?: $s));
    $s = trim((string)preg_replace('/[^a-z0-9]+/', '-', $s), '-');
    return substr($s, 0, 80) ?: 'proposition';
}

/** Adresse publique : nom du prospect + 4 caractères aléatoires, pour qu'elle ne se devine pas. */
function prop_new_slug(PDO $pdo, string $name): string
{
    $base = prop_slugify($name);
    do {
        $slug = $base . '-' . substr(str_shuffle(str_repeat('abcdefghjkmnpqrstuvwxyz23456789', 2)), 0, 4);
        $st = $pdo->prepare('SELECT COUNT(*) FROM proposals WHERE slug = ?');
        $st->execute([$slug]);
    } while ($st->fetchColumn());
    return $slug;
}

function prop_get(PDO $pdo, int $id): array
{
    $st = $pdo->prepare('SELECT * FROM proposals WHERE id = ?');
    $st->execute([$id]);
    $p = $st->fetch();
    if (!$p) api_error(404, 'Proposition introuvable.');
    return $p;
}

function prop_public_row(array $p): array
{
    $content = json_decode((string)($p['content'] ?? ''), true);
    return ['id' => (int)$p['id'], 'client_id' => $p['client_id'] === null ? null : (int)$p['client_id'], 'name' => $p['name'], 'slug' => $p['slug'],
        'services' => array_values(array_filter(explode(',', (string)$p['services']))), 'status' => $p['status'],
        'has_password' => !empty($p['secret']) ? 1 : 0, 'content' => is_array($content) ? $content : new stdClass(),
        'cover' => $p['cover'] !== '' ? 1 : 0, 'logo' => $p['logo'] !== '' ? 1 : 0, 'banner' => ($p['banner'] ?? '') !== '' ? 1 : 0,
        'img_v' => substr(md5($p['cover'] . $p['logo'] . ($p['banner'] ?? '')), 0, 8),
        'views' => (int)$p['views'], 'last_view' => $p['last_view'], 'created_at' => $p['created_at'], 'updated_at' => $p['updated_at'], 'published_at' => $p['published_at']];
}

/** Liste pour l'application : jamais le mot de passe, seulement s'il existe. */
function props_public(PDO $pdo): array
{
    $rows = $pdo->query('SELECT * FROM proposals ORDER BY updated_at DESC, id DESC')->fetchAll();
    return ['proposals' => array_map('prop_public_row', $rows)];
}

function prop_clean_services($list): string
{
    $ok = ['identite', 'webflow', 'shopify', 'seo', 'autre'];
    return implode(',', array_values(array_intersect($ok, array_map('strval', (array)$list))));
}

/**
 * Création (sans id) ou enregistrement. Champs : name, slug, client_id, services, content (objet), password, protect.
 * password non vide = nouveau mot de passe ; protect = false retire la protection.
 */
function prop_save(PDO $pdo, array $in): array
{
    $id = (int)($in['id'] ?? 0);
    $now = date('c');
    $row = $id ? prop_get($pdo, $id) : null;
    $set = [];
    if (array_key_exists('name', $in) || !$id) {
        $name = mb_substr(trim((string)($in['name'] ?? '')), 0, 190);
        if ($name === '') api_error(422, 'Indique le nom du prospect.');
        $set['name'] = $name;
    }
    if (array_key_exists('client_id', $in)) {
        $cid = (int)$in['client_id'];
        if ($cid) {
            $st = $pdo->prepare('SELECT COUNT(*) FROM clients WHERE id = ?');
            $st->execute([$cid]);
            if (!$st->fetchColumn()) api_error(422, 'Client introuvable.');
        }
        $set['client_id'] = $cid ?: null;
    }
    if (array_key_exists('services', $in)) $set['services'] = prop_clean_services($in['services']);
    if (array_key_exists('content', $in)) {
        if (!is_array($in['content'])) api_error(422, 'Contenu invalide.');
        $json = json_encode($in['content'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false || strlen($json) > PROP_CONTENT_MAX) api_error(422, 'Contenu trop long.');
        $set['content'] = $json;
    }
    if (array_key_exists('slug', $in) && $id) {
        $slug = trim((string)preg_replace('/[^a-z0-9]+/', '-', strtolower(trim((string)$in['slug']))), '-'); // « Mon Prospect » devient « mon-prospect »
        if ($slug === '' || strlen($slug) > 100) api_error(422, 'Adresse invalide : lettres minuscules, chiffres et tirets seulement.');
        $st = $pdo->prepare('SELECT COUNT(*) FROM proposals WHERE slug = ? AND id <> ?');
        $st->execute([$slug, $id]);
        if ($st->fetchColumn()) api_error(409, 'Cette adresse est déjà utilisée par une autre proposition.');
        $set['slug'] = $slug;
    }
    if (array_key_exists('protect', $in) && !$in['protect']) $set['secret'] = '';
    $pass = (string)($in['password'] ?? '');
    if ($pass !== '') {
        if (mb_strlen($pass) < 4 || strlen($pass) > 200) api_error(422, 'Mot de passe : 4 caractères minimum.');
        $set['secret'] = vault_seal($pass);
    } elseif (!empty($in['protect']) && empty($row['secret'])) {
        api_error(422, 'Choisis un mot de passe pour protéger la page.');
    }
    $set['updated_at'] = $now;
    if ($id) {
        $cols = implode(', ', array_map(fn($k) => "$k = ?", array_keys($set)));
        $pdo->prepare("UPDATE proposals SET $cols WHERE id = ?")->execute([...array_values($set), $id]);
    } else {
        $set += ['slug' => prop_new_slug($pdo, $set['name']), 'status' => 'draft', 'created_at' => $now, 'secret' => $set['secret'] ?? '', 'content' => $set['content'] ?? '{}'];
        $cols = implode(', ', array_keys($set));
        $pdo->prepare("INSERT INTO proposals ($cols) VALUES (" . implode(', ', array_fill(0, count($set), '?')) . ')')->execute(array_values($set));
        $id = (int)$pdo->lastInsertId();
    }
    return ['proposal' => prop_public_row(prop_get($pdo, $id))];
}

function prop_publish(PDO $pdo, int $id, bool $on): array
{
    $p = prop_get($pdo, $id);
    $now = date('c');
    $pdo->prepare('UPDATE proposals SET status = ?, published_at = ?, updated_at = ? WHERE id = ?')
        ->execute([$on ? 'published' : 'draft', $on ? ($p['published_at'] ?: $now) : $p['published_at'], $now, $id]);
    return ['proposal' => prop_public_row(prop_get($pdo, $id))];
}

function prop_reveal(PDO $pdo, int $id): string
{
    return vault_open(prop_get($pdo, $id)['secret'] ?: null);
}

function prop_img_path(string $file): string
{
    return props_dir() . '/' . basename($file);
}

function prop_delete(PDO $pdo, int $id): void
{
    $p = prop_get($pdo, $id);
    foreach (PROP_IMG_KINDS as $k) if ($p[$k] !== '') @unlink(prop_img_path($p[$k]));
    $pdo->prepare('DELETE FROM proposals WHERE id = ?')->execute([$id]);
}

/** Copie d'une proposition (contenu et images) pour un autre prospect. */
function prop_duplicate(PDO $pdo, int $id, string $name): array
{
    $p = prop_get($pdo, $id);
    $name = mb_substr(trim($name), 0, 190) ?: $p['name'] . ' (copie)';
    $r = prop_save($pdo, ['name' => $name, 'services' => explode(',', (string)$p['services']), 'content' => json_decode((string)$p['content'], true) ?: []]);
    $new = $r['proposal']['id'];
    foreach (PROP_IMG_KINDS as $k) {
        if ($p[$k] === '' || !is_file(prop_img_path($p[$k]))) continue;
        $file = $new . '-' . $k . '-' . bin2hex(random_bytes(4)) . '.' . pathinfo($p[$k], PATHINFO_EXTENSION);
        if (@copy(prop_img_path($p[$k]), prop_img_path($file))) $pdo->prepare("UPDATE proposals SET $k = ? WHERE id = ?")->execute([$file, $new]);
    }
    return ['proposal' => prop_public_row(prop_get($pdo, $new))];
}

/** Envoi d'une image (multipart : id, kind = cover|logo|banner, file). kind seul avec remove=1 : retire l'image. */
function prop_upload(PDO $pdo): array
{
    $id = (int)($_POST['id'] ?? 0);
    $kind = (string)($_POST['kind'] ?? '');
    if (!in_array($kind, PROP_IMG_KINDS, true)) api_error(422, 'Type d\'image invalide.');
    $p = prop_get($pdo, $id);
    $old = $p[$kind];
    $file = '';
    if (empty($_POST['remove'])) {
        $f = $_FILES['file'] ?? null;
        if (!$f || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            api_error(422, in_array($f['error'] ?? 0, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 'Image trop lourde pour le serveur.' : 'Choisis une image.');
        }
        if ($f['size'] > PROP_IMG_MAX) api_error(422, 'Image trop lourde (10 Mo maximum).');
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']) ?: '';
        if ($mime === 'text/xml' || $mime === 'image/svg') $mime = 'image/svg+xml';
        if (!isset(PROP_IMG_MIMES[$mime])) api_error(422, 'Format accepté : PNG, JPEG, WebP ou SVG.');
        if ($mime === 'image/svg+xml' && preg_match('/<script|on[a-z]+\s*=|javascript:/i', (string)file_get_contents($f['tmp_name']))) api_error(422, 'SVG refusé : il contient du code.');
        $file = $id . '-' . $kind . '-' . bin2hex(random_bytes(4)) . '.' . PROP_IMG_MIMES[$mime];
        if (!move_uploaded_file($f['tmp_name'], prop_img_path($file))) api_error(500, 'Écriture de l\'image impossible sur le serveur.');
        @chmod(prop_img_path($file), 0600);
    }
    $pdo->prepare("UPDATE proposals SET $kind = ?, updated_at = ? WHERE id = ?")->execute([$file, date('c'), $id]);
    if ($old !== '') @unlink(prop_img_path($old));
    return ['proposal' => prop_public_row(prop_get($pdo, $id))];
}

/** Coordonnées affichées en bas de chaque proposition (Propositions › Réglages). */
function props_defaults(): array
{
    return ['email' => 'cetestudio.pro@gmail.com', 'phone' => '06 58 02 66 87', 'meeting_url' => 'https://calendar.notion.so/meet/charlestremblais/e1de4mta',
        'website' => 'https://www.cete.studio', 'linkedin' => 'https://www.linkedin.com/company/88961761/', 'instagram' => 'https://www.instagram.com/cete.studio_/',
        'facebook' => 'https://www.facebook.com/cetestudio', 'cgv_label' => 'Conditions Générales de Vente - Cété Studio',
        'cgv_url' => 'https://www.dropbox.com/scl/fi/kdfy4dzaibkpktf4tax9h/Conditions_Generales_de_Vente_Cete_Studio.pdf?rlkey=8wa41q38soz6dkp2cmci3xgbw&dl=0'];
}
