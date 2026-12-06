<?php
// Environnement Cete — page publique d'une proposition prospect : /p/<adresse> (réécriture dans .htaccess).
// Rendu côté serveur, sans donnée de l'outil autre que la proposition elle-même.
// Accès : proposition publiée, et mot de passe saisi si elle en a un (cookie signé, 30 jours).
// Connecté à l'outil : aperçu de tous les états, brouillon compris, sans compter de visite.
declare(strict_types=1);
require __DIR__ . '/api/lib.php';
require __DIR__ . '/api/documents.php';
require __DIR__ . '/api/proposals.php';

header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: same-origin');

function page_error(int $code, string $title, string $text): never
{
    http_response_code($code);
    header('Content-Type: text/html; charset=utf-8');
    echo layout_start($title) . '<main class="gate"><div class="gate-card glass">' . CETE_LOGO . '<h1>' . h($title) . '</h1><p class="muted">' . h($text) . '</p></div></main>' . layout_end();
    exit;
}

function h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }

/** Lien sûr : http(s), mailto ou tel uniquement. */
function safe_href(string $u): string
{
    $u = trim($u);
    if (preg_match('#^(https?://|mailto:|tel:)#i', $u)) return $u;
    if (preg_match('#^[\w.-]+\.[a-z]{2,}(/.*)?$#i', $u)) return 'https://' . $u;
    return '';
}

/** Mise en forme légère : paragraphes, listes « - », **gras**, *italique*, [texte](lien). Tout est échappé d'abord. */
function md(?string $text): string
{
    $text = trim(str_replace("\r", '', (string)$text));
    if ($text === '') return '';
    $inline = function (string $s): string {
        $s = h($s);
        $s = preg_replace_callback('/\[([^\]]+)\]\(([^)\s]+)\)/', function ($m) {
            $href = safe_href(html_entity_decode($m[2], ENT_QUOTES, 'UTF-8'));
            return $href === '' ? $m[1] : '<a href="' . h($href) . '" target="_blank" rel="noopener noreferrer">' . $m[1] . '</a>';
        }, $s);
        $s = preg_replace('/\*\*(.+?)\*\*/s', '<strong>$1</strong>', $s);
        return preg_replace('/(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])/s', '<em>$1</em>', $s);
    };
    $out = '';
    foreach (preg_split('/\n\s*\n/', $text) as $block) {
        $lines = explode("\n", trim($block));
        if (count(array_filter($lines, fn($l) => preg_match('/^\s*[-•]\s+/', $l))) === count($lines)) {
            $out .= '<ul>' . implode('', array_map(fn($l) => '<li>' . $inline(preg_replace('/^\s*[-•]\s+/', '', $l)) . '</li>', $lines)) . '</ul>';
        } elseif (str_starts_with($lines[0], '> ')) {
            $out .= '<blockquote>' . implode('<br>', array_map(fn($l) => $inline(preg_replace('/^>\s?/', '', $l)), $lines)) . '</blockquote>';
        } else {
            $out .= '<p>' . implode('<br>', array_map($inline, $lines)) . '</p>';
        }
    }
    return $out;
}

function money($v): string
{
    return str_replace(' ', ' ', number_format((float)$v, 2, ',', ' ')) . ' €';
}

const MONTHS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
function date_fr(string $iso, bool $year = true): string
{
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $iso, $m)) return '';
    return (int)$m[3] . ' ' . MONTHS_FR[(int)$m[2] - 1] . ($year ? ' ' . $m[1] : '');
}

const CETE_LOGO = '<svg class="cete-logo" viewBox="0 0 55 18" role="img" aria-label="Cété Studio"><path d="M7.12 17.09C2.98 17.09 0 14.03 0 9.91 0 5.79 3.03 2.74 7.12 2.74c2.82 0 5.24 1.38 6.33 4.06L11.16 8c-.48-1.49-1.99-2.82-4.04-2.82-2.55 0-4.41 1.97-4.41 4.73 0 2.87 1.94 4.73 4.41 4.73 1.86 0 3.56-.98 4.25-2.98l2.26 1.07c-1.06 2.98-3.61 4.36-6.51 4.36Z"/><path d="M22.33 17.09c-4.04 0-6.89-2.95-6.89-7.26 0-4.25 3.03-7.09 6.91-7.09 4.15 0 6.51 3.16 6.51 6.77 0 .53-.03 1.04-.08 1.36H18.1c.35 2.39 1.99 3.88 4.28 3.88 1.7 0 3.14-.77 3.91-2.02l1.96 1.28c-1.06 1.8-3.16 3.08-5.92 3.08Zm-4.2-8.45h8.16c-.03-1.94-1.68-3.59-3.96-3.59-2.31 0-3.8 1.51-4.2 3.59Z"/><path d="M36.63 16.74c-2.13 0-3.72-1.11-3.72-3.69V5.42h-2.39V3.08h2.44V0h2.61v3.08h4.06v2.34h-4.06v7.5c0 1.06.56 1.46 1.38 1.46h2.45v2.36h-2.77Z"/><path d="M48.46 17.09c-4.04 0-6.88-2.95-6.88-7.26 0-4.25 3.03-7.09 6.91-7.09C52.63 2.74 55 5.9 55 9.51c0 .53-.03 1.04-.08 1.36H44.24c.34 2.39 1.99 3.88 4.28 3.88 1.7 0 3.13-.77 3.9-2.02l1.97 1.28c-1.06 1.8-3.16 3.08-5.93 3.08Zm-4.2-8.45h8.16c-.03-1.94-1.67-3.59-3.96-3.59-2.31 0-3.8 1.51-4.2 3.59Z"/></svg>';

function layout_start(string $title): string
{
    return '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">'
        . '<meta name="theme-color" content="#0a0a0c"><title>' . h($title) . '</title><link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">'
        . '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
        . '<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@300;400;500&display=swap" rel="stylesheet">'
        . '<link rel="stylesheet" href="/assets/proposal.css?v=1"></head><body><canvas id="bg" aria-hidden="true"></canvas>';
}
function layout_end(): string
{
    return '<script src="/assets/bg.js?v=4" defer></script><script src="/assets/proposal.js?v=1" defer></script></body></html>';
}

// ---------- Accès ----------
if (!config()) page_error(404, 'Page introuvable', 'Cette proposition n\'existe pas ou n\'est plus en ligne.');
$slug = (string)($_GET['s'] ?? '');
// Repli si l'hébergement transmet /p/<adresse> sans le paramètre (négociation de contenu Apache) : l'adresse est lue dans l'URL.
if ($slug === '' && preg_match('#/p(?:\.php)?/([a-z0-9-]+)(?:/(cover|logo))?/?(?:\?|$)#', (string)($_SERVER['REQUEST_URI'] ?? ''), $m)) {
    $slug = $m[1];
    if (!empty($m[2])) $_GET['img'] = $m[2];
}
if (!preg_match('/^[a-z0-9]+(-[a-z0-9]+)*$/', $slug)) page_error(404, 'Page introuvable', 'Cette proposition n\'existe pas ou n\'est plus en ligne.');
$pdo = db();
$st = $pdo->prepare('SELECT * FROM proposals WHERE slug = ?');
$st->execute([$slug]);
$p = $st->fetch();

$owner = false;
if (isset($_COOKIE['cete_session'])) {
    start_session();
    $owner = !empty($_SESSION['uid']);
    session_write_close();
}
if (!$p || ($p['status'] !== 'published' && !$owner)) page_error(404, 'Page introuvable', 'Cette proposition n\'existe pas ou n\'est plus en ligne.');

$id = (int)$p['id'];
$cookie = 'cete_p' . $id;
$token = hash_hmac('sha256', $id . '|' . $p['slug'] . '|' . (string)$p['secret'], vault_key());
$unlocked = $owner || empty($p['secret']) || hash_equals($token, (string)($_COOKIE[$cookie] ?? ''));
$secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
$self = '/p/' . $p['slug'];

// Images (couverture, logo) : servies seulement aux visiteurs autorisés.
if (isset($_GET['img'])) {
    $kind = (string)$_GET['img'];
    if (!$unlocked || !in_array($kind, ['cover', 'logo'], true) || $p[$kind] === '' || !is_file(prop_img_path($p[$kind]))) { http_response_code(404); exit; }
    $ext = pathinfo($p[$kind], PATHINFO_EXTENSION);
    header('Content-Type: ' . (array_search($ext, PROP_IMG_MIMES, true) ?: 'application/octet-stream'));
    header('Cache-Control: private, max-age=86400');
    header('X-Content-Type-Options: nosniff');
    if ($ext === 'svg') header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox");
    header('Content-Length: ' . filesize(prop_img_path($p[$kind])));
    readfile(prop_img_path($p[$kind]));
    exit;
}

$error = '';
if (!$unlocked && ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    $ip = 'p:' . substr((string)($_SERVER['REMOTE_ADDR'] ?? '?'), 0, 60);
    $pdo->prepare('DELETE FROM login_attempts WHERE ts < ?')->execute([time() - 900]);
    $st = $pdo->prepare('SELECT COUNT(*) FROM login_attempts WHERE ip = ?');
    $st->execute([$ip]);
    if ((int)$st->fetchColumn() >= 10) {
        $error = 'Trop de tentatives. Réessayez dans 15 minutes.';
    } elseif (hash_equals(vault_open($p['secret']), (string)($_POST['password'] ?? ''))) {
        setcookie($cookie, $token, ['expires' => time() + 30 * 86400, 'path' => '/p/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Lax']);
        header('Location: ' . $self, true, 303);
        exit;
    } else {
        $pdo->prepare('INSERT INTO login_attempts (ip, ts) VALUES (?, ?)')->execute([$ip, time()]);
        $error = 'Mot de passe incorrect.';
    }
}

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: private, no-store');

if (!$unlocked) {
    echo layout_start('Proposition ' . $p['name'] . ' — Cété Studio')
        . '<main class="gate"><form class="gate-card glass" method="post" action="' . h($self) . '">' . CETE_LOGO
        . '<p class="overline">Proposition confidentielle</p><h1>' . h($p['name']) . '</h1>'
        . '<p class="muted">Cette page est protégée. Saisissez le mot de passe transmis par Cété Studio.</p>'
        . '<label class="field"><span>Mot de passe</span><input class="input" type="password" name="password" autocomplete="current-password" required autofocus></label>'
        . ($error ? '<p class="error" role="alert">' . h($error) . '</p>' : '')
        . '<button class="btn" type="submit">Accéder à la proposition</button></form></main>' . layout_end();
    exit;
}

if (!$owner) $pdo->prepare('UPDATE proposals SET views = views + 1, last_view = ? WHERE id = ?')->execute([date('c'), $id]);

// ---------- Contenu ----------
$c = json_decode((string)$p['content'], true) ?: [];
$on = fn(string $k) => ($c['sections'][$k] ?? true) !== false;
$ct = (setting_get('proposals') ?: []) + props_defaults();
$v = substr(md5($p['cover'] . $p['logo']), 0, 8);
$img = fn(string $k) => h($self . '/' . $k . '?v=' . $v);

$sections = [];
if ($on('projet')) $sections[] = ['projet', 'Projet'];
if ($on('arbo') && !empty($c['arbo']['tree'])) $sections[] = ['arborescence', 'Arborescence'];
if ($on('seo')) $sections[] = ['referencement', 'Référencement'];
if ($on('planning') && !empty($c['planning']['phases'])) $sections[] = ['planning', 'Planning'];
if ($on('devis')) $sections[] = ['devis', 'Devis'];
$sections[] = ['contact', 'Contact'];

$n = 0;
$head = function (string $a, string $b, string $id) use (&$n): string {
    $n++;
    return '<header class="sec-head"><p class="overline">' . str_pad((string)$n, 2, '0', STR_PAD_LEFT) . '</p><h2 class="sec-title">' . h($a) . '<span>' . h($b) . '</span></h2></header>';
};

ob_start();
echo layout_start(($c['subtitle'] ?? '') !== '' ? $p['name'] . ' — ' . $c['subtitle'] : 'Proposition ' . $p['name'] . ' — Cété Studio');
if ($owner && $p['status'] !== 'published') echo '<div class="preview-flag">Aperçu · brouillon non publié, visible uniquement depuis l\'outil</div>';
?>
<nav class="topnav glass" aria-label="Sections">
  <a class="brand" href="#top" aria-label="Haut de page"><?= CETE_LOGO ?></a>
  <div class="links"><?php foreach ($sections as [$a, $l]) echo '<a href="#' . $a . '">' . h($l) . '</a>'; ?></div>
</nav>
<main id="top">
  <section class="hero">
    <div class="cover<?= $p['cover'] ? '' : ' empty' ?>">
      <?php if ($p['cover']): ?><img src="<?= $img('cover') ?>" alt="" fetchpriority="high"><?php endif; ?>
      <?php if ($p['logo']): ?><div class="client-logo glass"><img src="<?= $img('logo') ?>" alt="<?= h($p['name']) ?>"></div><?php endif; ?>
    </div>
    <div class="hero-text wrap">
      <div class="hero-title"><h1><?= h($p['name']) ?></h1><?php if (($c['year'] ?? '') !== ''): ?><p class="year"><?= h($c['year']) ?></p><?php endif; ?></div>
      <?php if (($c['subtitle'] ?? '') !== ''): ?><p class="subtitle"><?= h($c['subtitle']) ?></p><?php endif; ?>
      <?php if (!empty($c['tags'])): ?><ul class="tags"><?php foreach ((array)$c['tags'] as $t) if (trim((string)$t) !== '') echo '<li>' . h($t) . '</li>'; ?></ul><?php endif; ?>
    </div>
  </section>

<?php if ($on('projet')): ?>
  <section class="sec wrap" id="projet">
    <?= $head('Le projet', 'plus en détails.', 'projet') ?>
    <?php if (trim((string)($c['intro'] ?? '')) !== ''): ?><div class="intro glass rt"><?= md($c['intro']) ?></div><?php endif; ?>
    <?php foreach ((array)($c['blocks'] ?? []) as $b): ?>
      <article class="block">
        <h3 class="block-title"><?= h($b['title'] ?? '') ?></h3>
        <div class="items">
        <?php foreach ((array)($b['items'] ?? []) as $it): ?>
          <div class="item glass"><?php if (($it['title'] ?? '') !== ''): ?><h4><?= h($it['title']) ?></h4><?php endif; ?><div class="rt"><?= md($it['text'] ?? '') ?></div></div>
        <?php endforeach; ?>
        </div>
      </article>
    <?php endforeach; ?>
  </section>
<?php endif; ?>

<?php if ($on('arbo') && !empty($c['arbo']['tree'])):
    $lines = array_values(array_filter(explode("\n", str_replace("\r", '', (string)$c['arbo']['tree'])), fn($l) => trim($l) !== '')); ?>
  <section class="sec wrap" id="arborescence">
    <?= $head('Arborescence', 'du site internet.', 'arborescence') ?>
    <div class="panel glass">
      <div class="rt"><?= md($c['arbo']['intro'] ?? '') ?></div>
      <ol class="tree">
      <?php foreach ($lines as $l):
          $lvl = preg_match('/^(\s{2,}|\t|-\s|—\s|>\s)/', $l) ? 2 : 1;
          $label = trim(preg_replace('/^(\s+|-\s|—\s|>\s)+/', '', $l));
          $code = preg_match('/^(G\d+)\s*(→|->|:|-)\s*(.+)$/u', $label, $m) ? [$m[1], $m[3]] : ['', $label]; ?>
        <li class="lvl<?= $lvl ?>"><?= $code[0] !== '' ? '<b>' . h($code[0]) . '</b>' : '' ?><span><?= h($code[1]) ?></span></li>
      <?php endforeach; ?>
      </ol>
      <?php if (trim((string)($c['arbo']['note'] ?? '')) !== ''): ?><div class="note rt"><?= md($c['arbo']['note']) ?></div><?php endif; ?>
    </div>
  </section>
<?php endif; ?>

<?php if ($on('seo')): ?>
  <section class="sec wrap" id="referencement">
    <?= $head($c['seo']['title'] ?? 'Référencement', 'naturel.', 'referencement') ?>
    <div class="panel glass rt"><?= md($c['seo']['text'] ?? '') ?></div>
  </section>
<?php endif; ?>

<?php if ($on('planning') && !empty($c['planning']['phases'])):
    $phases = array_values(array_filter((array)$c['planning']['phases'], fn($x) => trim((string)($x['label'] ?? '')) !== ''));
    $total = 1;
    foreach ($phases as $ph) $total = max($total, (int)($ph['start'] ?? 1) + max(1, (int)($ph['weeks'] ?? 1)) - 1);
    $start = (string)($c['planning']['start'] ?? ''); ?>
  <section class="sec wrap" id="planning">
    <?= $head('Le rétroplanning', 'indicatif.', 'planning') ?>
    <div class="panel glass">
      <div class="rt"><?= md($c['planning']['intro'] ?? '') ?></div>
      <div class="gantt" data-weeks="<?= $total ?>">
        <div class="g-scale" aria-hidden="true"><span></span><div class="g-weeks"><?php for ($w = 1; $w <= $total; $w++) echo '<i>S' . $w . '</i>'; ?></div></div>
        <?php foreach ($phases as $i => $ph):
            $s = max(1, (int)($ph['start'] ?? 1)); $d = max(1, (int)($ph['weeks'] ?? 1));
            $when = 'Semaine' . ($d > 1 ? 's ' . $s . ' à ' . ($s + $d - 1) : ' ' . $s);
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $start)) {
                $a = (new DateTimeImmutable($start))->modify('+' . (($s - 1) * 7) . ' days');
                $when = 'Du ' . date_fr($a->format('Y-m-d'), false) . ' au ' . date_fr($a->modify('+' . ($d * 7 - 3) . ' days')->format('Y-m-d'));
            } ?>
        <div class="g-row"><div class="g-label"><span class="dot c<?= $i % 5 ?>"></span><span><b><?= h($ph['label']) ?></b><small><?= h($when) ?></small></span></div>
          <div class="g-track"><i class="g-bar c<?= $i % 5 ?>" data-css="--s:<?= ($s - 1) / $total * 100 ?>%;--w:<?= $d / $total * 100 ?>%"></i></div></div>
        <?php endforeach; ?>
      </div>
    </div>
  </section>
<?php endif; ?>

<?php if ($on('devis')):
    $dv = (array)($c['devis'] ?? []);
    $lines = array_values(array_filter((array)($dv['lines'] ?? []), fn($l) => trim((string)($l['label'] ?? '')) !== ''));
    $ht = 0.0;
    foreach ($lines as $l) $ht += (float)($l['qty'] ?? 1) * (float)($l['price'] ?? 0);
    $vat = (float)($dv['vat'] ?? 20);
    $ttc = $ht * (1 + $vat / 100);
    $dep = (float)($dv['deposit'] ?? 0);
    $cgvUrl = safe_href((string)(($c['cgv']['url'] ?? '') ?: $ct['cgv_url']));
    $pdf = safe_href((string)($dv['pdf_url'] ?? '')); ?>
  <section class="sec wrap" id="devis">
    <?= $head('Proposition', 'tarifaire et CGV.', 'devis') ?>
    <?php if (trim((string)($dv['intro'] ?? '')) !== ''): ?><div class="intro rt"><?= md($dv['intro']) ?></div><?php endif; ?>
    <article class="quote glass">
      <header class="quote-head">
        <div><p class="overline accent"><?= h(trim('Devis' . (($dv['number'] ?? '') !== '' ? ' n° ' . $dv['number'] : '') . (($dv['date'] ?? '') !== '' ? ' — le ' . date_fr((string)$dv['date']) : ''))) ?></p>
          <h3><?= h(($dv['title'] ?? '') ?: ($c['subtitle'] ?? 'Proposition')) ?></h3></div>
        <?php if ($pdf): ?><a class="btn" href="<?= h($pdf) ?>" target="_blank" rel="noopener noreferrer">Consulter le devis</a><?php endif; ?>
      </header>
      <?php if ($lines): ?>
      <div class="q-table" role="table" aria-label="Détail du devis">
        <div class="q-row q-th" role="row"><span role="columnheader">Désignation</span><span role="columnheader">Qté</span><span role="columnheader">Prix unitaire HT</span><span role="columnheader">Total HT</span></div>
        <?php foreach ($lines as $l): $q = (float)($l['qty'] ?? 1); $pu = (float)($l['price'] ?? 0); ?>
        <div class="q-row" role="row"><span role="cell"><b><?= h($l['label']) ?></b><?php if (trim((string)($l['detail'] ?? '')) !== ''): ?><small><?= nl2br(h($l['detail'])) ?></small><?php endif; ?></span>
          <span role="cell" data-l="Qté"><?= h(rtrim(rtrim(number_format($q, 2, ',', ''), '0'), ',')) ?></span><span role="cell" data-l="PU HT"><?= money($pu) ?></span><span role="cell" data-l="Total HT"><?= money($q * $pu) ?></span></div>
        <?php endforeach; ?>
      </div>
      <dl class="q-totals">
        <div><dt>Total HT</dt><dd><?= money($ht) ?></dd></div>
        <div><dt>TVA <?= h(rtrim(rtrim(number_format($vat, 2, ',', ''), '0'), ',')) ?> %</dt><dd><?= money($ttc - $ht) ?></dd></div>
        <div class="grand"><dt>Total TTC</dt><dd><?= money($ttc) ?></dd></div>
        <?php if ($dep > 0): ?><div class="dep"><dt>Acompte de <?= h(rtrim(rtrim(number_format($dep, 2, ',', ''), '0'), ',')) ?> % à la signature</dt><dd><?= money($ttc * $dep / 100) ?> TTC</dd></div><?php endif; ?>
      </dl>
      <?php endif; ?>
      <?php if (trim((string)($dv['note'] ?? '')) !== '' || ($dv['validity'] ?? '') !== ''): ?><div class="q-note rt"><?= md($dv['note'] ?? '') ?><?php if (($dv['validity'] ?? '') !== ''): ?><p class="muted">Devis valable <?= h($dv['validity']) ?>.</p><?php endif; ?></div><?php endif; ?>
    </article>
    <?php if ($cgvUrl || trim((string)($c['cgv']['text'] ?? '')) !== ''): ?>
    <article class="cgv glass">
      <div><p class="overline">CGV</p><h3><?= h($ct['cgv_label']) ?></h3></div>
      <?php if ($cgvUrl): ?><a class="btn secondary" href="<?= h($cgvUrl) ?>" target="_blank" rel="noopener noreferrer">Consulter les CGV</a><?php endif; ?>
      <?php if (trim((string)($c['cgv']['text'] ?? '')) !== ''): ?><details><summary>Lire les conditions générales de vente</summary><div class="rt"><?= md($c['cgv']['text']) ?></div></details><?php endif; ?>
    </article>
    <?php endif; ?>
  </section>
<?php endif; ?>

  <section class="contact" id="contact">
    <?php if ($p['cover']): ?><img class="contact-bg" src="<?= $img('cover') ?>" alt="" loading="lazy"><?php endif; ?>
    <div class="wrap contact-in">
      <div class="contact-card glass">
        <?= $head('Contacter', 'Cété Studio.', 'contact') ?>
        <div class="rt"><?= md(($c['contact']['text'] ?? '') ?: "Si vous avez la moindre question sur votre projet, n'hésitez pas à nous contacter par mail ou directement réserver un créneau de rendez-vous. Vous pouvez aussi nous joindre par téléphone.") ?></div>
        <div class="ctas">
          <?php if ($ct['email'] !== ''): ?><a class="btn" href="mailto:<?= h($ct['email']) ?>?subject=<?= rawurlencode('Proposition ' . $p['name']) ?>">Contacter par mail</a><?php endif; ?>
          <?php if (safe_href($ct['meeting_url'])): ?><a class="btn secondary" href="<?= h(safe_href($ct['meeting_url'])) ?>" target="_blank" rel="noopener noreferrer">Prendre un rendez-vous</a><?php endif; ?>
          <?php if ($ct['phone'] !== ''): ?><a class="btn secondary" href="tel:<?= h(preg_replace('/[^\d+]/', '', $ct['phone'])) ?>"><?= h($ct['phone']) ?></a><?php endif; ?>
        </div>
      </div>
    </div>
    <footer class="foot wrap">
      <?= CETE_LOGO ?>
      <nav aria-label="Cété Studio"><?php foreach ([['website', 'Cété Studio'], ['linkedin', 'LinkedIn'], ['instagram', 'Instagram'], ['facebook', 'Facebook']] as [$k, $l]) if (safe_href($ct[$k])) echo '<a href="' . h(safe_href($ct[$k])) . '" target="_blank" rel="noopener noreferrer">' . $l . '</a>'; ?></nav>
    </footer>
  </section>
</main>
<?php
echo layout_end();
ob_end_flush();
