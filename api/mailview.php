<?php
// Environnement Cete — affichage d'un message dans un cadre isolé (iframe de la page Mail), pièces jointes et images.
// GET seulement, session requise. Le corps HTML est nettoyé (aucun script, aucun formulaire), servi avec sa propre
// politique de sécurité (sandbox sans script) ; les images distantes sont bloquées par défaut puis, à la demande,
// relayées par le serveur (l'expéditeur ne voit ni l'adresse IP ni l'ouverture du message). Rendu partagé avec api/mail.php (cache chiffré).
declare(strict_types=1);
require __DIR__ . '/lib.php';
require __DIR__ . '/mail.php';

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('X-Robots-Tag: noindex, nofollow');

function view_fail(int $code, string $msg): never
{
    http_response_code($code);
    if (($_GET['part'] ?? '') !== '' || ($_GET['cid'] ?? '') !== '' || ($_GET['px'] ?? '') !== '') {
        header('Content-Type: text/plain; charset=utf-8');
        echo $msg;
        exit;
    }
    view_doc('<p class="err">' . htmlspecialchars($msg, ENT_QUOTES, 'UTF-8') . '</p>', '');
}

function view_doc(string $body, string $styles): never
{
    view_send(mail_doc($body, $styles));
}

function view_send(string $doc, bool $fonts = false): never
{
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: private, no-store');
    header('X-Frame-Options: SAMEORIGIN');
    $f = $fonts ? ' https://fonts.googleapis.com' : '';
    header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'$f; img-src 'self' data:; font-src data:" . ($fonts ? ' https://fonts.gstatic.com' : '') . "; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-same-origin allow-popups allow-popups-to-escape-sandbox");
    echo $doc;
    exit;
}




/** Relais d'une image distante : http(s) public uniquement (pas d'adresse interne), 8 Mo au plus, images seulement. */
function view_proxy(string $url): never
{
    for ($hop = 0; $hop < 4; $hop++) {
        $p = parse_url($url);
        $scheme = strtolower($p['scheme'] ?? '');
        $host = $p['host'] ?? '';
        if (!in_array($scheme, ['http', 'https'], true) || $host === '' || isset($p['user'])) view_fail(404, 'Image indisponible.');
        $port = (int)($p['port'] ?? ($scheme === 'https' ? 443 : 80));
        $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : (gethostbynamel($host) ?: []);
        $ip = null;
        foreach ($ips as $x) if (filter_var($x, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) { $ip = $x; break; }
        if (!$ip) view_fail(404, 'Image indisponible.');
        $buf = '';
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RESOLVE => ["$host:$port:$ip"], CURLOPT_FOLLOWLOCATION => false, CURLOPT_TIMEOUT => 12, CURLOPT_CONNECTTIMEOUT => 6,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS, CURLOPT_HEADER => false, CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; ImageProxy)',
            CURLOPT_HTTPHEADER => ['Accept: image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5'],
            CURLOPT_WRITEFUNCTION => function ($c, $chunk) use (&$buf) { $buf .= $chunk; return strlen($buf) > 8_000_000 ? 0 : strlen($chunk); },
        ]);
        curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $type = strtolower(trim(explode(';', (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE))[0]));
        $next = (string)curl_getinfo($ch, CURLINFO_REDIRECT_URL);
        curl_close($ch);
        if ($code >= 300 && $code < 400 && $next !== '') { $url = $next; continue; }
        if ($code !== 200 || !preg_match('#^image/(png|jpeg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon)$#', $type)) view_fail(404, 'Image indisponible.');
        header("Content-Type: $type");
        header('Content-Length: ' . strlen($buf));
        header('Cache-Control: private, max-age=86400');
        header("Content-Security-Policy: default-src 'none'; sandbox");
        echo $buf;
        exit;
    }
    view_fail(404, 'Image indisponible.');
}

/** Pièce jointe (téléchargement) ou image intégrée (cid). */
function view_part(ImapClient $im, string $box, int $uid, array $parts, array $p, bool $download): never
{
    $data = mail_decode(mail_part_raw($im, $uid, $p['part']), $p['enc'], null);
    $type = preg_match('#^[a-z0-9.+-]+/[a-z0-9.+-]+$#', $p['type']) ? $p['type'] : 'application/octet-stream';
    $inlineOk = preg_match('#^(image/(png|jpeg|gif|webp)|application/pdf)$#', $type);
    if (!$inlineOk && !$download) $download = true; // HTML, SVG… jamais affichés depuis l'outil
    $name = $p['name'] !== '' ? $p['name'] : 'piece-jointe';
    $ascii = preg_replace('/[^A-Za-z0-9._ -]/', '_', $name);
    header('Content-Type: ' . ($download ? 'application/octet-stream' : $type));
    header('Content-Length: ' . strlen($data));
    header('Content-Disposition: ' . ($download ? 'attachment' : 'inline') . '; filename="' . $ascii . '"; filename*=UTF-8\'\'' . rawurlencode($name));
    header('Cache-Control: private, max-age=3600');
    if ($type !== 'application/pdf' || $download) header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; sandbox");
    echo $data;
    exit;
}

set_exception_handler(function (Throwable $e) {
    if (!$e instanceof RuntimeException) error_log('[cete] ' . $e->getMessage());
    view_fail($e instanceof RuntimeException && $e->getCode() >= 400 && $e->getCode() < 600 ? $e->getCode() : 500, $e instanceof RuntimeException ? $e->getMessage() : 'Erreur serveur.');
});

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') view_fail(405, 'Méthode non autorisée.');
if (config() === null) view_fail(503, 'Application non installée.');
require_auth(false);
mail_release();

if (($_GET['px'] ?? '') !== '') view_proxy((string)$_GET['px']);

// Aperçu de la signature (fenêtre de rédaction, configuration) : images de l'outil servies en local.
if (!empty($_GET['sig'])) {
    $sig = isset($_GET['default']) ? trim((string)@file_get_contents(__DIR__ . '/../assets/mail/signature.html')) : mail_signature();
    $sig = str_replace('https://dashboard.cete.studio/', '/', $sig);
    view_send(str_replace('<body class="hideq">', '<body class="hideq sigprev">', mail_doc($sig, MAIL_FONT_LINK . '<style>body.sigprev{padding:0;background:#fff}</style>')), true);
}

$box = mail_box((string)($_GET['f'] ?? ''));
$uid = (int)($_GET['u'] ?? 0);
if ($uid <= 0) view_fail(404, 'Message introuvable.');
// Corps déjà rendu lors de l'ouverture de la conversation : aucune connexion à Gmail.
$isBody = ($_GET['part'] ?? '') === '' && ($_GET['cid'] ?? '') === '';
if ($isBody && ($cached = mail_cache_get($box, $uid)) !== null) view_send($cached);
$im = mail_imap();

if (($_GET['part'] ?? '') !== '' || ($_GET['cid'] ?? '') !== '') {
    $im->open($box);
    $r = $im->fetch((string)$uid, 'UID BODYSTRUCTURE')[$uid] ?? null;
    if (!$r) view_fail(404, 'Message introuvable.');
    $parts = mail_parts($r['BODYSTRUCTURE'] ?? []);
    $want = (string)($_GET['part'] ?? '');
    $cid = trim((string)($_GET['cid'] ?? ''), '<> ');
    foreach ($parts as $p) {
        if (($want !== '' && $p['part'] === $want) || ($cid !== '' && $p['cid'] === $cid && str_starts_with($p['type'], 'image/'))) {
            view_part($im, $box, $uid, $parts, $p, !empty($_GET['dl']));
        }
    }
    view_fail(404, 'Pièce jointe introuvable.');
}

[$type, $body] = mail_body($im, $box, $uid);
$doc = mail_render($type, $body, $box, $uid);
mail_cache_put($box, $uid, $doc);
view_send($doc);
