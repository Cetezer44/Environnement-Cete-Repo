<?php
// Environnement Cete — affichage d'un message dans un cadre isolé (iframe de la page Mail), pièces jointes et images.
// GET seulement, session requise. Le corps HTML est nettoyé (aucun script, aucun formulaire), servi avec sa propre
// politique de sécurité (sandbox sans script) ; les images distantes sont bloquées par défaut puis, à la demande,
// relayées par le serveur (l'expéditeur ne voit ni l'adresse IP ni l'ouverture du message).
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

function view_doc(string $body, string $styles, string $bodyClass = 'hideq'): never
{
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: private, no-store');
    header('X-Frame-Options: SAMEORIGIN');
    header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-same-origin allow-popups allow-popups-to-escape-sandbox");
    $base = 'html{background:#fff;color-scheme:light}body{margin:0;padding:22px 26px;font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#1f1f1f;overflow-wrap:anywhere}'
        . 'img{max-width:100%;height:auto}pre{white-space:pre-wrap}a{color:#6f5d4e}.txt{white-space:pre-wrap}.err{color:#6f5d4e}'
        . '.q{color:#6b6b6b;border-left:2px solid #ddd;padding-left:12px;margin-top:8px}'
        . '.hideq .gmail_quote,.hideq .gmail_extra,.hideq blockquote[type=cite],.hideq .q,.hideq #divRplyFwdMsg,.hideq #divRplyFwdMsg~*,.hideq .yahoo_quoted,.hideq #appendonsend~*{display:none!important}';
    echo '<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><style>' . $base . '</style>' . $styles . '</head><body class="' . $bodyClass . '">' . $body . '</body></html>';
    exit;
}

function view_url(array $q): string
{
    return 'mailview.php?' . http_build_query($q);
}

/** Texte brut → HTML : échappé, liens cliquables, citation repliée. */
function view_text(string $t): string
{
    $t = str_replace("\r", '', $t);
    $lines = explode("\n", $t);
    $cut = null;
    foreach ($lines as $i => $l) {
        if (preg_match('/^\s*>/', $l)) {
            $cut = $i;
            if ($i > 0 && preg_match('/(a écrit|wrote)\s*:\s*$/iu', $lines[$i - 1])) $cut = $i - 1;
            elseif ($i > 1 && trim($lines[$i - 1]) === '' && preg_match('/(a écrit|wrote)\s*:\s*$/iu', $lines[$i - 2])) $cut = $i - 2;
            break;
        }
    }
    $fmt = function (string $s): string {
        $s = htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        return preg_replace_callback('#\bhttps?://[^\s<>"\']+#i', fn($m) => '<a href="' . rtrim($m[0], '.,;:)') . '" rel="noopener noreferrer">' . $m[0] . '</a>', $s);
    };
    if ($cut === null) return '<div class="txt">' . $fmt($t) . '</div>';
    return '<div class="txt">' . $fmt(rtrim(implode("\n", array_slice($lines, 0, $cut)))) . '</div><div class="txt q">' . $fmt(implode("\n", array_slice($lines, $cut))) . '</div>';
}

/** Nettoyage du HTML d'un message. Renvoie [corps, styles, images bloquées]. */
function view_html(string $html, string $box, int $uid, bool $images): array
{
    $prev = libxml_use_internal_errors(true);
    $doc = new DOMDocument();
    $html = preg_replace('/<meta[^>]+charset[^>]*>/i', '', $html);
    $doc->loadHTML('<?xml encoding="utf-8"?>' . $html, LIBXML_NONET | LIBXML_COMPACT);
    libxml_clear_errors();
    libxml_use_internal_errors($prev);
    $drop = ['script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'link', 'meta', 'base', 'input', 'button', 'select', 'textarea',
        'svg', 'math', 'audio', 'video', 'source', 'track', 'canvas', 'noscript', 'title', 'template', 'portal', 'dialog'];
    foreach ($drop as $tag) {
        $list = $doc->getElementsByTagName($tag);
        for ($i = $list->length - 1; $i >= 0; $i--) { $n = $list->item($i); $n->parentNode?->removeChild($n); }
    }
    foreach (iterator_to_array($doc->getElementsByTagName('form')) as $f) { // on garde le contenu, pas le formulaire
        while ($f->firstChild) $f->parentNode->insertBefore($f->firstChild, $f);
        $f->parentNode->removeChild($f);
    }
    $blocked = 0;
    $xp = new DOMXPath($doc);
    foreach ($xp->query('//*') as $el) {
        /** @var DOMElement $el */
        foreach (iterator_to_array($el->attributes) as $a) {
            $name = strtolower($a->nodeName);
            if (str_starts_with($name, 'on') || in_array($name, ['formaction', 'srcdoc', 'ping', 'srcset', 'dynsrc', 'lowsrc', 'action', 'background', 'poster', 'xmlns:xlink'], true)) $el->removeAttribute($a->nodeName);
        }
        $tag = strtolower($el->nodeName);
        if ($el->hasAttribute('href')) {
            $href = trim($el->getAttribute('href'));
            if (!preg_match('#^(https?:|mailto:|tel:|\#)#i', $href)) $el->removeAttribute('href');
        }
        if ($tag === 'a') { $el->setAttribute('target', '_blank'); $el->setAttribute('rel', 'noopener noreferrer'); }
        if ($tag === 'img') {
            $src = trim($el->getAttribute('src'));
            if (preg_match('/^cid:(.+)$/i', $src, $m)) {
                $el->setAttribute('src', view_url(['f' => $box, 'u' => $uid, 'cid' => rawurldecode($m[1])]));
            } elseif (preg_match('#^https?://#i', $src)) {
                if ($images) $el->setAttribute('src', view_url(['px' => $src]));
                else { $el->removeAttribute('src'); $el->setAttribute('data-blocked', '1'); $blocked++; }
            } elseif (!preg_match('#^data:image/(png|jpe?g|gif|webp);base64,#i', $src)) {
                $el->removeAttribute('src');
            }
        }
    }
    $styles = '';
    foreach (iterator_to_array($doc->getElementsByTagName('style')) as $s) {
        $styles .= '<style>' . str_ireplace(['@import', '</style'], ['/* */', ''], $s->textContent) . '</style>';
        $s->parentNode->removeChild($s);
    }
    $body = $doc->getElementsByTagName('body')->item(0);
    $out = '';
    if ($body) foreach ($body->childNodes as $c) $out .= $doc->saveHTML($c);
    return [$out, $styles, $blocked];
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

$box = mail_box((string)($_GET['f'] ?? ''));
$uid = (int)($_GET['u'] ?? 0);
if ($uid <= 0) view_fail(404, 'Message introuvable.');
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
if ($type === 'html') {
    [$html, $styles, $blocked] = view_html($body, $box, $uid, !empty($_GET['img']));
    view_doc($html, $styles);
}
view_doc(view_text($body), '');
