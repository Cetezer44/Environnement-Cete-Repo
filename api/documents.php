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
}

/** Liste pour le navigateur : jamais les numéros eux-mêmes. */
function docs_public(PDO $pdo): array
{
    $docs = $pdo->query('SELECT id, category, name, filename, mime, size, source, position, updated_at FROM documents ORDER BY position, id')->fetchAll();
    $nums = $pdo->query("SELECT id, document_id, label, position, CASE WHEN secret IS NULL OR secret = '' THEN 0 ELSE 1 END AS has_value FROM doc_numbers ORDER BY document_id, position, id")->fetchAll();
    foreach ($docs as &$d) { $d['id'] = (int)$d['id']; $d['size'] = (int)$d['size']; $d['position'] = (int)$d['position']; }
    foreach ($nums as &$n) { foreach (['id', 'document_id', 'position', 'has_value'] as $k) $n[$k] = (int)$n[$k]; }
    return ['documents' => $docs, 'doc_numbers' => $nums];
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
    $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
    if (file_put_contents(doc_file_path($id), $nonce . sodium_crypto_secretbox($body, $nonce, vault_key()), LOCK_EX) === false) api_error(500, 'Écriture du document impossible sur le serveur.');
    @chmod(doc_file_path($id), 0600);
    sodium_memzero($body);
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
        if ($value === '') api_error(422, 'Saisis le numéro.');
        $pos = (int)$pdo->query('SELECT COALESCE(MAX(position), 0) + 1 FROM doc_numbers')->fetchColumn();
        $pdo->prepare('INSERT INTO doc_numbers (document_id, label, secret, position) VALUES (?, ?, ?, ?)')->execute([$doc, $label, vault_seal($value), $pos]);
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
