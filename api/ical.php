<?php
// Environnement Cete — lecture des agendas Google par leur adresse iCal secrète (lecture seule).
// L'adresse est chiffrée en base (coffre) et ne repart jamais vers le navigateur ; le flux est mis en cache 5 minutes.
declare(strict_types=1);

const ICAL_TTL = 300;
const ICAL_MAX_DAYS = 62;
const ICAL_TZ = 'Europe/Paris';

/** Agendas enregistrés : [{id, name, color, url (scellée)}]. */
function calendars_all(): array
{
    $c = setting_get('calendars');
    return is_array($c) ? array_values($c) : [];
}

/** Version publique (sans l'adresse). */
function calendars_public(): array
{
    return array_map(fn($c) => ['id' => $c['id'], 'name' => $c['name'], 'color' => $c['color']], calendars_all());
}

function calendar_url_ok(string $url): bool
{
    if (!preg_match('#^https://#i', $url) || !filter_var($url, FILTER_VALIDATE_URL) || strlen($url) > 2000) return false;
    $host = (string)parse_url($url, PHP_URL_HOST);
    $ip = gethostbyname($host);
    // Pas d'adresse interne : le serveur ne va chercher que des agendas publics sur Internet.
    return $ip !== $host && filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
}

function calendar_save(array $in): array
{
    $cals = calendars_all();
    $id = (string)($in['id'] ?? '');
    $name = mb_substr(trim((string)($in['name'] ?? '')), 0, 80);
    $color = preg_match('/^#[0-9a-f]{6}$/i', (string)($in['color'] ?? '')) ? strtolower($in['color']) : '#8fa98b';
    $url = trim((string)($in['url'] ?? ''));
    $url = preg_replace('#^webcal://#i', 'https://', $url);
    if ($name === '') api_error(422, "Donne un nom à l'agenda.");
    $i = $id === '' ? null : array_search($id, array_column($cals, 'id'), true);
    if ($id !== '' && $i === false) api_error(404, 'Agenda introuvable.');
    if ($i === null && $url === '') api_error(422, "Colle l'adresse secrète au format iCal de l'agenda.");
    if ($url !== '' && !calendar_url_ok($url)) api_error(422, "Adresse invalide : colle l'« Adresse secrète au format iCal » (https://calendar.google.com/…/basic.ics).");
    if ($url !== '') {
        $ics = ical_download($url);
        if (!str_contains($ics, 'BEGIN:VCALENDAR')) api_error(422, "Cette adresse ne renvoie pas un agenda iCal. Vérifie qu'il s'agit bien de l'adresse secrète.");
    }
    $row = ['id' => $id ?: bin2hex(random_bytes(6)), 'name' => $name, 'color' => $color, 'url' => $url !== '' ? vault_seal($url) : $cals[$i]['url']];
    if ($i === null) $cals[] = $row; else $cals[$i] = $row;
    setting_set('calendars', $cals);
    ical_cache_clear($row['id']);
    return calendars_public();
}

function calendar_delete(string $id): array
{
    setting_set('calendars', array_values(array_filter(calendars_all(), fn($c) => $c['id'] !== $id)));
    ical_cache_clear($id);
    return calendars_public();
}

function ical_cache_file(string $id): string
{
    $dir = __DIR__ . '/../cache';
    if (!is_dir($dir)) { @mkdir($dir, 0700, true); @file_put_contents("$dir/.htaccess", "Require all denied\n"); }
    return $dir . '/ical-' . preg_replace('/[^a-f0-9]/', '', $id) . '.ics';
}

function ical_cache_clear(string $id): void
{
    @unlink(ical_cache_file($id));
}

function ical_download(string $url): string
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 3, CURLOPT_TIMEOUT => 15,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => 'EnvironnementCete/1.0', CURLOPT_ENCODING => '']);
    $body = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if (!is_string($body) || $code !== 200) api_error(502, "L'agenda n'a pas pu être lu (réponse $code). Vérifie l'adresse iCal dans Configuration.");
    if (strlen($body) > 20_000_000) api_error(502, 'Agenda trop volumineux.');
    return $body;
}

/** Flux de l'agenda, depuis le cache s'il a moins de 5 minutes (sauf $fresh). */
function ical_get(array $cal, bool $fresh = false): string
{
    $file = ical_cache_file($cal['id']);
    if (!$fresh && is_file($file) && time() - filemtime($file) < ICAL_TTL) return (string)file_get_contents($file);
    try {
        $ics = ical_download(vault_open($cal['url']));
    } catch (Throwable $e) {
        if (is_file($file)) return (string)file_get_contents($file); // hors ligne : dernière version connue
        throw $e;
    }
    @file_put_contents($file, $ics, LOCK_EX);
    @chmod($file, 0600);
    return $ics;
}

/* ---------- Lecture du format iCalendar (RFC 5545) ---------- */

function ical_unescape(string $v): string
{
    return strtr($v, ['\\n' => "\n", '\\N' => "\n", '\\,' => ',', '\\;' => ';', '\\\\' => '\\']);
}

/** Découpe les VEVENT : [[prop => [[params, value], …]], …]. */
function ical_parse(string $ics): array
{
    $ics = preg_replace("/\r?\n[ \t]/", '', str_replace("\r\n", "\n", $ics));
    $events = [];
    $cur = null;
    $depth = 0;
    foreach (explode("\n", $ics) as $line) {
        if ($line === '') continue;
        if ($line === 'BEGIN:VEVENT') { $cur = []; $depth = 0; continue; }
        if ($cur === null) continue;
        if ($line === 'END:VEVENT') { $events[] = $cur; $cur = null; continue; }
        if (str_starts_with($line, 'BEGIN:')) { $depth++; continue; } // VALARM…
        if (str_starts_with($line, 'END:')) { $depth--; continue; }
        if ($depth > 0) continue;
        if (!preg_match('/^([A-Za-z0-9-]+)((?:;[^:]*)?):(.*)$/s', $line, $m)) continue;
        $params = [];
        if ($m[2] !== '' && preg_match_all('/;([A-Za-z0-9-]+)=("[^"]*"|[^;]*)/', $m[2], $pm, PREG_SET_ORDER)) {
            foreach ($pm as $p) $params[strtoupper($p[1])] = trim($p[2], '"');
        }
        $cur[strtoupper($m[1])][] = [$params, $m[3]];
    }
    return $events;
}

function ical_tz(?string $tzid, DateTimeZone $fallback): DateTimeZone
{
    if (!$tzid) return $fallback;
    try { return new DateTimeZone($tzid); } catch (Throwable $e) { return $fallback; }
}

/** [DateTimeImmutable, allDay] dans le fuseau de l'événement. */
function ical_date(array $prop, DateTimeZone $tz): ?array
{
    [$params, $v] = $prop;
    $v = trim($v);
    if (($params['VALUE'] ?? '') === 'DATE' || preg_match('/^\d{8}$/', $v)) {
        $d = DateTimeImmutable::createFromFormat('!Ymd', substr($v, 0, 8), $tz);
        return $d ? [$d, true] : null;
    }
    if (str_ends_with($v, 'Z')) {
        $d = DateTimeImmutable::createFromFormat('Ymd\THis\Z', $v, new DateTimeZone('UTC'));
        return $d ? [$d->setTimezone($tz), false] : null;
    }
    $d = DateTimeImmutable::createFromFormat('Ymd\THis', substr($v, 0, 15), ical_tz($params['TZID'] ?? null, $tz));
    return $d ? [$d, false] : null;
}

function ical_duration(string $v): ?DateInterval
{
    $neg = str_starts_with($v, '-');
    $v = ltrim($v, '+-');
    if (preg_match('/^P(\d+)W$/', $v, $m)) $v = 'P' . ($m[1] * 7) . 'D';
    try { $i = new DateInterval($v); } catch (Throwable $e) { return null; }
    $i->invert = $neg ? 1 : 0;
    return $i;
}

const ICAL_DAYS = ['MO' => 1, 'TU' => 2, 'WE' => 3, 'TH' => 4, 'FR' => 5, 'SA' => 6, 'SU' => 7];

/** n-ième jour de semaine du mois (n négatif = depuis la fin). */
function ical_nth_weekday(int $y, int $mo, int $dow, int $n, DateTimeZone $tz): ?DateTimeImmutable
{
    $first = new DateTimeImmutable(sprintf('%04d-%02d-01', $y, $mo), $tz);
    $days = (int)$first->format('t');
    $list = [];
    for ($d = 1; $d <= $days; $d++) if ((int)$first->setDate($y, $mo, $d)->format('N') === $dow) $list[] = $d;
    $idx = $n > 0 ? $n - 1 : count($list) + $n;
    return isset($list[$idx]) ? $first->setDate($y, $mo, $list[$idx]) : null;
}

/** Dates de début (même heure murale) d'une règle RRULE, jusqu'à $until. */
function ical_rrule(string $rule, DateTimeImmutable $start, DateTimeImmutable $rangeEnd, DateTimeZone $tz): array
{
    $r = [];
    foreach (explode(';', $rule) as $part) { [$k, $v] = array_pad(explode('=', $part, 2), 2, ''); $r[strtoupper($k)] = $v; }
    $freq = $r['FREQ'] ?? '';
    $interval = max(1, (int)($r['INTERVAL'] ?? 1));
    $count = isset($r['COUNT']) ? (int)$r['COUNT'] : null;
    $until = null;
    if (!empty($r['UNTIL'])) { $u = ical_date([[], $r['UNTIL']], $tz); if ($u) $until = $u[1] ? $u[0]->setTime(23, 59, 59) : $u[0]; }
    $end = $until && $until < $rangeEnd ? $until : $rangeEnd;
    $byday = [];
    foreach (array_filter(explode(',', $r['BYDAY'] ?? '')) as $b) {
        if (preg_match('/^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/', $b, $m)) $byday[] = [(int)($m[1] ?? 0), ICAL_DAYS[$m[2]]];
    }
    $bymonthday = array_map('intval', array_filter(explode(',', $r['BYMONTHDAY'] ?? '')));
    $bymonth = array_map('intval', array_filter(explode(',', $r['BYMONTH'] ?? '')));
    $bysetpos = isset($r['BYSETPOS']) ? (int)$r['BYSETPOS'] : 0;
    [$H, $i, $s] = [(int)$start->format('H'), (int)$start->format('i'), (int)$start->format('s')];
    $at = fn(DateTimeImmutable $d) => $d->setTime($H, $i, $s);

    $out = [];
    $n = 0;
    $emit = function (array $cands) use (&$out, &$n, $count, $start, $end): bool {
        sort($cands);
        foreach ($cands as $c) {
            if ($c < $start) continue;
            if ($c > $end) return false;
            if ($count !== null && $n >= $count) return false;
            $n++;
            $out[] = $c;
        }
        return !($count !== null && $n >= $count);
    };

    $monthDays = function (int $y, int $mo) use ($byday, $bymonthday, $bysetpos, $start, $tz, $at): array {
        $base = new DateTimeImmutable(sprintf('%04d-%02d-01', $y, $mo), $tz);
        $dim = (int)$base->format('t');
        $c = [];
        if ($byday) {
            foreach ($byday as [$ord, $dow]) {
                if ($ord) { $d = ical_nth_weekday($y, $mo, $dow, $ord, $tz); if ($d) $c[] = $at($d); }
                else for ($d = 1; $d <= $dim; $d++) { $x = $base->setDate($y, $mo, $d); if ((int)$x->format('N') === $dow) $c[] = $at($x); }
            }
            if ($bymonthday) $c = array_filter($c, fn($x) => in_array((int)$x->format('j'), $bymonthday, true));
        } elseif ($bymonthday) {
            foreach ($bymonthday as $md) { $d = $md > 0 ? $md : $dim + $md + 1; if ($d >= 1 && $d <= $dim) $c[] = $at($base->setDate($y, $mo, $d)); }
        } else {
            $d = (int)$start->format('j');
            if ($d <= $dim) $c[] = $at($base->setDate($y, $mo, $d));
        }
        sort($c);
        if ($bysetpos && $c) { $idx = $bysetpos > 0 ? $bysetpos - 1 : count($c) + $bysetpos; $c = isset($c[$idx]) ? [$c[$idx]] : []; }
        return array_values($c);
    };

    for ($guard = 0; $guard < 5000; $guard++) {
        if ($freq === 'DAILY') {
            $d = $start->modify('+' . ($guard * $interval) . ' days');
            if ($d > $end) break;
            if ($bymonth && !in_array((int)$d->format('n'), $bymonth, true)) continue;
            if ($byday && !in_array((int)$d->format('N'), array_column($byday, 1), true)) continue;
            if (!$emit([$d])) break;
        } elseif ($freq === 'WEEKLY') {
            $wk = $start->modify('-' . ((int)$start->format('N') - 1) . ' days')->modify('+' . ($guard * $interval) . ' weeks');
            if ($wk > $end) break;
            $dows = $byday ? array_column($byday, 1) : [(int)$start->format('N')];
            $c = array_map(fn($dow) => $at($wk->modify('+' . ($dow - 1) . ' days')), $dows);
            if (!$emit($c)) break;
        } elseif ($freq === 'MONTHLY') {
            $m0 = $start->setDate((int)$start->format('Y'), (int)$start->format('n'), 1)->modify('+' . ($guard * $interval) . ' months');
            if ($m0 > $end) break;
            if ($bymonth && !in_array((int)$m0->format('n'), $bymonth, true)) continue;
            if (!$emit($monthDays((int)$m0->format('Y'), (int)$m0->format('n')))) break;
        } elseif ($freq === 'YEARLY') {
            $y = (int)$start->format('Y') + $guard * $interval;
            if (new DateTimeImmutable("$y-01-01", $tz) > $end) break;
            $c = [];
            foreach ($bymonth ?: [(int)$start->format('n')] as $mo) {
                if ($byday || $bymonthday) $c = array_merge($c, $monthDays($y, $mo));
                elseif (checkdate($mo, (int)$start->format('j'), $y)) $c[] = $at($start->setDate($y, $mo, (int)$start->format('j')));
            }
            if (!$emit($c)) break;
        } else {
            return [$start];
        }
    }
    return $out;
}

/** Événements de tous les agendas entre $from et $to (dates Y-m-d, $to exclu), en heure de Paris. */
function calendar_events(string $from, string $to, bool $fresh = false): array
{
    $tz = new DateTimeZone(ICAL_TZ);
    $a = DateTimeImmutable::createFromFormat('!Y-m-d', $from, $tz);
    $b = DateTimeImmutable::createFromFormat('!Y-m-d', $to, $tz);
    if (!$a || !$b || $b <= $a || $a->diff($b)->days > ICAL_MAX_DAYS) api_error(422, 'Période invalide.');
    $out = [];
    $errors = [];
    foreach (calendars_all() as $cal) {
        try {
            $ics = ical_get($cal, $fresh);
        } catch (Throwable $e) {
            $errors[] = $cal['name'];
            continue;
        }
        $calTz = preg_match('/^X-WR-TIMEZONE:(.+)$/m', $ics, $m) ? ical_tz(trim($m[1]), $tz) : $tz;
        $raw = ical_parse($ics);
        $overrides = [];
        foreach ($raw as $ev) {
            if (!isset($ev['RECURRENCE-ID'])) continue;
            $rid = ical_date($ev['RECURRENCE-ID'][0], $calTz);
            if ($rid) $overrides[$ev['UID'][0][1] ?? ''][$rid[0]->getTimestamp()] = true;
        }
        foreach ($raw as $ev) {
            if (!isset($ev['DTSTART'])) continue;
            if (strtoupper($ev['STATUS'][0][1] ?? '') === 'CANCELLED') continue;
            $st = ical_date($ev['DTSTART'][0], $calTz);
            if (!$st) continue;
            [$start, $allDay] = $st;
            $evTz = $start->getTimezone();
            if (isset($ev['DTEND'])) { $en = ical_date($ev['DTEND'][0], $calTz); $dur = $en ? $start->diff($en[0]) : null; }
            elseif (isset($ev['DURATION'])) $dur = ical_duration(trim($ev['DURATION'][0][1]));
            else $dur = $allDay ? new DateInterval('P1D') : new DateInterval('PT0S');
            $dur ??= new DateInterval('PT1H');
            $uid = $ev['UID'][0][1] ?? md5(serialize($ev['DTSTART']));
            $starts = [$start];
            if (isset($ev['RRULE']) && !isset($ev['RECURRENCE-ID'])) {
                $starts = ical_rrule($ev['RRULE'][0][1], $start, $b->setTimezone($evTz), $evTz);
                $ex = [];
                foreach ($ev['EXDATE'] ?? [] as $p) foreach (explode(',', $p[1]) as $v) {
                    $d = ical_date([$p[0], $v], $calTz);
                    if ($d) $ex[$d[1] ? $d[0]->format('Ymd') : $d[0]->getTimestamp()] = true;
                }
                $starts = array_filter($starts, fn($s) => !isset($ex[$allDay ? $s->format('Ymd') : $s->getTimestamp()]) && !isset($overrides[$uid][$s->getTimestamp()]));
            }
            foreach ($starts as $s) {
                $e = $s->add($dur);
                if ($s >= $b || ($e <= $a && !($e == $s && $s >= $a))) continue; // hors période (les événements sans durée comptent)
                $sP = $s->setTimezone($tz);
                $eP = $e->setTimezone($tz);
                $out[] = [
                    'id' => substr(sha1($cal['id'] . $uid . $s->getTimestamp()), 0, 16),
                    'cal' => $cal['id'],
                    'title' => mb_substr(ical_unescape($ev['SUMMARY'][0][1] ?? '(Sans titre)'), 0, 300),
                    'allDay' => $allDay,
                    'start' => $allDay ? $s->format('Y-m-d') : $sP->format('Y-m-d\TH:i'),
                    'end' => $allDay ? $e->format('Y-m-d') : $eP->format('Y-m-d\TH:i'),
                    'location' => mb_substr(ical_unescape($ev['LOCATION'][0][1] ?? ''), 0, 300),
                    'description' => mb_substr(trim(strip_tags(str_ireplace(['<br>', '<br/>', '<br />'], "\n", ical_unescape($ev['DESCRIPTION'][0][1] ?? '')))), 0, 2000),
                    'url' => preg_match('#^https://#', $u = trim($ev['URL'][0][1] ?? '')) ? $u : '',
                ];
            }
        }
    }
    usort($out, fn($x, $y) => [$x['start'], $x['end']] <=> [$y['start'], $y['end']]);
    return ['events' => $out, 'errors' => $errors];
}
