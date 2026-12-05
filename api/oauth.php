<?php
// Retour de Google après « Connecter Google Agenda » (URI de redirection déclarée dans Google Cloud).
declare(strict_types=1);
require __DIR__ . '/lib.php';
require __DIR__ . '/ical.php';
require __DIR__ . '/google.php';

require_auth(false);
$err = (string)($_GET['error'] ?? '');
try {
    if ($err !== '') throw new RuntimeException($err === 'access_denied' ? 'Connexion annulée.' : "Google : $err");
    g_callback((string)($_GET['code'] ?? ''), (string)($_GET['state'] ?? ''));
    $q = 'google=ok';
} catch (Throwable $e) {
    $q = 'google=' . rawurlencode($e->getMessage());
}
header('Location: /#/configuration?' . $q, true, 302);
