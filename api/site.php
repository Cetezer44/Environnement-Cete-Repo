<?php
// Environnement Cete — CMS du site cete.studio : projets du slider de la page d'accueil, modale contact et réseaux sociaux.
// Édité dans l'outil (page « CMS »), lu par cete.studio via api/public.php (lecture seule, sans session).
// Les images du slider sont publiques par nature : elles sont rangées dans media/site/ (servies telles quelles).
declare(strict_types=1);

const SITE_IMG_MAX = 12_000_000;
const SITE_IMG_MIMES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
const SITE_SLIDE_FIELDS = ['name', 'services', 'year', 'url', 'visible'];
const SITE_SOCIALS_MAX = 8;

function site_dir(): string
{
    $dir = __DIR__ . '/../media/site';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    return $dir;
}

/** Table des projets du slider. À la création, reprise des 4 projets de la maquette (images du dépôt). */
function site_schema(PDO $pdo): void
{
    $sqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $end = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    $pdo->exec("CREATE TABLE IF NOT EXISTS site_slides (id $pk, position INT NOT NULL DEFAULT 0, name VARCHAR(120) NOT NULL,
        services VARCHAR(500) NOT NULL DEFAULT '', year VARCHAR(16) NOT NULL DEFAULT '', url VARCHAR(500) NOT NULL DEFAULT '',
        image VARCHAR(120) NOT NULL DEFAULT '', visible TINYINT NOT NULL DEFAULT 1, updated_at VARCHAR(32) NOT NULL DEFAULT '')$end");
    if ((int)$pdo->query('SELECT COUNT(*) FROM site_slides')->fetchColumn() > 0) return;
    $seed = [
        ['Naostage', ['Webdesign', 'Développement Webflow'], '2026', 'https://www.naostage.com/', 'naostage.jpg'],
        ['Marsea', ['Développement Webflow'], '2026', 'https://www.centremarsea.com/', 'marsea.jpg'],
        ['AMCA', ['Branding', 'Webdesign', 'Développement Webflow'], '2025', 'https://www.amcaparis.com/', 'amca.jpg'],
        ['Joakim', ['Branding', 'Webdesign', 'Développement Webflow'], '2026', 'https://latabledejoakim.fr/', 'joakim.jpg'],
    ];
    $st = $pdo->prepare('INSERT INTO site_slides (position, name, services, year, url, image, visible, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)');
    foreach ($seed as $i => [$name, $services, $year, $url, $img]) {
        $file = '';
        $src = __DIR__ . '/../assets/cete-home/img/' . $img;
        if (is_file($src)) {
            $file = 'seed-' . $img;
            @copy($src, site_dir() . '/' . $file);
        }
        $st->execute([$i, $name, json_encode($services, JSON_UNESCAPED_UNICODE), $year, $url, $file, date('c')]);
    }
}

function site_defaults(): array
{
    return [
        'contact_title' => 'Contact',
        'email' => 'cetestudio.pro@gmail.com',
        'phone' => '06 58 02 66 87',
        'copyright' => '© 2026',
        'socials' => [
            ['label' => 'Instagram', 'url' => 'https://www.instagram.com/cete.studio_/'],
            ['label' => 'Awwwards', 'url' => 'https://www.awwwards.com/cetestudio/'],
        ],
    ];
}

function site_settings(): array
{
    $s = setting_get('site');
    return is_array($s) ? $s + site_defaults() : site_defaults();
}

function site_services($v): array
{
    $list = is_array($v) ? $v : preg_split('/\s*[,•·\n]\s*/u', (string)$v);
    $out = [];
    foreach ($list as $s) {
        $s = trim(mb_substr((string)$s, 0, 60));
        if ($s !== '' && count($out) < 6) $out[] = $s;
    }
    return $out;
}

function site_url(string $u): string
{
    $u = trim($u);
    if ($u === '') return '';
    if (!preg_match('#^https?://#i', $u)) $u = 'https://' . $u;
    if (!filter_var($u, FILTER_VALIDATE_URL)) api_error(422, 'Lien invalide : ' . $u);
    return mb_substr($u, 0, 500);
}

function site_row(array $r): array
{
    $services = json_decode((string)$r['services'], true);
    return ['id' => (int)$r['id'], 'position' => (int)$r['position'], 'name' => $r['name'], 'services' => is_array($services) ? $services : [],
        'year' => $r['year'], 'url' => $r['url'], 'image' => $r['image'] !== '' ? 'media/site/' . $r['image'] : '', 'visible' => (int)$r['visible'], 'updated_at' => $r['updated_at']];
}

function site_rows(PDO $pdo, bool $onlyVisible = false): array
{
    $sql = 'SELECT * FROM site_slides' . ($onlyVisible ? ' WHERE visible = 1' : '') . ' ORDER BY position, id';
    return array_map('site_row', $pdo->query($sql)->fetchAll());
}

/** Données pour l'outil (route data). */
function site_public(PDO $pdo): array
{
    return ['site_slides' => site_rows($pdo), 'site' => site_settings()];
}

function site_get(PDO $pdo, int $id): array
{
    $st = $pdo->prepare('SELECT * FROM site_slides WHERE id = ?');
    $st->execute([$id]);
    $r = $st->fetch();
    if (!$r) api_error(404, 'Projet introuvable.');
    return $r;
}

function site_slide_save(PDO $pdo, array $in): array
{
    $id = (int)($in['id'] ?? 0);
    $name = trim(mb_substr((string)($in['name'] ?? ''), 0, 120));
    if ($name === '') api_error(422, 'Indique le nom du projet.');
    $row = [
        'name' => $name,
        'services' => json_encode(site_services($in['services'] ?? []), JSON_UNESCAPED_UNICODE),
        'year' => trim(mb_substr((string)($in['year'] ?? ''), 0, 16)),
        'url' => site_url((string)($in['url'] ?? '')),
        'visible' => !empty($in['visible']) ? 1 : 0,
        'updated_at' => date('c'),
    ];
    if ($id) {
        site_get($pdo, $id);
        $set = implode(', ', array_map(fn($k) => "$k = ?", array_keys($row)));
        $pdo->prepare("UPDATE site_slides SET $set WHERE id = ?")->execute([...array_values($row), $id]);
    } else {
        $row['position'] = (int)$pdo->query('SELECT COALESCE(MAX(position), -1) + 1 FROM site_slides')->fetchColumn();
        $cols = implode(', ', array_keys($row));
        $pdo->prepare("INSERT INTO site_slides ($cols) VALUES (" . implode(', ', array_fill(0, count($row), '?')) . ')')->execute(array_values($row));
        $id = (int)$pdo->lastInsertId();
    }
    return ['slide' => site_row(site_get($pdo, $id))];
}

function site_slide_delete(PDO $pdo, int $id): void
{
    $r = site_get($pdo, $id);
    $pdo->prepare('DELETE FROM site_slides WHERE id = ?')->execute([$id]);
    if ($r['image'] !== '') @unlink(site_dir() . '/' . $r['image']);
}

/** Nouvel ordre du slider : liste d'identifiants dans l'ordre voulu. */
function site_reorder(PDO $pdo, array $ids): void
{
    $pdo->beginTransaction();
    $st = $pdo->prepare('UPDATE site_slides SET position = ? WHERE id = ?');
    foreach (array_values($ids) as $i => $id) $st->execute([$i, (int)$id]);
    $pdo->commit();
}

/** Image de fond d'un projet (multipart : id, file). Format paysage conseillé, réduit à 2400 px dans le navigateur. */
function site_upload(PDO $pdo): array
{
    $id = (int)($_POST['id'] ?? 0);
    $r = site_get($pdo, $id);
    $f = $_FILES['file'] ?? null;
    if (!$f || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        api_error(422, in_array($f['error'] ?? 0, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 'Image trop lourde pour le serveur.' : 'Choisis une image.');
    }
    if ($f['size'] > SITE_IMG_MAX) api_error(422, 'Image trop lourde (12 Mo maximum).');
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']) ?: '';
    if (!isset(SITE_IMG_MIMES[$mime])) api_error(422, 'Format accepté : JPEG, PNG ou WebP.');
    $file = $id . '-' . bin2hex(random_bytes(5)) . '.' . SITE_IMG_MIMES[$mime];
    if (!move_uploaded_file($f['tmp_name'], site_dir() . '/' . $file)) api_error(500, 'Écriture de l\'image impossible sur le serveur.');
    @chmod(site_dir() . '/' . $file, 0644);
    $pdo->prepare('UPDATE site_slides SET image = ?, updated_at = ? WHERE id = ?')->execute([$file, date('c'), $id]);
    if ($r['image'] !== '') @unlink(site_dir() . '/' . $r['image']);
    return ['slide' => site_row(site_get($pdo, $id))];
}

/** Modale contact et réseaux sociaux. */
function site_settings_save(array $in): array
{
    $email = trim((string)($in['email'] ?? ''));
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) api_error(422, 'Adresse e-mail invalide.');
    $socials = [];
    foreach ((array)($in['socials'] ?? []) as $s) {
        $label = trim(mb_substr((string)($s['label'] ?? ''), 0, 40));
        $url = (string)($s['url'] ?? '');
        if ($label === '' && trim($url) === '') continue;
        if ($label === '') api_error(422, 'Chaque réseau a besoin d\'un nom.');
        $socials[] = ['label' => $label, 'url' => site_url($url)];
        if (count($socials) >= SITE_SOCIALS_MAX) break;
    }
    $v = [
        'contact_title' => trim(mb_substr((string)($in['contact_title'] ?? ''), 0, 60)) ?: 'Contact',
        'email' => $email,
        'phone' => trim(mb_substr((string)($in['phone'] ?? ''), 0, 40)),
        'copyright' => trim(mb_substr((string)($in['copyright'] ?? ''), 0, 60)),
        'socials' => $socials,
    ];
    setting_set('site', $v);
    return ['site' => $v];
}

/** Ce que lit cete.studio : projets visibles (adresses d'images absolues), contact et réseaux. */
function site_feed(PDO $pdo, string $base): array
{
    $slides = array_map(fn($r) => ['name' => $r['name'], 'services' => $r['services'], 'year' => $r['year'], 'url' => $r['url'],
        'img' => $r['image'] !== '' ? $base . '/' . $r['image'] : ''], site_rows($pdo, true));
    $s = site_settings();
    $digits = preg_replace('/[^\d+]/', '', (string)$s['phone']);
    $tel = str_starts_with($digits, '0') ? '+33' . substr($digits, 1) : $digits;
    return ['slides' => array_values(array_filter($slides, fn($x) => $x['img'] !== '')),
        'contact' => ['title' => $s['contact_title'], 'email' => $s['email'], 'phone' => $s['phone'], 'tel' => $tel],
        'socials' => $s['socials'], 'copyright' => $s['copyright']];
}
