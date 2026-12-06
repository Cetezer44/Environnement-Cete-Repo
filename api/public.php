<?php
// Environnement Cete — flux public en lecture seule, lu par la page d'accueil de cete.studio :
// projets visibles du slider, modale contact et réseaux sociaux (édités dans la page « CMS » de l'outil).
// Aucune session, aucune écriture, aucune donnée de gestion : seulement ce qui s'affiche déjà sur le site.
declare(strict_types=1);
require __DIR__ . '/lib.php';
require __DIR__ . '/site.php';

const SITE_ORIGINS = ['https://cete.studio', 'https://www.cete.studio'];

$origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
if (in_array($origin, SITE_ORIGINS, true) || (getenv('CETE_SQLITE') && preg_match('#^http://(localhost|127\.0\.0\.1)(:\d+)?$#', $origin))) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
}
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') fail(405, 'Méthode non autorisée.');
if (config() === null) fail(503, 'Application non installée.');

$secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
$host = preg_replace('/[^a-z0-9.:-]/i', '', (string)($_SERVER['HTTP_HOST'] ?? 'dashboard.cete.studio'));
$base = ($secure ? 'https' : 'http') . '://' . $host;

$feed = site_feed(db(), $base);
http_response_code(200);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: public, max-age=60');
header('X-Content-Type-Options: nosniff');
echo json_encode($feed, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
