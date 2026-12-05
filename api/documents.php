<?php
// Environnement Cete — Espace personnel : documents chiffrés (copie du dossier Dropbox « Espace_Personnel ») et numéros importants.
// Fichiers chiffrés par le coffre dans private/docs (inaccessible depuis le web), servis seulement à l'utilisateur connecté.
// Les numéros sont chiffrés eux aussi et ne quittent le serveur qu'un par un, à la demande (route doc_reveal).
declare(strict_types=1);

const DOC_MAX = 20_000_000;
const DOC_MIMES = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp', 'image/heic' => 'heic', 'application/pdf' => 'pdf'];

function docs_dir(): string
{
    $dir = __DIR__ . '/../private/docs';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
        @file_put_contents(__DIR__ . '/../private/.htaccess', "Require all denied\n");
    }
    return $dir;
}

function doc_file_path(int $id): string
{
    return docs_dir() . '/' . $id . '.bin';
}

function docs_schema(PDO $pdo): void
{
    $sqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    $pk = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    $end = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    $pdo->exec("CREATE TABLE IF NOT EXISTS documents (id $pk, category VARCHAR(120) NOT NULL DEFAULT '', name VARCHAR(190) NOT NULL, filename VARCHAR(190) NOT NULL,
        mime VARCHAR(80) NOT NULL, size INT NOT NULL DEFAULT 0, source VARCHAR(500) NOT NULL DEFAULT '', position INT NOT NULL DEFAULT 0, updated_at VARCHAR(32) NOT NULL DEFAULT '')$end");
    $pdo->exec("CREATE TABLE IF NOT EXISTS doc_numbers (id $pk, document_id INT NOT NULL, label VARCHAR(120) NOT NULL, secret TEXT, position INT NOT NULL DEFAULT 0,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE)$end");
    $pdo->exec("CREATE TABLE IF NOT EXISTS doc_categories (id $pk, name VARCHAR(120) NOT NULL, position INT NOT NULL DEFAULT 0)$end");
    if (!(int)$pdo->query('SELECT COUNT(*) FROM doc_categories')->fetchColumn()) { // reprend les catégories des documents déjà importés, dans leur ordre
        $i = 0;
        $ins = $pdo->prepare('INSERT INTO doc_categories (name, position) VALUES (?, ?)');
        foreach ($pdo->query("SELECT category FROM documents WHERE category <> '' GROUP BY category ORDER BY MIN(position)")->fetchAll(PDO::FETCH_COLUMN) as $c) $ins->execute([$c, ++$i]);
    }
}

/** Garantit qu'une catégorie existe (création à la fin de la liste) et renvoie son nom nettoyé. */
function doc_category_ensure(PDO $pdo, string $name): string
{
    $name = mb_substr(trim($name), 0, 120);
    if ($name === '') api_error(422, 'Choisis une catégorie.');
    $st = $pdo->prepare('SELECT COUNT(*) FROM doc_categories WHERE name = ?');
    $st->execute([$name]);
    if (!$st->fetchColumn()) {
        $pos = (int)$pdo->query('SELECT COALESCE(MAX(position), 0) + 1 FROM doc_categories')->fetchColumn();
        $pdo->prepare('INSERT INTO doc_categories (name, position) VALUES (?, ?)')->execute([$name, $pos]);
    }
    return $name;
}

/** Création ou renommage d'une catégorie (les documents suivent le nouveau nom). */
function doc_category_save(PDO $pdo, array $in): array
{
    $id = (int)($in['id'] ?? 0);
    $name = mb_substr(trim((string)($in['name'] ?? '')), 0, 120);
    if ($name === '') api_error(422, 'Donne un nom à la catégorie.');
    $st = $pdo->prepare('SELECT id FROM doc_categories WHERE name = ? AND id <> ?');
    $st->execute([$name, $id]);
    if ($st->fetchColumn()) api_error(409, 'Cette catégorie existe déjà.');
    if (!$id) return ['name' => doc_category_ensure($pdo, $name)];
    $st = $pdo->prepare('SELECT name FROM doc_categories WHERE id = ?');
    $st->execute([$id]);
    $old = $st->fetchColumn();
    if ($old === false) api_error(404, 'Catégorie introuvable.');
    $pdo->prepare('UPDATE doc_categories SET name = ? WHERE id = ?')->execute([$name, $id]);
    $pdo->prepare('UPDATE documents SET category = ? WHERE category = ?')->execute([$name, $old]);
    return ['name' => $name];
}

/** Monte (-1) ou descend (+1) une catégorie dans la page. */
function doc_category_move(PDO $pdo, int $id, int $dir): void
{
    $ids = $pdo->query('SELECT id FROM doc_categories ORDER BY position, id')->fetchAll(PDO::FETCH_COLUMN);
    $ids = array_map('intval', $ids);
    $i = array_search($id, $ids, true);
    $j = $i === false ? false : $i + ($dir < 0 ? -1 : 1);
    if ($j === false || $j < 0 || $j >= count($ids)) return;
    [$ids[$i], $ids[$j]] = [$ids[$j], $ids[$i]];
    $up = $pdo->prepare('UPDATE doc_categories SET position = ? WHERE id = ?');
    foreach ($ids as $k => $cid) $up->execute([$k + 1, $cid]);
}

function doc_category_delete(PDO $pdo, int $id): void
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM documents d JOIN doc_categories c ON c.name = d.category WHERE c.id = ?');
    $st->execute([$id]);
    $n = (int)$st->fetchColumn();
    if ($n) api_error(409, "Cette catégorie contient encore $n document" . ($n > 1 ? 's' : '') . ' : ' . ($n > 1 ? 'déplace-les ou supprime-les' : 'déplace-le ou supprime-le') . ' d\'abord.');
    $pdo->prepare('DELETE FROM doc_categories WHERE id = ?')->execute([$id]);
}

/** Nom et catégorie d'un document. */
function doc_save(PDO $pdo, array $in): array
{
    $id = (int)($in['id'] ?? 0);
    $name = mb_substr(trim((string)($in['name'] ?? '')), 0, 190);
    if ($name === '') api_error(422, 'Donne un nom au document.');
    $cat = doc_category_ensure($pdo, (string)($in['category'] ?? ''));
    $pdo->prepare('UPDATE documents SET name = ?, category = ? WHERE id = ?')->execute([$name, $cat, $id]);
    return ['id' => $id];
}

/** Chiffre le contenu d'un document et l'écrit dans private/docs. */
function doc_store_file(int $id, string &$body): void
{
    $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
    if (file_put_contents(doc_file_path($id), $nonce . sodium_crypto_secretbox($body, $nonce, vault_key()), LOCK_EX) === false) api_error(500, 'Écriture du document impossible sur le serveur.');
    @chmod(doc_file_path($id), 0600);
    sodium_memzero($body);
}

/** Envoi d'un fichier depuis l'ordinateur : nouveau document, ou remplacement du fichier d'un document existant (id). */
function doc_upload(PDO $pdo): array
{
    $f = $_FILES['file'] ?? null;
    if (!$f) api_error(413, 'Fichier manquant ou trop volumineux pour le serveur (limite : ' . ini_get('post_max_size') . ').');
    $err = (int)$f['error'];
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) api_error(413, 'Fichier trop volumineux pour le serveur (limite : ' . ini_get('upload_max_filesize') . ').');
    if ($err !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) api_error(422, "Envoi du fichier interrompu (code $err).");
    if ($f['size'] > DOC_MAX) api_error(413, 'Fichier trop volumineux (20 Mo maximum).');
    $body = (string)file_get_contents($f['tmp_name']);
    $mime = (new finfo(FILEINFO_MIME_TYPE))->buffer($body) ?: 'application/octet-stream';
    if (!isset(DOC_MIMES[$mime])) api_error(415, 'Format non pris en charge : PDF, PNG, JPEG, WebP ou HEIC.');
    $filename = mb_substr(basename((string)$f['name']), 0, 190) ?: 'document.' . DOC_MIMES[$mime];
    $id = (int)($_POST['id'] ?? 0);
    $now = date('c');
    if ($id) {
        $st = $pdo->prepare('SELECT COUNT(*) FROM documents WHERE id = ?');
        $st->execute([$id]);
        if (!$st->fetchColumn()) api_error(404, 'Document introuvable.');
        $pdo->prepare('UPDATE documents SET filename = ?, mime = ?, size = ?, updated_at = ? WHERE id = ?')->execute([$filename, $mime, strlen($body), $now, $id]);
    } else {
        $name = mb_substr(trim((string)($_POST['name'] ?? '')), 0, 190) ?: preg_replace('/\.[^.]+$/', '', $filename);
        $cat = doc_category_ensure($pdo, (string)($_POST['category'] ?? ''));
        $pos = (int)$pdo->query('SELECT COALESCE(MAX(position), 0) + 1 FROM documents')->fetchColumn();
        $pdo->prepare('INSERT INTO documents (category, name, filename, mime, size, source, position, updated_at) VALUES (?, ?, ?, ?, ?, \'\', ?, ?)')
            ->execute([$cat, $name, $filename, $mime, strlen($body), $pos, $now]);
        $id = (int)$pdo->lastInsertId();
    }
    doc_store_file($id, $body);
    return ['id' => $id, 'mime' => $mime];
}

/** Liste pour le navigateur : jamais les numéros eux-mêmes. */
function docs_public(PDO $pdo): array
{
    $docs = $pdo->query('SELECT id, category, name, filename, mime, size, source, position, updated_at FROM documents ORDER BY position, id')->fetchAll();
    $nums = $pdo->query("SELECT id, document_id, label, position, CASE WHEN secret IS NULL OR secret = '' THEN 0 ELSE 1 END AS has_value FROM doc_numbers ORDER BY document_id, position, id")->fetchAll();
    foreach ($docs as &$d) { $d['id'] = (int)$d['id']; $d['size'] = (int)$d['size']; $d['position'] = (int)$d['position']; }
    foreach ($nums as &$n) { foreach (['id', 'document_id', 'position', 'has_value'] as $k) $n[$k] = (int)$n[$k]; }
    $cats = $pdo->query('SELECT id, name FROM doc_categories ORDER BY position, id')->fetchAll();
    foreach ($cats as &$c) $c['id'] = (int)$c['id'];
    return ['documents' => $docs, 'doc_numbers' => $nums, 'doc_categories' => $cats];
}

/** Importe (ou remplace) un document depuis un lien de téléchargement Dropbox temporaire. */
function doc_import(PDO $pdo, array $in): array
{
    $url = (string)($in['url'] ?? '');
    $host = (string)parse_url($url, PHP_URL_HOST);
    if (!preg_match('#^https://#', $url) || !preg_match('/(^|\.)dropboxusercontent\.com$/', $host)) api_error(422, 'Lien de téléchargement Dropbox attendu.');
    $source = mb_substr(trim((string)($in['source'] ?? '')), 0, 500);
    $name = mb_substr(trim((string)($in['name'] ?? '')), 0, 190);
    $filename = mb_substr(basename((string)($in['filename'] ?? 'document')), 0, 190);
    $category = mb_substr(trim((string)($in['category'] ?? '')), 0, 120);
    if ($name === '') api_error(422, 'Nom du document manquant.');

    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_TIMEOUT => 60, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_NOPROGRESS => false, CURLOPT_PROGRESSFUNCTION => fn($c, $dlt, $dl) => $dl > DOC_MAX ? 1 : 0]);
    $body = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if (!is_string($body) || $code !== 200 || $body === '') api_error(502, "Téléchargement Dropbox impossible (réponse $code). Le lien temporaire a peut-être expiré.");
    $mime = (new finfo(FILEINFO_MIME_TYPE))->buffer($body) ?: 'application/octet-stream';
    if (!isset(DOC_MIMES[$mime])) api_error(415, "Type de fichier non pris en charge : $mime.");

    $st = $pdo->prepare('SELECT id FROM documents WHERE source = ? AND source <> \'\'');
    $st->execute([$source]);
    $id = (int)$st->fetchColumn();
    $now = date('c');
    if ($id) {
        $pdo->prepare('UPDATE documents SET category = ?, name = ?, filename = ?, mime = ?, size = ?, updated_at = ? WHERE id = ?')->execute([$category, $name, $filename, $mime, strlen($body), $now, $id]);
    } else {
        $pos = (int)$pdo->query('SELECT COALESCE(MAX(position), 0) + 1 FROM documents')->fetchColumn();
        $pdo->prepare('INSERT INTO documents (category, name, filename, mime, size, source, position, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$category, $name, $filename, $mime, strlen($body), $source, $pos, $now]);
        $id = (int)$pdo->lastInsertId();
    }
    if ($category !== '') doc_category_ensure($pdo, $category);
    doc_store_file($id, $body);
    return ['id' => $id, 'mime' => $mime];
}

/** Envoie le document déchiffré (affichage ou téléchargement). */
function doc_send(PDO $pdo, int $id, bool $download): never
{
    $st = $pdo->prepare('SELECT filename, mime FROM documents WHERE id = ?');
    $st->execute([$id]);
    $d = $st->fetch();
    $file = doc_file_path($id);
    if (!$d || !is_file($file)) fail(404, 'Document introuvable.');
    $raw = (string)file_get_contents($file);
    $n = SODIUM_CRYPTO_SECRETBOX_NONCEBYTES;
    $plain = strlen($raw) > $n ? sodium_crypto_secretbox_open(substr($raw, $n), substr($raw, 0, $n), vault_key()) : false;
    if ($plain === false) fail(500, 'Document illisible (clé du coffre différente).');
    $name = preg_replace('/[^A-Za-z0-9._-]/', '_', $d['filename']);
    header('Content-Type: ' . $d['mime']);
    header('Content-Length: ' . strlen($plain));
    header('Content-Disposition: ' . ($download ? 'attachment' : 'inline') . '; filename="' . $name . '"');
    header('Cache-Control: private, no-store');
    header('X-Content-Type-Options: nosniff');
    echo $plain;
    exit;
}

function doc_number_save(PDO $pdo, array $in): array
{
    $id = (int)($in['id'] ?? 0);
    $label = mb_substr(trim((string)($in['label'] ?? '')), 0, 120);
    $value = trim((string)($in['value'] ?? ''));
    if ($label === '') api_error(422, 'Donne un nom au numéro (ex. N° de carte).');
    if (mb_strlen($value) > 200) api_error(422, 'Numéro trop long.');
    if ($id) {
        $sql = 'UPDATE doc_numbers SET label = ?' . ($value !== '' ? ', secret = ?' : '') . ' WHERE id = ?';
        $pdo->prepare($sql)->execute($value !== '' ? [$label, vault_seal($value), $id] : [$label, $id]);
    } else {
        $doc = (int)($in['document_id'] ?? 0);
        $st = $pdo->prepare('SELECT COUNT(*) FROM documents WHERE id = ?');
        $st->execute([$doc]);
        if (!$st->fetchColumn()) api_error(422, 'Document inconnu.');
        $pos = (int)$pdo->query('SELECT COALESCE(MAX(position), 0) + 1 FROM doc_numbers')->fetchColumn();
        $pdo->prepare('INSERT INTO doc_numbers (document_id, label, secret, position) VALUES (?, ?, ?, ?)')->execute([$doc, $label, $value !== '' ? vault_seal($value) : null, $pos]);
        $id = (int)$pdo->lastInsertId();
    }
    return ['id' => $id];
}

function doc_reveal(PDO $pdo, int $id): string
{
    $st = $pdo->prepare('SELECT secret FROM doc_numbers WHERE id = ?');
    $st->execute([$id]);
    $s = $st->fetchColumn();
    if ($s === false) api_error(404, 'Numéro introuvable.');
    return vault_open($s);
}

function doc_delete(PDO $pdo, int $id): void
{
    $pdo->prepare('DELETE FROM doc_numbers WHERE document_id = ?')->execute([$id]);
    $pdo->prepare('DELETE FROM documents WHERE id = ?')->execute([$id]);
    @unlink(doc_file_path($id));
}
