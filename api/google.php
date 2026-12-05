<?php
// Environnement Cete — Google Agenda en lecture/écriture (API Calendar v3, OAuth « application Web »).
// Le secret client et le jeton de rafraîchissement sont chiffrés par le coffre ; rien de tout ça ne repart vers le navigateur.
declare(strict_types=1);

const G_SCOPE = 'https://www.googleapis.com/auth/calendar';
const G_TZ = 'Europe/Paris';
const G_MAX_DAYS = 62;

function g_tz(?string $tzid, DateTimeZone $fallback): DateTimeZone
{
    if (!$tzid) return $fallback;
    try { return new DateTimeZone($tzid); } catch (Throwable $e) { return $fallback; }
}
const G_API = 'https://www.googleapis.com/calendar/v3';

function g_settings(): array
{
    $g = setting_get('google');
    return is_array($g) ? $g : [];
}

function g_save(array $g): void
{
    setting_set('google', $g);
}

function g_redirect_uri(): string
{
    return 'https://' . preg_replace('/[^a-z0-9.\-:]/i', '', (string)($_SERVER['HTTP_HOST'] ?? 'dashboard.cete.studio')) . '/api/oauth.php';
}

/** Ce que voit le navigateur. */
function g_public(): array
{
    $g = g_settings();
    return [
        'configured' => !empty($g['client_id']) && !empty($g['client_secret']),
        'connected' => !empty($g['refresh_token']),
        'email' => $g['email'] ?? '',
        'client_id' => $g['client_id'] ?? '',
        'redirect_uri' => g_redirect_uri(),
        'calendars' => array_values($g['calendars'] ?? []),
    ];
}

function g_set_client(array $in): array
{
    $g = g_settings();
    $id = trim((string)($in['client_id'] ?? ''));
    $secret = trim((string)($in['client_secret'] ?? ''));
    if (!preg_match('/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i', $id)) api_error(422, "Identifiant client invalide (il se termine par .apps.googleusercontent.com).");
    if ($secret === '' && empty($g['client_secret'])) api_error(422, 'Colle aussi le code secret du client.');
    if ($secret !== '' && !preg_match('/^[A-Za-z0-9_\-]{10,100}$/', $secret)) api_error(422, 'Code secret invalide.');
    if (($g['client_id'] ?? '') !== $id) unset($g['refresh_token'], $g['access_token'], $g['email']); // autre client : reconnexion
    $g['client_id'] = $id;
    if ($secret !== '') $g['client_secret'] = vault_seal($secret);
    g_save($g);
    return g_public();
}

function g_http(string $method, string $url, ?array $json = null, ?array $form = null, ?string $token = null): array
{
    if (($mock = getenv('CETE_GOOGLE_MOCK')) && PHP_SAPI === 'cli-server') return g_mock($mock, $method, $url, $json); // tests locaux uniquement
    $ch = curl_init($url);
    $headers = ['Accept: application/json'];
    if ($token) $headers[] = "Authorization: Bearer $token";
    $opt = [CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_TIMEOUT => 20, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS];
    if ($json !== null) { $headers[] = 'Content-Type: application/json'; $opt[CURLOPT_POSTFIELDS] = json_encode($json, JSON_UNESCAPED_UNICODE); }
    if ($form !== null) $opt[CURLOPT_POSTFIELDS] = http_build_query($form);
    $opt[CURLOPT_HTTPHEADER] = $headers;
    curl_setopt_array($ch, $opt);
    $body = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if ($body === false) api_error(502, 'Google ne répond pas. Réessaie dans un instant.');
    $data = $body === '' ? [] : (json_decode((string)$body, true) ?? []);
    return [$code, $data];
}

function g_auth_url(): string
{
    $g = g_settings();
    if (empty($g['client_id']) || empty($g['client_secret'])) api_error(422, "Renseigne d'abord l'identifiant et le secret du client OAuth.");
    $_SESSION['g_state'] = bin2hex(random_bytes(16));
    return 'https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query([
        'client_id' => $g['client_id'], 'redirect_uri' => g_redirect_uri(), 'response_type' => 'code', 'scope' => G_SCOPE . ' email',
        'access_type' => 'offline', 'prompt' => 'consent', 'include_granted_scopes' => 'true', 'state' => $_SESSION['g_state'],
    ]);
}

/** Retour de Google après autorisation. */
function g_callback(string $code, string $state): void
{
    if ($state === '' || !hash_equals((string)($_SESSION['g_state'] ?? ''), $state)) api_error(403, 'Session de connexion Google expirée. Recommence depuis Configuration.');
    unset($_SESSION['g_state']);
    $g = g_settings();
    [$st, $tok] = g_http('POST', 'https://oauth2.googleapis.com/token', null, [
        'code' => $code, 'client_id' => $g['client_id'], 'client_secret' => vault_open($g['client_secret']),
        'redirect_uri' => g_redirect_uri(), 'grant_type' => 'authorization_code',
    ]);
    if ($st !== 200 || empty($tok['access_token'])) api_error(502, 'Google a refusé la connexion : ' . ($tok['error_description'] ?? $tok['error'] ?? "code $st"));
    if (!str_contains(' ' . ($tok['scope'] ?? G_SCOPE) . ' ', ' ' . G_SCOPE . ' ')) {
        api_error(403, "Accès à l'agenda non accordé : sur l'écran Google, coche la case « Afficher, modifier, partager et supprimer définitivement tous les agendas… » puis valide.");
    }
    if (!empty($tok['refresh_token'])) $g['refresh_token'] = vault_seal($tok['refresh_token']);
    if (empty($g['refresh_token'])) api_error(502, "Google n'a pas fourni d'accès durable. Retire l'accès dans ton compte Google puis reconnecte-toi.");
    $g['access_token'] = vault_seal($tok['access_token']);
    $g['access_exp'] = time() + (int)($tok['expires_in'] ?? 3600) - 60;
    [, $me] = g_http('GET', 'https://www.googleapis.com/oauth2/v3/userinfo', null, null, $tok['access_token']);
    $g['email'] = (string)($me['email'] ?? '');
    g_save($g);
    g_refresh_calendars();
}

function g_disconnect(): array
{
    $g = g_settings();
    if (!empty($g['refresh_token'])) { try { g_http('POST', 'https://oauth2.googleapis.com/revoke', null, ['token' => vault_open($g['refresh_token'])]); } catch (Throwable $e) { /* déjà révoqué */ } }
    unset($g['refresh_token'], $g['access_token'], $g['access_exp'], $g['email']);
    g_save($g);
    return g_public();
}

function g_token(): string
{
    $g = g_settings();
    if (empty($g['refresh_token'])) api_error(409, 'Google Agenda n\'est pas connecté.');
    if (!empty($g['access_token']) && (int)($g['access_exp'] ?? 0) > time()) return vault_open($g['access_token']);
    [$st, $tok] = g_http('POST', 'https://oauth2.googleapis.com/token', null, [
        'client_id' => $g['client_id'], 'client_secret' => vault_open($g['client_secret']),
        'refresh_token' => vault_open($g['refresh_token']), 'grant_type' => 'refresh_token',
    ]);
    if ($st !== 200 || empty($tok['access_token'])) {
        if (($tok['error'] ?? '') === 'invalid_grant') { unset($g['refresh_token'], $g['access_token']); g_save($g); api_error(409, 'L\'accès à Google Agenda a expiré ou a été retiré. Reconnecte-le dans Configuration.'); }
        api_error(502, 'Google Agenda indisponible pour le moment.');
    }
    $g['access_token'] = vault_seal($tok['access_token']);
    $g['access_exp'] = time() + (int)($tok['expires_in'] ?? 3600) - 60;
    g_save($g);
    return $tok['access_token'];
}

function g_api(string $method, string $path, ?array $json = null): array
{
    [$st, $data] = g_http($method, G_API . $path, $json, null, g_token());
    if ($st >= 400) {
        $msg = $data['error']['message'] ?? "erreur $st";
        if ($st === 403 && str_contains($msg, 'insufficient authentication scopes')) {
            $g = g_settings(); unset($g['refresh_token'], $g['access_token']); g_save($g);
            api_error(409, "L'accès à l'agenda n'a pas été accordé. Reconnecte Google Agenda en cochant la case des agendas sur l'écran Google.");
        }
        api_error($st === 404 ? 404 : ($st === 403 ? 403 : 502), "Google Agenda : $msg");
    }
    return $data;
}

/** Recharge la liste des agendas du compte (garde les choix d'affichage). */
function g_refresh_calendars(): array
{
    $g = g_settings();
    $prev = [];
    foreach ($g['calendars'] ?? [] as $c) $prev[$c['id']] = $c;
    $list = g_api('GET', '/users/me/calendarList?minAccessRole=reader&maxResults=250');
    $cals = [];
    foreach ($list['items'] ?? [] as $c) {
        if (!empty($c['deleted'])) continue;
        $cals[] = [
            'id' => $c['id'], 'name' => $c['summaryOverride'] ?? $c['summary'] ?? $c['id'],
            'color' => preg_match('/^#[0-9a-f]{6}$/i', $c['backgroundColor'] ?? '') ? strtolower($c['backgroundColor']) : '#8fa98b',
            'primary' => !empty($c['primary']), 'writable' => in_array($c['accessRole'] ?? '', ['owner', 'writer'], true),
            'on' => $prev[$c['id']]['on'] ?? (!empty($c['primary']) || !empty($c['selected'])),
        ];
    }
    usort($cals, fn($a, $b) => [$b['primary'], $a['name']] <=> [$a['primary'], $b['name']]);
    $g = g_settings();
    $g['calendars'] = $cals;
    g_save($g);
    return g_public();
}

function g_toggle_calendar(string $id, bool $on): array
{
    $g = g_settings();
    foreach ($g['calendars'] as &$c) if ($c['id'] === $id) $c['on'] = $on;
    unset($c);
    g_save($g);
    return g_public();
}

/** Événements des agendas Google affichés, au format de la page Calendrier. */
function g_events(string $from, string $to): array
{
    $tz = new DateTimeZone(G_TZ);
    $a = DateTimeImmutable::createFromFormat('!Y-m-d', $from, $tz);
    $b = DateTimeImmutable::createFromFormat('!Y-m-d', $to, $tz);
    if (!$a || !$b || $b <= $a || $a->diff($b)->days > G_MAX_DAYS) api_error(422, 'Période invalide.');
    $g = g_settings();
    if (empty($g['refresh_token'])) return ['events' => [], 'errors' => []];
    $timeMin = (new DateTimeImmutable($from, $tz))->format(DATE_RFC3339);
    $timeMax = (new DateTimeImmutable($to, $tz))->format(DATE_RFC3339);
    $out = [];
    $errors = [];
    foreach ($g['calendars'] ?? [] as $cal) {
        if (empty($cal['on'])) continue;
        $page = null;
        try {
            do {
                $q = http_build_query(array_filter(['timeMin' => $timeMin, 'timeMax' => $timeMax, 'singleEvents' => 'true', 'orderBy' => 'startTime',
                    'maxResults' => 500, 'timeZone' => G_TZ, 'pageToken' => $page]));
                $r = g_api('GET', '/calendars/' . rawurlencode($cal['id']) . '/events?' . $q);
                foreach ($r['items'] ?? [] as $e) {
                    if (($e['status'] ?? '') === 'cancelled') continue;
                    $allDay = isset($e['start']['date']);
                    $at = fn(array $p) => (new DateTimeImmutable($p['dateTime'], g_tz($p['timeZone'] ?? null, $tz)))->setTimezone($tz)->format('Y-m-d\TH:i');
                    $s = $allDay ? $e['start']['date'] : $at($e['start']);
                    $en = $allDay ? $e['end']['date'] : $at($e['end']);
                    $out[] = [
                        'id' => 'g' . substr(sha1($cal['id'] . $e['id']), 0, 15), 'cal' => 'g:' . $cal['id'], 'gcal' => $cal['id'], 'gid' => $e['id'],
                        'recurring' => !empty($e['recurringEventId']),
                        'editable' => $cal['writable'] && empty($e['locked']) && (($e['organizer']['self'] ?? false) || !empty($e['guestsCanModify']) || empty($e['attendees'])),
                        'title' => mb_substr((string)($e['summary'] ?? '(Sans titre)'), 0, 300), 'allDay' => $allDay, 'start' => $s, 'end' => $en,
                        'location' => mb_substr((string)($e['location'] ?? ''), 0, 300),
                        'description' => mb_substr(trim(strip_tags(str_ireplace(['<br>', '<br/>', '<br />'], "\n", (string)($e['description'] ?? '')))), 0, 2000),
                        'url' => (string)($e['htmlLink'] ?? ''), 'meet' => (string)($e['hangoutLink'] ?? ''),
                        'organizer' => !empty($e['organizer']['self']) ? '' : (string)($e['organizer']['displayName'] ?? $e['organizer']['email'] ?? ''),
                        'attendees' => array_values(array_map(fn($a) => ['email' => (string)($a['email'] ?? ''), 'name' => (string)($a['displayName'] ?? ''),
                            'status' => (string)($a['responseStatus'] ?? 'needsAction'), 'self' => !empty($a['self']), 'organizer' => !empty($a['organizer'])],
                            array_filter($e['attendees'] ?? [], fn($a) => empty($a['resource'])))),
                    ];
                }
                $page = $r['nextPageToken'] ?? null;
            } while ($page);
        } catch (Throwable $e) {
            $errors[] = $cal['name'];
        }
    }
    return ['events' => $out, 'errors' => $errors];
}

/** Création ou modification d'un événement. */
function g_event_save(array $in): array
{
    $g = g_settings();
    $calId = (string)($in['gcal'] ?? '');
    $cal = null;
    foreach ($g['calendars'] ?? [] as $c) if ($c['id'] === $calId) $cal = $c;
    if (!$cal) api_error(422, 'Agenda inconnu.');
    if (!$cal['writable']) api_error(403, 'Cet agenda est en lecture seule.');
    $allDay = !empty($in['allDay']);
    $start = (string)($in['start'] ?? '');
    $end = (string)($in['end'] ?? '');
    $re = $allDay ? '/^\d{4}-\d{2}-\d{2}$/' : '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/';
    if (!preg_match($re, $start) || !preg_match($re, $end)) api_error(422, 'Dates invalides.');
    if ($end < $start || (!$allDay && $end === $start)) api_error(422, 'La fin doit être après le début.');
    $body = [
        'start' => $allDay ? ['date' => $start, 'dateTime' => null, 'timeZone' => null] : ['dateTime' => $start . ':00', 'timeZone' => G_TZ, 'date' => null],
        'end' => $allDay ? ['date' => $end, 'dateTime' => null, 'timeZone' => null] : ['dateTime' => $end . ':00', 'timeZone' => G_TZ, 'date' => null],
    ];
    if (!isset($in['moveOnly'])) {
        $body['summary'] = mb_substr(trim((string)($in['title'] ?? '')), 0, 300) ?: '(Sans titre)';
        $body['location'] = mb_substr(trim((string)($in['location'] ?? '')), 0, 300);
        $body['description'] = mb_substr(trim((string)($in['description'] ?? '')), 0, 8000);
        if (isset($in['attendees'])) {
            $emails = [];
            foreach (preg_split('/[\s,;]+/', strtolower((string)$in['attendees']), -1, PREG_SPLIT_NO_EMPTY) as $m) {
                if (!filter_var($m, FILTER_VALIDATE_EMAIL)) api_error(422, "Adresse d'invité invalide : $m");
                $emails[$m] = true;
            }
            if (count($emails) > 50) api_error(422, '50 invités maximum.');
            // On garde les réponses déjà données par les invités existants.
            $prev = [];
            foreach ((array)($in['prevAttendees'] ?? []) as $a) if (is_array($a) && !empty($a['email'])) $prev[strtolower($a['email'])] = $a;
            $body['attendees'] = array_map(fn($m) => array_filter(['email' => $m, 'responseStatus' => $prev[$m]['status'] ?? null]), array_keys($emails));
        }
        if (!empty($in['meet'])) {
            $body['conferenceData'] = ['createRequest' => ['requestId' => bin2hex(random_bytes(8)), 'conferenceSolutionKey' => ['type' => 'hangoutsMeet']]];
        }
    }
    // Invitations / mises à jour par e-mail : envoyées par Google seulement si demandé.
    $notify = !empty($in['notify']) ? 'all' : 'none';
    $gid = (string)($in['gid'] ?? '');
    if ($gid === '') { $body['start'] = array_filter($body['start']); $body['end'] = array_filter($body['end']); } // création : pas de champs vides
    $from = (string)($in['fromCal'] ?? $calId);
    if ($gid !== '' && $from !== $calId) { // changement d'agenda : déplacer d'abord
        g_api('POST', '/calendars/' . rawurlencode($from) . '/events/' . rawurlencode($gid) . '/move?destination=' . rawurlencode($calId));
    }
    $path = '/calendars/' . rawurlencode($calId) . '/events' . ($gid !== '' ? '/' . rawurlencode($gid) : '') . '?conferenceDataVersion=1&sendUpdates=' . $notify;
    $e = g_api($gid !== '' ? 'PATCH' : 'POST', $path, $body);
    return ['ok' => true, 'gid' => $e['id'] ?? $gid, 'meet' => (string)($e['hangoutLink'] ?? ''), 'notified' => $notify === 'all' && !empty($e['attendees'])];
}

function g_event_delete(array $in): array
{
    g_api('DELETE', '/calendars/' . rawurlencode((string)($in['gcal'] ?? '')) . '/events/' . rawurlencode((string)($in['gid'] ?? '')) . '?sendUpdates=' . (!empty($in['notify']) ? 'all' : 'none'));
    return ['ok' => true];
}

/** Faux Google Agenda pour les tests locaux (serveur PHP intégré + variable CETE_GOOGLE_MOCK). */
function g_mock(string $file, string $method, string $url, ?array $json): array
{
    $db = is_file($file) ? json_decode((string)file_get_contents($file), true) : ['events' => []];
    $save = function () use (&$db, $file) { file_put_contents($file, json_encode($db)); };
    if (str_contains($url, 'oauth2.googleapis.com/token')) return [200, ['access_token' => 'mock', 'refresh_token' => 'mock-refresh', 'expires_in' => 3600]];
    if (str_contains($url, 'userinfo')) return [200, ['email' => 'test@gmail.com']];
    if (str_contains($url, 'calendarList')) return [200, ['items' => [['id' => 'primary@test', 'summary' => 'Charles', 'backgroundColor' => '#7f95b3', 'primary' => true, 'accessRole' => 'owner'], ['id' => 'fr.french#holiday', 'summary' => 'Jours fériés', 'backgroundColor' => '#d9c38f', 'accessRole' => 'reader', 'selected' => true]]]];
    if (!preg_match('#/calendars/([^/]+)/events(?:/([^/?]+))?(/move)?#', $url, $m)) return [404, []];
    if (isset($json['conferenceData'])) { $json['hangoutLink'] = 'https://meet.google.com/abc-defg-hij'; unset($json['conferenceData']); }
    $cal = rawurldecode($m[1]); $id = isset($m[2]) ? rawurldecode($m[2]) : '';
    if ($method === 'GET') return [200, ['items' => array_values(array_filter($db['events'], fn($e) => $e['cal'] === $cal))]];
    if ($method === 'POST' && !$id) { $e = $json + ['id' => bin2hex(random_bytes(4)), 'cal' => $cal, 'organizer' => ['self' => true]]; $db['events'][$e['id']] = $e; $save(); return [200, $e]; }
    if (!isset($db['events'][$id])) return [404, ['error' => ['message' => 'Not Found']]];
    if ($method === 'DELETE') { unset($db['events'][$id]); $save(); return [204, []]; }
    if (!empty($m[3])) { parse_str((string)parse_url($url, PHP_URL_QUERY), $q); $db['events'][$id]['cal'] = $q['destination']; $save(); return [200, $db['events'][$id]]; }
    foreach ($json as $k => $v) $db['events'][$id][$k] = is_array($v) ? array_filter($v, fn($x) => $x !== null) : $v;
    $save(); return [200, $db['events'][$id]];
}
