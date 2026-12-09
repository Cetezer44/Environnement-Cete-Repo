<?php
// Environnement Cete — messagerie Gmail : lecture en IMAP (imap.gmail.com:993), envoi en SMTP (smtp.gmail.com:465, repli 587 STARTTLS).
// Connexion par un mot de passe d'application Google (validation en deux étapes requise), chiffré par le coffre.
// Les mails restent dans Gmail : rien n'est copié en base, chaque page est lue en direct.
// Client IMAP en PHP pur (sockets) : aucune extension imap n'est nécessaire sur l'hébergement.
declare(strict_types=1);

const MAIL_PAGE = 50;
const MAIL_FONT_LINK = '<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@300;400;500&amp;display=swap" rel="stylesheet">';
const MAIL_SEND_MAX = 24_000_000;   // Gmail refuse au-delà de 25 Mo (encodage compris)
const MAIL_PART_MAX = 6_000_000;    // corps HTML ou texte affiché
const MAIL_ROLES = ['inbox' => 'Boîte de réception', 'flagged' => 'Suivis', 'important' => 'Important', 'sent' => 'Envoyés', 'drafts' => 'Brouillons',
    'all' => 'Tous les messages', 'junk' => 'Spam', 'trash' => 'Corbeille'];
const MAIL_SPECIAL = ['\\Flagged' => 'flagged', '\\Important' => 'important', '\\Sent' => 'sent', '\\Drafts' => 'drafts', '\\All' => 'all', '\\Junk' => 'junk', '\\Trash' => 'trash'];

// ---------- Réglages ----------

function mail_settings(): array
{
    $m = setting_get('mail');
    return is_array($m) ? $m : [];
}

/** Ce que voit le navigateur : jamais le mot de passe. */
function mail_public(): array
{
    $m = mail_settings();
    return ['configured' => !empty($m['email']) && !empty($m['password']), 'email' => $m['email'] ?? '', 'name' => $m['name'] ?? '',
        'signature_html' => $m['signature_html'] ?? '', 'signature_on' => ($m['signature_on'] ?? true) !== false];
}

/** Signature HTML ajoutée à la fin des mails : celle de la configuration, sinon la signature Cété Studio (assets/mail/signature.html). */
function mail_signature(): string
{
    $custom = trim((string)(mail_settings()['signature_html'] ?? ''));
    $html = $custom !== '' ? $custom : trim((string)@file_get_contents(__DIR__ . '/../assets/mail/signature.html'));
    return preg_replace('/>\s+</', '><', $html); // sans les retours à la ligne du fichier (version texte propre, mail plus léger)
}

/** Hôtes : Gmail en production ; serveur local en clair pour les tests (serveur PHP intégré + CETE_MAIL_DEV=hôte:portIMAP:portSMTP). */
function mail_hosts(): array
{
    $dev = getenv('CETE_MAIL_DEV');
    if ($dev && PHP_SAPI === 'cli-server') {
        [$h, $pi, $ps] = explode(':', $dev) + ['127.0.0.1', '1143', '1025'];
        return ['imap' => [$h, (int)$pi, false], 'smtp' => [$h, (int)$ps, 'plain']];
    }
    return ['imap' => ['imap.gmail.com', 993, true], 'smtp' => ['smtp.gmail.com', 465, 'ssl']];
}

function mail_save_settings(array $in): array
{
    $m = mail_settings();
    $email = strtolower(trim((string)($in['email'] ?? '')));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) api_error(422, 'Adresse Gmail invalide.');
    $pass = preg_replace('/\s+/', '', (string)($in['password'] ?? '')); // Google l'affiche par blocs de 4 : les espaces ne comptent pas
    if ($pass === '' && (empty($m['password']) || ($m['email'] ?? '') !== $email)) api_error(422, 'Colle le mot de passe d\'application (16 lettres).');
    if (strlen($pass) > 200) api_error(422, 'Mot de passe trop long.');
    $name = mb_substr(trim(str_replace(["\r", "\n"], ' ', (string)($in['name'] ?? ''))), 0, 120);
    $sig = trim(str_replace("\r", '', (string)($in['signature_html'] ?? '')));
    if (strlen($sig) > 60_000) api_error(422, 'Signature trop longue.');
    if ($sig !== '' && preg_match('/<\s*(script|iframe|object|embed|form)\b|\son\w+\s*=|javascript:/i', $sig)) api_error(422, 'La signature ne peut contenir ni script ni formulaire.');
    if ($pass !== '') {
        // Vérification avant d'enregistrer : un mauvais mot de passe ne remplace pas un bon.
        $im = new ImapClient(...mail_hosts()['imap']);
        $im->login($email, $pass);
        $im->logout();
        $m['password'] = vault_seal($pass);
    }
    $m['email'] = $email;
    $m['name'] = $name;
    $m['signature_html'] = $sig;
    $m['signature_on'] = !isset($in['signature_on']) || !empty($in['signature_on']) && $in['signature_on'] !== 'off';
    unset($m['signature']); // ancienne signature texte
    setting_set('mail', $m);
    return mail_public();
}

function mail_disconnect(): array
{
    setting_set('mail', []);
    return mail_public();
}

/** Les requêtes de messagerie durent ; on libère la session pour ne pas bloquer le reste de l'application. */
function mail_release(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
}

/**
 * Connexion IMAP de la requête. Ouvrir une session Gmail (TLS + LOGIN) coûte 0,6 à 0,8 s : la connexion est donc gardée
 * ouverte dans le processus PHP (socket persistante) et reprise par la requête suivante. Pour rester loin de la limite
 * de Gmail (15 connexions simultanées par compte), seuls MAIL_POOL processus gardent une connexion ; les autres se connectent
 * à chaque fois, comme avant. Une connexion reprise est vérifiée (STATUS) avant usage ; morte, elle est rouverte.
 */
const MAIL_POOL = 4;
const MAIL_POOL_IDLE = 1500; // au-delà, Gmail a pu fermer la connexion : la place est libérée

function mail_imap(): ImapClient
{
    static $im = null;
    if ($im) return $im;
    $m = mail_settings();
    if (empty($m['email']) || empty($m['password'])) api_error(409, 'La messagerie n\'est pas connectée : Configuration › Messagerie.');
    $t = microtime(true);
    $key = mail_pool_slot($m);
    try {
        $im = new ImapClient(...[...mail_hosts()['imap'], $key]);
        if (!$im->ready()) $im->login($m['email'], vault_open($m['password']));
    } catch (RuntimeException $e) {
        if (!$key || $e->getCode() === 422) throw $e;
        // Connexion reprise inutilisable (fermée par Gmail entre deux requêtes) : une nouvelle, une seule fois.
        $im = new ImapClient(...[...mail_hosts()['imap'], $key]);
        if (!$im->ready()) $im->login($m['email'], vault_open($m['password']));
    }
    mail_timing('imap', $t, $im->reused ? 'reprise' : 'nouvelle');
    return $im;
}

/** Identifiant de socket persistante si ce processus a (ou obtient) une place dans le pool, sinon null. */
function mail_pool_slot(array $m): ?string
{
    if (PHP_SAPI === 'cli' || PHP_SAPI === 'cli-server' || !function_exists('getmypid')) return null;
    $dir = __DIR__ . '/../private';
    if (!is_dir($dir)) @mkdir($dir, 0700, true);
    if (!is_file("$dir/.htaccess")) @file_put_contents("$dir/.htaccess", "Require all denied\n");
    $fh = @fopen("$dir/mailpool.json", 'c+');
    if (!$fh) return null;
    $pid = (string)getmypid();
    $ok = false;
    if (flock($fh, LOCK_EX)) {
        $pool = json_decode((string)stream_get_contents($fh), true) ?: [];
        $now = time();
        $pool = array_filter($pool, fn($at) => $now - (int)$at < MAIL_POOL_IDLE);
        if (isset($pool[$pid]) || count($pool) < MAIL_POOL) { $pool[$pid] = $now; $ok = true; }
        ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($pool));
        flock($fh, LOCK_UN);
    }
    fclose($fh);
    return $ok ? 'cete-imap-' . substr(hash('sha256', ($m['email'] ?? '') . '|' . ($m['password'] ?? '')), 0, 16) : null;
}

/** Durées des étapes, renvoyées dans l'en-tête Server-Timing (visibles dans l'onglet Réseau du navigateur). */
function mail_timing(string $name, float $since, string $desc = ''): void
{
    static $all = [];
    $all[] = $name . ($desc !== '' ? ';desc="' . $desc . '"' : '') . ';dur=' . round((microtime(true) - $since) * 1000);
    if (!headers_sent()) header('Server-Timing: ' . implode(', ', $all));
}

/** Test de connexion : IMAP (lecture) puis SMTP (envoi), sans rien envoyer. */
function mail_test(): array
{
    $out = ['imap' => '', 'smtp' => ''];
    try { $im = mail_imap(); $st = $im->status('INBOX'); $out['imap'] = 'ok'; $out['inbox'] = $st; } catch (Throwable $e) { $out['imap'] = $e->getMessage(); }
    try { $m = mail_settings(); $s = new SmtpClient(); $s->auth($m['email'], vault_open($m['password'] ?? '')); $s->quit(); $out['smtp'] = 'ok'; $out['smtp_via'] = $s->via; } catch (Throwable $e) { $out['smtp'] = $e->getMessage(); }
    return $out;
}

// ---------- Client IMAP ----------

final class ImapLit
{
    public function __construct(public string $v) {}
}

final class ImapClient
{
    /** @var resource */
    private $s;
    private int $n = 0;
    public array $caps = [];
    public bool $gmail = false;
    private ?string $selected = null;
    private bool $writable = false;
    public int $exists = 0;

    public bool $reused = false;
    private bool $authed = false;
    private string $tp;
    private bool $busy = false; // commande en cours : une connexion reprise dans cet état serait désynchronisée

    public function __construct(string $host, int $port, bool $tls, ?string $persist = null)
    {
        $this->tp = chr(65 + random_int(0, 25)) . bin2hex(random_bytes(2)); // étiquettes propres à la requête (connexion reprise)
        $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'peer_name' => $host, 'SNI_enabled' => true]]);
        $flags = STREAM_CLIENT_CONNECT | ($persist ? STREAM_CLIENT_PERSISTENT : 0);
        // Le suffixe /<clé> distingue la connexion persistante du compte (le port est lu jusqu'au « / »).
        $s = @stream_socket_client(($tls ? 'ssl://' : 'tcp://') . "$host:$port" . ($persist ? "/$persist" : ''), $errno, $errstr, 15, $flags, $ctx);
        if (!$s) api_error(502, "Serveur de messagerie injoignable ($host:$port" . ($errstr ? ", $errstr" : '') . '). L\'hébergement bloque peut-être cette connexion.');
        stream_set_timeout($s, 45);
        $this->s = $s;
        if ($persist) register_shutdown_function(fn() => $this->busy ? $this->drop() : null);
        if ($persist && ftell($s) > 0) {
            // Connexion déjà authentifiée, reprise d'une requête précédente : réponses en attente écartées, puis vérification.
            // STATUS n'est accepté qu'une fois connecté : il vérifie à la fois que la socket vit et que la session est ouverte.
            $this->reused = true;
            [$cap, $st] = $this->cmdMany(['CAPABILITY', 'STATUS "INBOX" (UIDNEXT)']) + [[], []];
            if (!$st) { $this->drop(); api_error(504, 'Connexion à Gmail interrompue.'); }
            foreach ($cap as $l) if (str_starts_with(strtoupper($l), 'CAPABILITY ')) $this->caps = array_map('strtoupper', preg_split('/\s+/', trim(substr($l, 11))));
            $this->gmail = in_array('X-GM-EXT-1', $this->caps, true);
            $this->authed = true;
            return;
        }
        if (!str_starts_with($this->line(), '* OK')) { $this->drop(); api_error(502, 'Réponse inattendue du serveur de messagerie.'); }
    }

    /** Session déjà ouverte (connexion reprise) : pas de LOGIN à refaire. */
    public function ready(): bool
    {
        return $this->authed;
    }

    /** Ferme pour de bon (une socket persistante fermée est remplacée à la prochaine ouverture). */
    public function drop(): void
    {
        @stream_socket_shutdown($this->s, STREAM_SHUT_RDWR);
        @fclose($this->s);
    }

    private function line(): string
    {
        $l = fgets($this->s);
        if ($l === false) {
            $meta = stream_get_meta_data($this->s);
            api_error(504, !empty($meta['timed_out']) ? 'Gmail met trop de temps à répondre. Réessaie.' : 'Connexion à Gmail interrompue.');
        }
        return $l;
    }

    /** Une réponse complète, littéraux {n} compris. */
    private function response(): string
    {
        $out = '';
        while (true) {
            $l = $this->line();
            $out .= $l;
            if (!preg_match('/\{(\d+)\}\r\n$/', $l, $m)) return $out;
            $want = (int)$m[1];
            $buf = '';
            while (strlen($buf) < $want) {
                $chunk = fread($this->s, min(65536, $want - strlen($buf)));
                if ($chunk === false || $chunk === '') { if (feof($this->s) || stream_get_meta_data($this->s)['timed_out']) api_error(504, 'Connexion à Gmail interrompue.'); continue; }
                $buf .= $chunk;
            }
            $out .= $buf;
        }
    }

    private function write(string $d): void
    {
        for ($w = 0; $w < strlen($d);) {
            $k = fwrite($this->s, substr($d, $w));
            if ($k === false || $k === 0) api_error(502, 'Connexion à Gmail interrompue.');
            $w += $k;
        }
    }

    /**
     * Envoie une commande (morceaux bout à bout, ImapLit pour un littéral) et renvoie les réponses non étiquetées.
     * @return string[]
     */
    public function cmd(string|array $parts, bool $soft = false): array
    {
        $tag = $this->tp . (++$this->n);
        $buf = "$tag ";
        $this->busy = true;
        $untagged = [];
        foreach ((array)$parts as $p) {
            if ($p instanceof ImapLit) {
                $this->write($buf . '{' . strlen($p->v) . "}\r\n");
                while (true) {
                    $r = $this->response();
                    if ($r[0] === '+') break;
                    if (str_starts_with($r, "$tag ")) api_error(502, 'Gmail a refusé la recherche.');
                    $untagged[] = $r;
                }
                $buf = $p->v;
            } else {
                $buf .= $p;
            }
        }
        $this->write($buf . "\r\n");
        while (true) {
            $r = $this->response();
            if (str_starts_with($r, "$tag ")) {
                $st = strtoupper(substr($r, strlen($tag) + 1, 2));
                if ($st !== 'OK') {
                    $this->busy = false;
                    if ($soft) return [];
                    $msg = trim(preg_replace('/^\S+ (NO|BAD) (\[[^\]]*\] )?/i', '', $r));
                    api_error(502, 'Gmail : ' . ($msg !== '' ? $msg : 'commande refusée.'));
                }
                $this->busy = false;
                return $untagged;
            }
            if ($r[0] === '*') $untagged[] = substr($r, 2);
        }
    }

    public function login(string $user, string $pass): void
    {
        $tag = $this->tp . (++$this->n);
        $this->busy = true;
        $this->write("$tag LOGIN " . imap_q($user) . ' ' . imap_q($pass) . "\r\n");
        while (true) {
            $r = $this->response();
            if (!str_starts_with($r, "$tag ")) continue;
            $this->busy = false;
            if (strtoupper(substr($r, strlen($tag) + 1, 2)) !== 'OK') {
                $this->drop();
                api_error(422, 'Gmail a refusé la connexion : vérifie l\'adresse et le mot de passe d\'application (validation en deux étapes activée sur le compte).');
            }
            // Gmail donne ses capacités dans la réponse au LOGIN : pas de commande CAPABILITY à attendre.
            if (preg_match('/\[CAPABILITY ([^\]]+)\]/i', $r, $m)) $this->caps = array_map('strtoupper', preg_split('/\s+/', trim($m[1])));
            break;
        }
        if (!$this->caps) {
            foreach ($this->cmd('CAPABILITY') as $l) {
                if (str_starts_with(strtoupper($l), 'CAPABILITY ')) $this->caps = array_map('strtoupper', preg_split('/\s+/', trim(substr($l, 11))));
            }
        }
        $this->gmail = in_array('X-GM-EXT-1', $this->caps, true);
        $this->authed = true;
    }

    public function logout(): void
    {
        try { $this->cmd('LOGOUT', true); } catch (Throwable $e) { /* déjà fermée */ }
    }

    public function open(string $box, bool $write = false): int
    {
        if ($this->selected === $box && (!$write || $this->writable)) return $this->exists;
        $this->exists = 0;
        foreach ($this->cmd(($write ? 'SELECT ' : 'EXAMINE ') . imap_q($box)) as $l) {
            if (preg_match('/^(\d+) EXISTS/i', $l, $m)) $this->exists = (int)$m[1];
        }
        $this->selected = $box;
        $this->writable = $write;
        return $this->exists;
    }

    /**
     * Plusieurs commandes envoyées d'un coup, réponses lues ensuite (un seul aller-retour réseau au lieu d'un par commande).
     * Commandes sans littéral uniquement. Une commande refusée renvoie une liste vide.
     * @return array<int, string[]>
     */
    public function cmdMany(array $cmds): array
    {
        if (!$cmds) return [];
        $tags = [];
        $buf = '';
        foreach (array_values($cmds) as $i => $c) { $tags[$i] = $this->tp . (++$this->n); $buf .= $tags[$i] . ' ' . $c . "\r\n"; }
        $this->busy = true;
        $this->write($buf);
        $out = array_fill(0, count($tags), []);
        $i = 0;
        while ($i < count($tags)) {
            $r = $this->response();
            if (str_starts_with($r, $tags[$i] . ' ')) {
                if (strtoupper(substr($r, strlen($tags[$i]) + 1, 2)) !== 'OK') $out[$i] = [];
                $i++;
                continue;
            }
            if ($r[0] === '*') $out[$i][] = substr($r, 2);
        }
        $this->busy = false;
        return $out;
    }

    /** @return array<int, array> réponses FETCH par UID (clés en majuscules) */
    public static function fetchRows(array $untagged): array
    {
        $out = [];
        foreach ($untagged as $l) {
            if (!preg_match('/^\d+ FETCH /i', $l)) continue;
            $t = imap_parse($l);
            $list = $t[2] ?? [];
            $row = [];
            for ($i = 0; $i + 1 < count($list); $i += 2) $row[strtoupper((string)$list[$i])] = $list[$i + 1];
            if (isset($row['UID'])) $out[(int)$row['UID']] = ($out[(int)$row['UID']] ?? []) + $row;
        }
        return $out;
    }

    public function fetch(string $set, string $items, bool $byUid = true): array
    {
        if ($set === '') return [];
        return self::fetchRows($this->cmd(($byUid ? 'UID FETCH ' : 'FETCH ') . $set . ' (' . $items . ($byUid || str_contains($items, 'UID') ? '' : ' UID') . ')'));
    }

    /** @return int[] */
    public function search(string|array $criteria): array
    {
        $ids = [];
        foreach ($this->cmd(is_array($criteria) ? ['UID SEARCH ', ...$criteria] : 'UID SEARCH ' . $criteria) as $l) {
            if (preg_match('/^SEARCH\b(.*)$/is', trim($l), $m)) foreach (preg_split('/\s+/', trim($m[1]), -1, PREG_SPLIT_NO_EMPTY) as $x) $ids[] = (int)$x;
        }
        sort($ids);
        return $ids;
    }

    public function status(string $box): array
    {
        return $this->statusMany([$box])[$box];
    }

    /** Compteurs de plusieurs dossiers en une rafale : total, non lus, prochain UID (arrivée de nouveaux mails). */
    public function statusMany(array $boxes): array
    {
        $boxes = array_values($boxes);
        $res = $this->cmdMany(array_map(fn($b) => 'STATUS ' . imap_q($b) . ' (MESSAGES UNSEEN UIDNEXT)', $boxes));
        $out = [];
        foreach ($boxes as $i => $b) {
            $r = [];
            foreach ($res[$i] ?? [] as $l) {
                $t = imap_parse($l);
                $v = $t[2] ?? [];
                for ($k = 0; $k + 1 < count($v); $k += 2) $r[strtolower((string)$v[$k])] = (int)$v[$k + 1];
            }
            $out[$b] = ['total' => $r['messages'] ?? 0, 'unseen' => $r['unseen'] ?? 0, 'uidnext' => $r['uidnext'] ?? 0];
        }
        return $out;
    }

    public function has(string $cap): bool
    {
        return in_array($cap, $this->caps, true);
    }
}

function imap_q(string $s): string
{
    if (preg_match('/[\r\n\0]/', $s)) api_error(422, 'Valeur invalide.');
    return '"' . addcslashes($s, "\"\\") . '"';
}

/** Découpe une réponse IMAP en atomes, chaînes, littéraux et listes imbriquées (NIL = null). */
function imap_parse(string $s): array
{
    $i = 0;
    return imap_parse_list($s, $i, strlen($s), false);
}

function imap_parse_list(string $s, int &$i, int $n, bool $nested): array
{
    $out = [];
    while ($i < $n) {
        $c = $s[$i];
        if ($c === ' ' || $c === "\r" || $c === "\n") { $i++; continue; }
        if ($c === ')') { $i++; if ($nested) return $out; continue; }
        if ($c === '(') { $i++; $out[] = imap_parse_list($s, $i, $n, true); continue; }
        if ($c === '"') {
            $i++;
            $v = '';
            while ($i < $n && $s[$i] !== '"') {
                if ($s[$i] === '\\' && $i + 1 < $n) $i++;
                $v .= $s[$i++];
            }
            $i++;
            $out[] = $v;
            continue;
        }
        if ($c === '{' && preg_match('/\G\{(\d+)\}\r\n/', $s, $m, 0, $i)) {
            $i += strlen($m[0]);
            $out[] = substr($s, $i, (int)$m[1]);
            $i += (int)$m[1];
            continue;
        }
        $start = $i;
        $depth = 0;
        while ($i < $n) {
            $ch = $s[$i];
            if ($ch === '[') $depth++;
            elseif ($ch === ']') $depth--;
            elseif ($depth <= 0 && ($ch === ' ' || $ch === '(' || $ch === ')' || $ch === "\r" || $ch === "\n")) break;
            $i++;
        }
        $a = substr($s, $start, $i - $start);
        $out[] = strtoupper($a) === 'NIL' ? null : $a;
    }
    return $out;
}

// ---------- Décodage ----------

function mail_utf8(string $s, ?string $charset = null): string
{
    $cs = strtolower(trim((string)$charset, " \"'"));
    if ($cs !== '' && !in_array($cs, ['utf-8', 'utf8', 'us-ascii', 'ascii'], true)) {
        if (in_array($cs, ['iso-8859-1', 'latin1', 'latin-1'], true)) $cs = 'windows-1252'; // sur-ensemble courant
        $conv = @iconv($cs, 'UTF-8//IGNORE', $s);
        if ($conv === false) { try { $conv = mb_convert_encoding($s, 'UTF-8', $cs); } catch (Throwable $e) { $conv = false; } }
        if ($conv !== false) $s = $conv;
    }
    if (!mb_check_encoding($s, 'UTF-8')) $s = mb_convert_encoding($s, 'UTF-8', 'Windows-1252');
    return $s;
}

/** En-tête encodé (=?utf-8?Q?…?=) vers UTF-8 lisible. */
function mail_hdr(?string $s): string
{
    if ($s === null || $s === '') return '';
    if (str_contains($s, '=?')) {
        $s = preg_replace('/\?=\s+=\?/', '?==?', $s); // mots encodés contigus
        $d = @iconv_mime_decode($s, ICONV_MIME_DECODE_CONTINUE_ON_ERROR, 'UTF-8');
        if ($d === false || $d === '') $d = mb_decode_mimeheader($s);
        $s = $d;
    }
    return trim(preg_replace('/[\r\n\t]+/', ' ', mail_utf8($s)));
}

function mail_decode(string $data, string $enc, ?string $charset): string
{
    $enc = strtolower($enc);
    if ($enc === 'base64') $data = (string)base64_decode(preg_replace('/[^A-Za-z0-9+\/=]/', '', $data));
    elseif ($enc === 'quoted-printable') $data = quoted_printable_decode($data);
    return $charset === null ? $data : mail_utf8($data, $charset);
}

/** Décodage d'un début de partie (aperçu) : base64 tronqué proprement. */
function mail_decode_partial(string $data, string $enc, ?string $charset): string
{
    if (strtolower($enc) === 'base64') {
        $b = preg_replace('/[^A-Za-z0-9+\/=]/', '', $data);
        $data = base64_encode((string)base64_decode(substr($b, 0, strlen($b) - strlen($b) % 4)));
    }
    return mb_scrub(mail_decode($data, $enc, $charset), 'UTF-8');
}

function mail_html_to_text(string $html): string
{
    $html = preg_replace('#<(head|style|script|title)\b[^>]*>.*?</\1>#is', '', $html);
    $html = preg_replace('#<(br|/p|/div|/tr|/li|/h[1-6]|/blockquote|/table)\b[^>]*>#i', "$0\n", $html);
    $html = preg_replace('#</t[dh]>#i', '$0 ', $html);
    $t = html_entity_decode(strip_tags($html), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $t = preg_replace("/[ \t\x{00A0}]+/u", ' ', $t);
    $t = preg_replace("/ *\n */", "\n", $t);
    return trim(preg_replace("/\n{3,}/", "\n\n", $t));
}

function mail_addr_list($list): array
{
    $out = [];
    foreach (is_array($list) ? $list : [] as $a) {
        if (!is_array($a) || empty($a[2])) continue; // groupe RFC 822 : on ignore les marqueurs
        $email = strtolower(trim(($a[2] ?? '') . (isset($a[3]) && $a[3] !== null ? '@' . $a[3] : '')));
        $out[] = ['name' => mail_hdr($a[0] ?? ''), 'email' => $email];
    }
    return $out;
}

function mail_kv($list): array
{
    $r = [];
    if (!is_array($list)) return $r;
    for ($i = 0; $i + 1 < count($list); $i += 2) $r[strtolower((string)$list[$i])] = (string)$list[$i + 1];
    return $r;
}

/** Nom de fichier : RFC 2231 (filename*=utf-8''…) ou mot encodé. */
function mail_filename(array $kv): string
{
    foreach (['filename', 'name'] as $k) {
        if (isset($kv["$k*"])) {
            $v = $kv["$k*"];
            if (preg_match("/^([^']*)'[^']*'(.*)$/s", $v, $m)) return mail_utf8(rawurldecode($m[2]), $m[1] ?: 'utf-8');
            return mail_utf8(rawurldecode($v));
        }
        if (isset($kv["$k*0*"]) || isset($kv["$k*0"])) { // nom découpé en morceaux
            $v = '';
            $cs = 'utf-8';
            for ($i = 0; isset($kv["$k*$i*"]) || isset($kv["$k*$i"]); $i++) {
                $piece = $kv["$k*$i*"] ?? null;
                if ($piece !== null) {
                    if ($i === 0 && preg_match("/^([^']*)'[^']*'(.*)$/s", $piece, $m)) { $cs = $m[1] ?: 'utf-8'; $piece = $m[2]; }
                    $v .= rawurldecode($piece);
                } else $v .= $kv["$k*$i"];
            }
            return mail_utf8($v, $cs);
        }
        if (isset($kv[$k]) && $kv[$k] !== '') return mail_hdr($kv[$k]);
    }
    return '';
}

/**
 * Parties terminales d'un BODYSTRUCTURE, numérotées comme IMAP (1, 1.2, 2…).
 * @return array<int, array{part:string,type:string,charset:?string,enc:string,size:int,cid:string,disp:string,name:string}>
 */
function mail_parts($bs, string $prefix = ''): array
{
    if (!is_array($bs) || !$bs) return [];
    if (is_array($bs[0])) {
        $parts = [];
        $k = 0;
        foreach ($bs as $x) {
            if (!is_array($x)) break;
            $k++;
            $parts = array_merge($parts, mail_parts($x, $prefix === '' ? (string)$k : "$prefix.$k"));
        }
        return $parts;
    }
    $type = strtolower(($bs[0] ?? 'text') . '/' . ($bs[1] ?? 'plain'));
    $params = mail_kv($bs[2] ?? null);
    $ext = str_starts_with($type, 'text/') ? 8 : ($type === 'message/rfc822' ? 10 : 7);
    $disp = $bs[$ext + 1] ?? null;
    $dtype = is_array($disp) ? strtolower((string)($disp[0] ?? '')) : '';
    $dkv = is_array($disp) ? mail_kv($disp[1] ?? null) : [];
    return [[
        'part' => $prefix === '' ? '1' : $prefix, 'type' => $type, 'charset' => $params['charset'] ?? null,
        'enc' => strtolower((string)($bs[5] ?? '7bit')), 'size' => (int)($bs[6] ?? 0),
        'cid' => trim((string)($bs[3] ?? ''), '<> '), 'disp' => $dtype, 'name' => mail_filename($dkv + $params),
    ]];
}

/** Corps à afficher (HTML de préférence) et pièces jointes. */
function mail_layout(array $parts): array
{
    $isBody = fn($p) => $p['disp'] !== 'attachment' && $p['name'] === '';
    $html = $text = null;
    foreach ($parts as $p) {
        if (!$isBody($p)) continue;
        if ($p['type'] === 'text/html' && !$html) $html = $p;
        if ($p['type'] === 'text/plain' && !$text) $text = $p;
    }
    $att = [];
    foreach ($parts as $p) {
        if ($p === $html || $p === $text) continue;
        if (str_starts_with($p['type'], 'text/') && $isBody($p)) continue; // autre version du texte
        if ($p['cid'] !== '' && $p['disp'] !== 'attachment' && $html) continue; // image intégrée au corps HTML
        $att[] = ['part' => $p['part'], 'name' => $p['name'] !== '' ? $p['name'] : ($p['type'] === 'message/rfc822' ? 'message.eml' : 'piece-jointe'),
            'type' => $p['type'], 'size' => mail_real_size($p)];
    }
    return ['html' => $html, 'text' => $text, 'attachments' => $att];
}

function mail_real_size(array $p): int
{
    return $p['enc'] === 'base64' ? (int)floor($p['size'] * 0.74) : $p['size'];
}

// ---------- Dossiers ----------

/**
 * Dossiers (libellés Gmail) avec rôle, nom affiché et non-lus. La liste des dossiers change rarement :
 * elle est gardée 10 minutes (actualisation forcée par le bouton ↻) ; les compteurs, eux, sont toujours relus, en une seule rafale.
 */
function mail_folders(bool $counts = true, bool $fresh = false): array
{
    static $mem = null;
    $im = mail_imap();
    $email = mail_settings()['email'] ?? '';
    $cache = $mem ?? setting_get('mail_boxes');
    if (!$fresh && is_array($cache) && ($cache['email'] ?? '') === $email && time() - (int)($cache['at'] ?? 0) < 600 && !empty($cache['list'])) {
        $out = $cache['list'];
    } else {
        $out = mail_folders_list($im);
        $cache = ['email' => $email, 'at' => time(), 'list' => $out];
        setting_set('mail_boxes', $cache);
    }
    $mem = $cache;
    if ($counts) {
        // Comptages coûteux et peu utiles (Tous les messages, Corbeille, Important, Envoyés) : non demandés.
        $ids = array_column(array_filter($out, fn($f) => !in_array($f['role'], ['all', 'trash', 'important', 'sent'], true)), 'id');
        $st = $im->statusMany($ids);
        foreach ($out as &$f) if (isset($st[$f['id']])) $f += $st[$f['id']];
        unset($f);
    }
    return $out;
}

function mail_folders_list(ImapClient $im): array
{
    $out = [];
    foreach ($im->cmd('LIST "" "*"') as $l) {
        $t = imap_parse($l);
        if (strtoupper((string)($t[0] ?? '')) !== 'LIST') continue;
        $flags = array_map('strval', (array)($t[1] ?? []));
        if (array_intersect(array_map('strtolower', $flags), ['\\noselect', '\\nonexistent'])) continue;
        $id = (string)($t[3] ?? '');
        $delim = (string)($t[2] ?? '/');
        $role = strtoupper($id) === 'INBOX' ? 'inbox' : '';
        foreach ($flags as $f) if (isset(MAIL_SPECIAL[$f])) $role = MAIL_SPECIAL[$f];
        $name = mb_convert_encoding($id, 'UTF-8', 'UTF7-IMAP');
        $label = $role ? MAIL_ROLES[$role] : preg_replace('#^\[Gmail\]' . preg_quote($delim, '#') . '#', '', $name);
        $out[] = ['id' => $id, 'name' => $label, 'path' => $name, 'role' => $role, 'delim' => $delim, 'depth' => $role ? 0 : substr_count($label, $delim)];
    }
    $order = array_flip(array_keys(MAIL_ROLES));
    usort($out, fn($a, $b) => [$a['role'] === '' ? 1 : 0, $order[$a['role']] ?? 99, mb_strtolower($a['name'])] <=> [$b['role'] === '' ? 1 : 0, $order[$b['role']] ?? 99, mb_strtolower($b['name'])]);
    return $out;
}

function mail_role_box(string $role): ?string
{
    static $map = null;
    if ($map === null) { $map = []; foreach (mail_folders(false) as $f) if ($f['role']) $map[$f['role']] = $f['id']; }
    return $map[$role] ?? null;
}

function mail_box(string $box): string
{
    if ($box === '' || strlen($box) > 500 || preg_match('/[\r\n\0]/', $box)) api_error(422, 'Dossier invalide.');
    return $box;
}

// ---------- Listes et conversations ----------

const MAIL_SUMMARY = 'UID FLAGS INTERNALDATE RFC822.SIZE ENVELOPE BODYSTRUCTURE';

/** Lignes de liste (expéditeur, objet, date, drapeaux, aperçu). */
function mail_rows(ImapClient $im, array $uids, bool $snippets = true, ?string $seq = null): array
{
    // Tout en une seule commande : en-têtes, structure et début du texte (pour l'aperçu), sans deuxième aller-retour.
    $items = MAIL_SUMMARY . ($im->gmail ? ' X-GM-THRID X-GM-LABELS' : '') . ($snippets ? ' BODY.PEEK[TEXT]<0.2500>' : '');
    if ($seq !== null) { // page d'un dossier : par numéros de séquence, sans recherche préalable des UID
        $raw = $im->fetch($seq, $items, false);
        $uids = array_keys($raw);
    } else {
        if (!$uids) return [];
        $raw = $im->fetch(implode(',', $uids), $items);
    }
    $rows = [];
    foreach ($raw as $uid => $r) {
        if (!isset($r['ENVELOPE']) || !in_array($uid, $uids, true)) continue; // réponse spontanée du serveur (drapeaux seuls)
        $env = $r['ENVELOPE'];
        $parts = mail_parts($r['BODYSTRUCTURE'] ?? []);
        $lay = mail_layout($parts);
        $flags = array_map('strtolower', array_map('strval', (array)($r['FLAGS'] ?? [])));
        $date = mail_date((string)($env[0] ?? ''), (string)($r['INTERNALDATE'] ?? ''));
        $text = '';
        foreach ($r as $k => $v) if (str_starts_with($k, 'BODY[TEXT]')) $text = (string)$v;
        $rows[$uid] = [
            'uid' => $uid, 'thread' => (string)($r['X-GM-THRID'] ?? ''), 'date' => $date,
            'subject' => mail_hdr($env[1] ?? ''), 'from' => mail_addr_list($env[2] ?? null)[0] ?? ['name' => '', 'email' => ''],
            'to' => mail_addr_list($env[5] ?? null), 'cc' => mail_addr_list($env[6] ?? null),
            'seen' => in_array('\\seen', $flags, true), 'flagged' => in_array('\\flagged', $flags, true), 'answered' => in_array('\\answered', $flags, true),
            'attach' => count($lay['attachments']) > 0, 'size' => (int)($r['RFC822.SIZE'] ?? 0),
            'labels' => array_values(array_map(fn($x) => (string)$x, (array)($r['X-GM-LABELS'] ?? []))),
            'snippet' => $snippets ? ($text !== '' ? mail_snippet($text, $parts) : '') : null, // null : lu ensuite (mail_snippets)
        ];
    }
    uasort($rows, fn($a, $b) => strcmp($b['date'], $a['date']) ?: $b['uid'] <=> $a['uid']);
    return array_values($rows);
}

/**
 * Aperçu à partir du début du corps brut (BODY[TEXT]) : pour un message en plusieurs parties, on saute les séparateurs
 * et en-têtes MIME jusqu'à la première partie, décodée selon la structure annoncée par le serveur.
 */
function mail_snippet(string $raw, array $parts): string
{
    $leaf = $parts[0] ?? null;
    if (!$leaf || !str_starts_with($leaf['type'], 'text/')) return '';
    if (count($parts) > 1 || str_contains($leaf['part'], '.')) {
        $raw = str_replace("\r\n", "\n", $raw);
        for ($guard = 0; $guard < 5; $guard++) {
            if (!preg_match('/^--\S+[ \t]*\n/m', $raw, $m, PREG_OFFSET_CAPTURE)) return '';
            $rest = substr($raw, $m[0][1] + strlen($m[0][0]));
            $end = strpos($rest, "\n\n");
            if ($end === false) return '';
            $headers = substr($rest, 0, $end);
            $raw = substr($rest, $end + 2);
            if (!preg_match('/content-type:\s*multipart\//i', $headers)) break; // partie terminale atteinte
        }
        $cut = preg_match('/^--\S+/m', $raw, $mm, PREG_OFFSET_CAPTURE) ? $mm[0][1] : strlen($raw);
        $raw = substr($raw, 0, $cut);
    }
    $txt = mail_decode_partial($raw, $leaf['enc'], $leaf['charset']);
    if ($leaf['type'] === 'text/html') $txt = mail_html_to_text($txt);
    $txt = preg_replace('/^>.*$/m', '', $txt); // citations
    return mb_substr(trim(preg_replace('/\s+/u', ' ', $txt)), 0, 180);
}

function mail_date(string $hdr, string $internal): string
{
    foreach ([$hdr, $internal] as $s) {
        $s = trim(preg_replace('/\s*\([^)]*\)\s*$/', '', $s));
        if ($s === '') continue;
        try { return (new DateTimeImmutable($s))->setTimezone(new DateTimeZone('Europe/Paris'))->format('Y-m-d\TH:i:sP'); } catch (Throwable $e) { /* format suivant */ }
    }
    return '';
}

const MAIL_CATS = ['primary' => 'category:primary', 'promotions' => 'category:promotions', 'social' => 'category:social', 'updates' => 'category:updates', 'forums' => 'category:forums'];

/** Page d'un dossier, la plus récente d'abord ; recherche Gmail (X-GM-RAW) ou texte libre ailleurs. */
function mail_list(array $in): array
{
    mail_release();
    $im = mail_imap();
    $box = mail_box((string)($in['folder'] ?? 'INBOX'));
    $page = max(0, (int)($in['page'] ?? 0));
    $q = trim(mb_substr((string)($in['q'] ?? ''), 0, 500));
    $cat = (string)($in['cat'] ?? '');
    if ($cat !== '' && $im->gmail && isset(MAIL_CATS[$cat]) && strtoupper($box) === 'INBOX') $q = trim(MAIL_CATS[$cat] . ' ' . $q);
    $exists = $im->open($box);
    if ($q === '') {
        $end = $exists - $page * MAIL_PAGE;
        if ($end < 1) return ['messages' => [], 'total' => $exists, 'page' => $page, 'more' => false];
        $start = max(1, $end - MAIL_PAGE + 1);
        $seq = "$start:$end";
        $uids = [];
        $total = $exists;
        $more = $start > 1;
    } else {
        $crit = $im->gmail ? ['CHARSET UTF-8 X-GM-RAW ', new ImapLit($q)] : ['CHARSET UTF-8 TEXT ', new ImapLit($q)];
        $all = $im->search($crit);
        $total = count($all);
        $end = $total - $page * MAIL_PAGE; // les UID montent avec l'arrivée : la fin du tableau est la plus récente
        $start = max(0, $end - MAIL_PAGE);
        $uids = $end > 0 ? array_slice($all, $start, $end - $start) : [];
        $more = $start > 0;
        $seq = null;
    }
    $t = microtime(true);
    $rows = mail_rows($im, $uids, ($in['snippets'] ?? true) !== false, $seq);
    mail_timing('liste', $t);
    return ['messages' => $rows, 'total' => $total, 'page' => $page, 'more' => $more, 'gmail' => $im->gmail];
}

/**
 * Aperçus (début du texte) de quelques messages, demandés après l'affichage de la liste : lire le contenu des messages
 * est l'étape la plus lente chez Gmail, la liste s'affiche donc sans attendre, et seuls les aperçus encore inconnus sont lus.
 */
function mail_snippets(array $in): array
{
    mail_release();
    $im = mail_imap();
    $box = mail_box((string)($in['folder'] ?? ''));
    $uids = array_slice(array_values(array_unique(array_filter(array_map('intval', (array)($in['uids'] ?? []))))), 0, 60);
    if (!$uids) return ['snippets' => (object)[]];
    $im->open($box);
    $t = microtime(true);
    $out = [];
    foreach ($im->fetch(implode(',', $uids), 'UID BODYSTRUCTURE BODY.PEEK[TEXT]<0.2500>') as $uid => $r) {
        if (!in_array($uid, $uids, true)) continue;
        $text = '';
        foreach ($r as $k => $v) if (str_starts_with($k, 'BODY[TEXT]')) $text = (string)$v;
        $out[(string)$uid] = $text !== '' ? mail_snippet($text, mail_parts($r['BODYSTRUCTURE'] ?? [])) : '';
    }
    mail_timing('apercus', $t);
    return ['snippets' => (object)$out];
}

/** Nombre de non-lus de la boîte de réception (pastille de la barre latérale). */
function mail_unread(array $in = []): array
{
    mail_release();
    return mail_inbox_news(mail_imap(), (int)($in['since'] ?? 0));
}

/**
 * Non-lus de la boîte de réception et nouveaux mails arrivés depuis le dernier passage (UIDNEXT) :
 * le navigateur garde le dernier UIDNEXT vu et ne reçoit que les mails plus récents (expéditeur, objet).
 */
function mail_inbox_news(ImapClient $im, int $since, ?array $st = null): array
{
    $st ??= $im->status('INBOX');
    $out = ['unread' => $st['unseen'], 'uidnext' => $st['uidnext'], 'news' => []];
    if ($since > 0 && $st['uidnext'] > $since) {
        $im->open('INBOX');
        $raw = $im->fetch($since . ':*', 'UID FLAGS ENVELOPE');
        krsort($raw);
        foreach ($raw as $uid => $r) {
            if ($uid < $since || !isset($r['ENVELOPE'])) continue;
            if (in_array('\\seen', array_map('strtolower', array_map('strval', (array)($r['FLAGS'] ?? []))), true)) continue;
            $out['news'][] = ['uid' => $uid, 'from' => mail_addr_list($r['ENVELOPE'][2] ?? null)[0] ?? ['name' => '', 'email' => ''], 'subject' => mail_hdr($r['ENVELOPE'][1] ?? '')];
            if (count($out['news']) >= 5) break;
        }
    }
    return $out;
}

/** Premier affichage de la page : dossiers, première page du dossier et non-lus, sur une seule connexion. */
function mail_boot(array $in): array
{
    mail_release();
    $im = mail_imap();
    $folders = mail_folders(true, !empty($in['fresh']));
    $inbox = null;
    foreach ($folders as $f) if ($f['role'] === 'inbox') $inbox = $f;
    $news = mail_inbox_news($im, (int)($in['since'] ?? 0), $inbox && isset($inbox['uidnext']) ? $inbox : null);
    return ['folders' => $folders, 'gmail' => $im->gmail, 'list' => mail_list($in), 'unread' => $news];
}

/**
 * Conversation complète d'un message : sur Gmail, tous les messages du fil (envoyés compris) via « Tous les messages ».
 * Les messages non lus sont marqués lus.
 */
function mail_thread(array $in): array
{
    mail_release();
    $im = mail_imap();
    $box = mail_box((string)($in['folder'] ?? ''));
    $uid = (int)($in['uid'] ?? 0);
    $role = (string)($in['role'] ?? '');
    $uids = [$uid];
    $t = microtime(true);
    $all = $im->gmail && !in_array($role, ['trash', 'junk'], true) ? mail_role_box('all') : null;
    if ($all) {
        // Identifiant du fil déjà connu par la liste : on va directement dans « Tous les messages » (deux allers-retours de moins).
        $thr = preg_match('/^\d+$/', (string)($in['thread'] ?? '')) ? (string)$in['thread'] : '';
        if ($thr === '') { $im->open($box); $thr = (string)($im->fetch((string)$uid, 'UID X-GM-THRID')[$uid]['X-GM-THRID'] ?? ''); }
        if ($thr !== '' && preg_match('/^\d+$/', $thr)) {
            $im->open($all, true);
            $found = $im->search('X-GM-THRID ' . $thr);
            if ($found) { $box = $all; $uids = array_slice($found, -40); }
        }
    }
    mail_timing('fil', $t);
    $t = microtime(true);
    $im->open($box, true);
    $raw = $im->fetch(implode(',', $uids), MAIL_SUMMARY . ' BODY.PEEK[HEADER.FIELDS (REFERENCES REPLY-TO LIST-UNSUBSCRIBE)]' . ($im->gmail ? ' X-GM-LABELS' : ''));
    $msgs = [];
    $unseen = [];
    $bodies = [];
    foreach ($raw as $u => $r) {
        if (!isset($r['ENVELOPE']) || !in_array($u, $uids, true)) continue;
        $env = $r['ENVELOPE'];
        $lay = mail_layout(mail_parts($r['BODYSTRUCTURE'] ?? []));
        $bodies[$u] = $lay['html'] ?? $lay['text'];
        $flags = array_map('strtolower', array_map('strval', (array)($r['FLAGS'] ?? [])));
        if (!in_array('\\seen', $flags, true)) $unseen[] = $u;
        $hdr = '';
        foreach ($r as $k => $v) if (str_starts_with($k, 'BODY[HEADER')) $hdr = (string)$v;
        $refs = preg_match('/^References:\s*((?:.*\r?\n[ \t].*)*.*)$/mi', $hdr, $m) ? trim(preg_replace('/\s+/', ' ', $m[1])) : '';
        $unsub = preg_match('/^List-Unsubscribe:\s*((?:.*\r?\n[ \t].*)*.*)$/mi', $hdr, $m) && preg_match('/<(https:[^>]+)>/i', $m[1], $mm) ? $mm[1] : '';
        $labels = array_values(array_map(fn($x) => (string)$x, (array)($r['X-GM-LABELS'] ?? [])));
        $msgs[] = [
            'uid' => $u, 'date' => mail_date((string)($env[0] ?? ''), (string)($r['INTERNALDATE'] ?? '')), 'subject' => mail_hdr($env[1] ?? ''),
            'from' => mail_addr_list($env[2] ?? null)[0] ?? ['name' => '', 'email' => ''], 'replyTo' => mail_addr_list($env[4] ?? null),
            'to' => mail_addr_list($env[5] ?? null), 'cc' => mail_addr_list($env[6] ?? null),
            'msgid' => trim((string)($env[9] ?? '')), 'references' => $refs, 'unsubscribe' => $unsub,
            'flagged' => in_array('\\flagged', $flags, true), 'labels' => $labels, 'sent' => in_array('\\Sent', $labels, true),
            'attachments' => $lay['attachments'], 'hasBody' => (bool)($lay['html'] ?? $lay['text']), 'size' => (int)($r['RFC822.SIZE'] ?? 0),
            'seen' => in_array('\\seen', $flags, true),
        ];
    }
    usort($msgs, fn($a, $b) => strcmp($a['date'], $b['date']) ?: $a['uid'] <=> $b['uid']);
    // « peek » : lecture anticipée (survol de la liste), sans marquer comme lu. Le marquage part avec les corps, dans la même rafale.
    $store = $unseen && empty($in['peek']) ? ['UID STORE ' . implode(',', $unseen) . ' +FLAGS.SILENT (\\Seen)'] : [];
    // Corps des messages affichés dépliés (le dernier et les non-lus) rendus tout de suite et gardés en cache : leurs cadres
    // s'affichent sans nouvelle connexion à Gmail. Les autres ne sont lus que s'ils sont dépliés (lire un corps est lent chez Gmail).
    $todo = [];
    $shown = array_unique([...array_slice(array_column($msgs, 'uid'), -1), ...array_reverse($unseen)]);
    foreach (array_slice($shown, 0, 3) as $u) {
        $p = $bodies[$u] ?? null;
        if ($p && $p['size'] < 400_000 && mail_cache_get($box, $u) === null) $todo[$u] = $p;
    }
    mail_timing('entetes', $t);
    $t = microtime(true);
    if ($todo || $store) {
        $res = $im->cmdMany([...array_map(fn($u, $p) => "UID FETCH $u (UID BODY.PEEK[{$p['part']}])", array_keys($todo), $todo), ...$store]);
        $k = 0;
        foreach ($todo as $u => $p) {
            $row = ImapClient::fetchRows($res[$k++] ?? [])[$u] ?? [];
            $data = null;
            foreach ($row as $key => $v) if (str_starts_with($key, 'BODY[')) $data = (string)$v;
            if ($data === null) continue;
            $body = mail_decode($data, $p['enc'], $p['charset'] ?? 'utf-8');
            mail_cache_put($box, $u, mail_render($p['type'] === 'text/html' ? 'html' : 'text', $body, $box, $u));
        }
    }
    mail_timing('corps', $t);
    return ['folder' => $box, 'messages' => $msgs, 'gmail' => $im->gmail, 'labels' => $im->gmail ? mail_labels_union($msgs) : []];
}

function mail_labels_union(array $msgs): array
{
    $l = [];
    foreach ($msgs as $m) foreach ($m['labels'] as $x) $l[$x] = true;
    return array_keys($l);
}

/** Corps d'un message : [type, contenu UTF-8, parties]. */
function mail_body(ImapClient $im, string $box, int $uid, bool $preferText = false): array
{
    $im->open($box);
    $r = $im->fetch((string)$uid, 'UID BODYSTRUCTURE')[$uid] ?? null;
    if (!$r) api_error(404, 'Message introuvable (déplacé ou supprimé).');
    $parts = mail_parts($r['BODYSTRUCTURE'] ?? []);
    $lay = mail_layout($parts);
    $p = $preferText ? ($lay['text'] ?? $lay['html']) : ($lay['html'] ?? $lay['text']);
    if (!$p) return ['text', '', $parts];
    if ($p['size'] > MAIL_PART_MAX) return ['text', 'Ce message est trop volumineux pour être affiché ici. Ouvre-le dans Gmail.', $parts];
    $data = mail_part_raw($im, $uid, $p['part']);
    return [$p['type'] === 'text/html' ? 'html' : 'text', mail_decode($data, $p['enc'], $p['charset'] ?? 'utf-8'), $parts];
}

function mail_part_raw(ImapClient $im, int $uid, string $part): string
{
    if (!preg_match('/^\d+(\.\d+)*$/', $part)) api_error(422, 'Partie invalide.');
    $r = $im->fetch((string)$uid, "UID BODY.PEEK[$part]")[$uid] ?? [];
    foreach ($r as $k => $v) if (str_starts_with($k, 'BODY[')) return (string)$v;
    api_error(404, 'Pièce jointe introuvable.');
}

/** Texte brut d'un message (citation dans une réponse ou un transfert). */
function mail_text(array $in): array
{
    mail_release();
    $im = mail_imap();
    [$type, $body] = mail_body($im, mail_box((string)($in['folder'] ?? '')), (int)($in['uid'] ?? 0), true);
    $t = $type === 'html' ? mail_html_to_text($body) : str_replace("\r", '', $body);
    return ['text' => mb_substr($t, 0, 60000)];
}

// ---------- Actions ----------

/** Lu / non lu, suivi, archiver, corbeille, spam, remettre en boîte de réception, libellés, suppression définitive. */
function mail_action(array $in): array
{
    mail_release();
    $im = mail_imap();
    $box = mail_box((string)($in['folder'] ?? ''));
    $uids = array_values(array_unique(array_filter(array_map('intval', (array)($in['uids'] ?? [])))));
    if (!$uids || count($uids) > 500) api_error(422, 'Aucun message sélectionné.');
    $set = implode(',', $uids);
    $op = (string)($in['op'] ?? '');
    $im->open($box, true);
    $move = function (string $target) use ($im, $set) {
        if ($im->has('MOVE')) { $im->cmd("UID MOVE $set " . imap_q($target)); return; }
        $im->cmd("UID COPY $set " . imap_q($target));
        $im->cmd("UID STORE $set +FLAGS.SILENT (\\Deleted)");
        $im->cmd($im->has('UIDPLUS') ? "UID EXPUNGE $set" : 'EXPUNGE');
    };
    $role = fn($r) => mail_role_box($r) ?? api_error(422, 'Dossier « ' . MAIL_ROLES[$r] . ' » introuvable dans ce compte.');
    switch ($op) {
        case 'read': $im->cmd("UID STORE $set +FLAGS.SILENT (\\Seen)"); break;
        case 'unread': $im->cmd("UID STORE $set -FLAGS.SILENT (\\Seen)"); break;
        case 'star': $im->cmd("UID STORE $set +FLAGS.SILENT (\\Flagged)"); break;
        case 'unstar': $im->cmd("UID STORE $set -FLAGS.SILENT (\\Flagged)"); break;
        case 'archive':
            if ($im->gmail) $im->cmd("UID STORE $set -X-GM-LABELS (\\Inbox)");
            else $move(mail_role_box('all') ?? api_error(422, 'Pas de dossier d\'archives sur ce compte.'));
            break;
        case 'inbox':
            if ($im->gmail && !in_array($box, array_filter([mail_role_box('trash'), mail_role_box('junk')]), true)) $im->cmd("UID STORE $set +X-GM-LABELS (\\Inbox)");
            else $move('INBOX');
            break;
        case 'trash': $move($role('trash')); break;
        case 'spam': $move($role('junk')); break;
        case 'delete':
            if ($box !== mail_role_box('trash') && $box !== mail_role_box('junk')) api_error(422, 'La suppression définitive se fait depuis la corbeille ou le spam.');
            $im->cmd("UID STORE $set +FLAGS.SILENT (\\Deleted)");
            $im->cmd($im->has('UIDPLUS') ? "UID EXPUNGE $set" : 'EXPUNGE');
            break;
        case 'move': // déplacer vers un dossier ou un libellé
            $target = mail_box((string)($in['label'] ?? ''));
            if ($target === $box) break;
            if ($im->gmail && $box === mail_role_box('all')) {
                // Depuis « Tous les messages », un déplacement Gmail supprimerait le message : on ajoute le libellé et on sort de la boîte de réception.
                $im->cmd("UID STORE $set +X-GM-LABELS (" . imap_q($target) . ')');
                if ($target !== 'INBOX') $im->cmd("UID STORE $set -X-GM-LABELS (\\Inbox)", true);
            } else $move($target);
            break;
        case 'label':
        case 'unlabel':
            $label = mail_box((string)($in['label'] ?? ''));
            if ($im->gmail) $im->cmd("UID STORE $set " . ($op === 'label' ? '+' : '-') . 'X-GM-LABELS (' . imap_q($label) . ')');
            elseif ($op === 'label') $im->cmd("UID COPY $set " . imap_q($label));
            else api_error(422, 'Action impossible sur ce compte.');
            break;
        default: api_error(422, 'Action inconnue.');
    }
    return ['ok' => true];
}

/**
 * Suggestions de rangement : libellés déjà portés par les mails échangés avec ces adresses (Gmail uniquement),
 * d'abord par adresse exacte, puis par domaine si l'adresse n'a pas d'historique (hors messageries grand public).
 */
const MAIL_PUBLIC_DOMAINS = '/^(gmail|googlemail|yahoo|hotmail|outlook|live|icloud|me|orange|free|sfr|laposte|wanadoo|proton|protonmail|aol|msn)\./i';
function mail_move_suggest(array $in): array
{
    mail_release();
    $im = mail_imap();
    if (!$im->gmail) return ['labels' => []];
    $all = mail_role_box('all');
    if (!$all) return ['labels' => []];
    $addrs = array_slice(array_values(array_unique(array_filter(array_map(fn($a) => strtolower(trim((string)$a)), (array)($in['addrs'] ?? [])),
        fn($a) => (bool)preg_match('/^[^\s@"(){}]+@[a-z0-9.-]+\.[a-z]{2,}$/i', $a)))), 0, 4);
    if (!$addrs) return ['labels' => []];
    $mine = strtolower(mail_settings()['email'] ?? '');
    $im->open($all);
    $count = function (string $who) use ($im): array {
        $uids = $im->search(['CHARSET UTF-8 X-GM-RAW ', new ImapLit("{from:$who to:$who cc:$who} has:userlabels")]);
        $uids = array_slice($uids, -40);
        $n = [];
        foreach ($im->fetch(implode(',', $uids), 'UID X-GM-LABELS') as $r) {
            foreach ((array)($r['X-GM-LABELS'] ?? []) as $l) { $l = (string)$l; if ($l !== '' && $l[0] !== '\\') $n[$l] = ($n[$l] ?? 0) + 1; }
        }
        return $n;
    };
    $out = [];
    foreach ($addrs as $a) {
        if ($a === $mine) continue;
        $via = 'adresse';
        $n = $count($a);
        $dom = substr(strrchr($a, '@'), 1);
        if (!$n && $dom && !preg_match(MAIL_PUBLIC_DOMAINS, $dom) && $dom !== substr(strrchr($mine, '@') ?: '@', 1)) { $n = $count($dom); $via = 'domaine'; }
        foreach ($n as $l => $c) { $out[$l] ??= ['label' => $l, 'count' => 0, 'via' => $via]; $out[$l]['count'] += $c; if ($via === 'adresse') $out[$l]['via'] = 'adresse'; }
    }
    usort($out, fn($x, $y) => $y['count'] <=> $x['count']);
    return ['labels' => array_slice(array_values($out), 0, 3)];
}

/** Ai-je déjà écrit à cette adresse aujourd'hui ? (salutation « Bonjour Prénom, » au premier message du jour, « Prénom, » ensuite) */
function mail_wrote_today(array $in): array
{
    mail_release();
    $a = strtolower(trim((string)($in['addr'] ?? '')));
    if (!preg_match('/^[^\s@"(){}]+@[a-z0-9.-]+\.[a-z]{2,}$/i', $a)) return ['again' => false];
    $im = mail_imap();
    $midnight = new DateTimeImmutable('today', new DateTimeZone('Europe/Paris'));
    if ($im->gmail && ($all = mail_role_box('all'))) {
        $im->open($all);
        $uids = $im->search(['CHARSET UTF-8 X-GM-RAW ', new ImapLit("from:me {to:$a cc:$a bcc:$a} after:" . $midnight->getTimestamp())]);
    } elseif ($sent = mail_role_box('sent')) {
        $im->open($sent);
        $uids = $im->search('SINCE ' . $midnight->format('j-M-Y') . ' OR TO "' . $a . '" CC "' . $a . '"');
    } else {
        $uids = [];
    }
    return ['again' => count($uids) > 0];
}

/** Nouveau libellé (dossier IMAP), éventuellement imbriqué sous un libellé existant. */
function mail_label_create(array $in): array
{
    mail_release();
    $im = mail_imap();
    $name = trim(preg_replace('/\s+/u', ' ', (string)($in['name'] ?? '')));
    if ($name === '') api_error(422, 'Donne un nom au libellé.');
    if (mb_strlen($name) > 100 || preg_match('/[\x00-\x1F\x7F]/u', $name)) api_error(422, 'Nom de libellé invalide.');
    $folders = mail_folders(false);
    $parent = (string)($in['parent'] ?? '');
    $delim = '/';
    if ($parent !== '') {
        $p = null;
        foreach ($folders as $f) if ($f['id'] === $parent && $f['role'] === '') $p = $f;
        if (!$p) api_error(422, 'Libellé parent introuvable.');
        $delim = $p['delim'] ?: '/';
    } else {
        foreach ($folders as $f) if (!empty($f['delim'])) { $delim = $f['delim']; break; }
    }
    $name = trim($name, $delim . ' ');
    if ($name === '' || preg_match('#^\[gmail\]#i', $name) || strcasecmp($name, 'INBOX') === 0) api_error(422, 'Ce nom est réservé.');
    $path = ($parent !== '' ? mb_convert_encoding($parent, 'UTF-8', 'UTF7-IMAP') . $delim : '') . $name;
    foreach ($folders as $f) if (mb_strtolower($f['path']) === mb_strtolower($path)) api_error(422, 'Ce libellé existe déjà.');
    $id = mb_convert_encoding($path, 'UTF7-IMAP', 'UTF-8');
    $im->cmd('CREATE ' . imap_q($id));
    $im->cmd('SUBSCRIBE ' . imap_q($id), true);
    return ['id' => $id, 'folders' => mail_folders(true, true), 'gmail' => $im->gmail];
}

// ---------- Envoi ----------

final class SmtpClient
{
    /** @var resource */
    private $s;
    public string $via = '';

    public function __construct()
    {
        [$host, $port, $mode] = mail_hosts()['smtp'];
        $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'peer_name' => $host, 'SNI_enabled' => true]]);
        $s = $mode === 'ssl' ? @stream_socket_client("ssl://$host:$port", $no, $err, 12, STREAM_CLIENT_CONNECT, $ctx) : false;
        if ($s) { stream_set_timeout($s, 45); $this->via = "$host:$port (SSL)"; $this->s = $s; $this->expect(220); $this->ehlo(); return; }
        // Repli : port 587 en STARTTLS (ou serveur local de test en clair).
        $p2 = $mode === 'ssl' ? 587 : $port;
        $s = @stream_socket_client("tcp://$host:$p2", $no, $err, 12, STREAM_CLIENT_CONNECT, $ctx);
        if (!$s) api_error(502, "Envoi impossible : le serveur d'envoi de Gmail ($host, ports 465 et 587) est injoignable depuis l'hébergement.");
        $this->s = $s;
        stream_set_timeout($s, 45);
        $this->expect(220);
        $this->ehlo();
        if ($mode === 'ssl') {
            $this->cmd('STARTTLS', 220);
            if (!stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) api_error(502, 'Chiffrement de la connexion d\'envoi impossible.');
            $this->ehlo();
            $this->via = "$host:587 (STARTTLS)";
        } else $this->via = "$host:$p2 (local)";
    }

    private array $ext = [];

    private function ehlo(): void
    {
        $host = preg_replace('/[^a-z0-9.-]/i', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost')) ?: 'localhost';
        $lines = $this->cmd("EHLO $host", 250);
        $this->ext = array_map(fn($l) => strtoupper(substr($l, 4)), $lines);
    }

    private function read(): array
    {
        $lines = [];
        while (true) {
            $l = fgets($this->s);
            if ($l === false) api_error(502, 'Connexion d\'envoi interrompue.');
            $lines[] = rtrim($l, "\r\n");
            if (strlen($l) < 4 || $l[3] !== '-') return $lines;
        }
    }

    private function expect(int $code): array
    {
        $lines = $this->read();
        if ((int)substr(end($lines), 0, 3) !== $code) {
            $msg = trim(preg_replace('/^\d{3}[ -](\d\.\d\.\d )?/', '', end($lines)));
            api_error(502, 'Gmail a refusé l\'envoi : ' . ($msg ?: 'erreur inconnue') . '.');
        }
        return $lines;
    }

    public function cmd(string $line, int $code): array
    {
        fwrite($this->s, $line . "\r\n");
        return $this->expect($code);
    }

    public function auth(string $user, string $pass): void
    {
        if (!array_filter($this->ext, fn($e) => str_starts_with($e, 'AUTH')) && $this->via !== '' && str_ends_with($this->via, '(local)')) return; // serveur de test sans authentification
        fwrite($this->s, 'AUTH PLAIN ' . base64_encode("\0$user\0$pass") . "\r\n");
        $lines = $this->read();
        if ((int)substr(end($lines), 0, 3) !== 235) api_error(422, 'Gmail a refusé l\'identification pour l\'envoi : vérifie le mot de passe d\'application.');
    }

    public function send(string $from, array $rcpt, string $data): void
    {
        $this->cmd("MAIL FROM:<$from>", 250);
        foreach ($rcpt as $r) {
            fwrite($this->s, "RCPT TO:<$r>\r\n");
            $lines = $this->read();
            $c = (int)substr(end($lines), 0, 3);
            if ($c !== 250 && $c !== 251) api_error(422, "Destinataire refusé : $r.");
        }
        $this->cmd('DATA', 354);
        $data = preg_replace('/^\./m', '..', str_replace(["\r\n", "\r"], ["\n", "\n"], $data));
        fwrite($this->s, str_replace("\n", "\r\n", $data) . "\r\n.\r\n");
        $this->expect(250);
    }

    public function quit(): void
    {
        @fwrite($this->s, "QUIT\r\n");
        @fclose($this->s);
    }
}

/** « Nom <a@b.fr>, c@d.fr » → [[nom, e-mail]]. */
function mail_parse_rcpt(string $s): array
{
    $out = [];
    $s = str_replace(["\r", "\n"], ' ', $s);
    foreach (preg_split('/[,;](?=(?:[^"]*"[^"]*")*[^"]*$)/', $s) as $chunk) {
        $chunk = trim($chunk);
        if ($chunk === '') continue;
        if (preg_match('/^(.*)<([^<>]+)>$/', $chunk, $m)) { $name = trim(trim($m[1]), '"\' '); $email = trim($m[2]); }
        else { $name = ''; $email = $chunk; }
        $email = strtolower($email);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) api_error(422, "Adresse invalide : $chunk");
        $out[$email] = [$name, $email];
    }
    return array_values($out);
}

function mail_enc_hdr(string $s): string
{
    $s = trim(str_replace(["\r", "\n"], ' ', $s));
    if ($s === '' || !preg_match('/[^\x20-\x7e]/', $s)) return $s;
    return mb_encode_mimeheader($s, 'UTF-8', 'B', "\r\n", 9);
}

function mail_fmt_addr(array $a): string
{
    [$name, $email] = $a;
    if ($name === '') return $email;
    $enc = mail_enc_hdr($name);
    return ($enc === $name ? '"' . addcslashes($name, '"\\') . '"' : $enc) . " <$email>";
}

/**
 * Envoi d'un message (nouveau, réponse ou transfert). Pièces jointes : fichiers envoyés (multipart) et/ou parties du message transféré.
 * Gmail range lui-même une copie dans « Envoyés ».
 */
function mail_send(array $in, array $files = []): array
{
    mail_release();
    $m = mail_settings();
    if (empty($m['email']) || empty($m['password'])) api_error(409, 'La messagerie n\'est pas connectée.');
    $to = mail_parse_rcpt((string)($in['to'] ?? ''));
    $cc = mail_parse_rcpt((string)($in['cc'] ?? ''));
    $bcc = mail_parse_rcpt((string)($in['bcc'] ?? ''));
    if (!$to && !$cc && !$bcc) api_error(422, 'Ajoute au moins un destinataire.');
    if (count($to) + count($cc) + count($bcc) > 100) api_error(422, '100 destinataires au maximum.');
    $subject = mb_substr(trim(str_replace(["\r", "\n"], ' ', (string)($in['subject'] ?? ''))), 0, 500);
    $html = trim((string)($in['html'] ?? ''));
    if (strlen($html) > 4_000_000) api_error(422, 'Message trop long.');
    // Rédaction mise en forme (gras, italique, titre) : HTML nettoyé + version texte pour les messageries qui n'affichent pas le HTML.
    $html = $html !== '' ? mail_compose_html($html) : '';
    // Signature HTML entre le message et la citation (comme Gmail), sauf si décochée dans la fenêtre de rédaction.
    $quote = trim((string)($in['quote_html'] ?? ''));
    $quote = $quote !== '' ? mail_compose_html($quote) : '';
    $withSig = !array_key_exists('signature', $in) || !empty($in['signature']);
    if ($html !== '' || $quote !== '') {
        $sigHtml = $withSig ? mail_signature() : '';
        $html = $html . ($sigHtml !== '' ? '<div><br></div><div class="cete-signature">' . $sigHtml . '</div>' : '') . ($quote !== '' ? '<div><br></div>' . $quote : '');
    }
    $body = $html !== '' ? mail_html_to_text(preg_replace('#<blockquote\b[^>]*>(.*?)</blockquote>#is', '<blockquote>$1</blockquote>', $html)) : str_replace("\r", '', (string)($in['body'] ?? ''));
    if (strlen($body) > 2_000_000) api_error(422, 'Message trop long.');

    $attach = [];
    $total = 0;
    foreach ($files as $f) {
        if (($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) api_error(422, in_array($f['error'] ?? 0, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 'Pièce jointe trop lourde pour l\'hébergement.' : 'Pièce jointe illisible.');
        $data = (string)file_get_contents($f['tmp_name']);
        $total += strlen($data);
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']) ?: 'application/octet-stream';
        $attach[] = [mb_substr(basename(str_replace('\\', '/', (string)$f['name'])), 0, 180) ?: 'fichier', $mime, $data];
    }
    $inReply = '';
    $refs = '';
    $reply = is_array($in['reply'] ?? null) ? $in['reply'] : null;
    $fwd = is_array($in['forward'] ?? null) ? $in['forward'] : null;
    if ($reply || $fwd) {
        $im = mail_imap();
        $src = $reply ?: $fwd;
        $box = mail_box((string)($src['folder'] ?? ''));
        $uid = (int)($src['uid'] ?? 0);
        $im->open($box);
        $r = $im->fetch((string)$uid, 'UID ENVELOPE BODYSTRUCTURE BODY.PEEK[HEADER.FIELDS (REFERENCES)]')[$uid] ?? null;
        if (!$r) api_error(404, 'Le message d\'origine est introuvable (déplacé ou supprimé).');
        if ($reply) {
            $inReply = trim((string)($r['ENVELOPE'][9] ?? ''));
            $hdr = '';
            foreach ($r as $k => $v) if (str_starts_with($k, 'BODY[HEADER')) $hdr = (string)$v;
            $old = preg_match('/^References:\s*((?:.*\r?\n[ \t].*)*.*)$/mi', $hdr, $mm) ? trim(preg_replace('/\s+/', ' ', $mm[1])) : '';
            $refs = trim($old . ' ' . $inReply);
        }
        if ($fwd && !empty($fwd['parts'])) {
            $parts = [];
            foreach (mail_parts($r['BODYSTRUCTURE'] ?? []) as $p) $parts[$p['part']] = $p;
            foreach ((array)$fwd['parts'] as $pn) {
                $p = $parts[(string)$pn] ?? null;
                if (!$p) continue;
                $data = mail_decode(mail_part_raw($im, $uid, $p['part']), $p['enc'], null);
                $total += strlen($data);
                $attach[] = [$p['name'] !== '' ? $p['name'] : 'piece-jointe', $p['type'], $data];
            }
        }
    }
    if ($total * 1.37 > MAIL_SEND_MAX) api_error(422, 'Pièces jointes trop lourdes : Gmail accepte 25 Mo au total.');

    $from = [$m['name'] ?? '', $m['email']];
    $domain = substr(strrchr($m['email'], '@'), 1) ?: 'gmail.com';
    $h = [
        'Date: ' . (new DateTimeImmutable('now', new DateTimeZone('Europe/Paris')))->format(DATE_RFC2822),
        'From: ' . mail_fmt_addr($from),
    ];
    if ($to) $h[] = 'To: ' . implode(",\r\n ", array_map('mail_fmt_addr', $to));
    if ($cc) $h[] = 'Cc: ' . implode(",\r\n ", array_map('mail_fmt_addr', $cc));
    $h[] = 'Subject: ' . mail_enc_hdr($subject);
    $h[] = 'Message-ID: <' . bin2hex(random_bytes(12)) . '.cete@' . $domain . '>';
    if ($inReply !== '' && preg_match('/^<[^<>\s]+>$/', $inReply)) $h[] = "In-Reply-To: $inReply";
    if ($refs !== '' && preg_match('/^(<[^<>\s]+>\s*)+$/', $refs)) $h[] = 'References: ' . wordwrap($refs, 900, "\r\n ", false);
    $h[] = 'MIME-Version: 1.0';
    $h[] = 'X-Mailer: Environnement Cete';
    $text = "Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n" . quoted_printable_encode(str_replace("\n", "\r\n", $body));
    if ($html !== '') {
        $ba = '=_cete_alt_' . bin2hex(random_bytes(8));
        // Be Vietnam Pro (Google Fonts) : chargée par Apple Mail et quelques autres ; Gmail et Outlook prennent Helvetica / Arial.
        $doc = '<!DOCTYPE html><html><head><meta charset="utf-8">' . MAIL_FONT_LINK . '</head><body><div dir="ltr" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">' . $html . '</div></body></html>';
        $text = "Content-Type: multipart/alternative; boundary=\"$ba\"\r\n\r\n--$ba\r\n$text\r\n--$ba\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n"
            . quoted_printable_encode($doc) . "\r\n--$ba--\r\n";
    }
    if ($attach) {
        $b = '=_cete_' . bin2hex(random_bytes(10));
        $msg = implode("\r\n", $h) . "\r\nContent-Type: multipart/mixed; boundary=\"$b\"\r\n\r\nThis is a multi-part message in MIME format.\r\n\r\n--$b\r\n$text\r\n";
        foreach ($attach as [$name, $mime, $data]) {
            if (!preg_match('#^[a-z0-9.+-]+/[a-z0-9.+-]+$#i', $mime)) $mime = 'application/octet-stream';
            $fn = preg_match('/[^\x20-\x7e]|["\\\\]/', $name) ? "filename*=UTF-8''" . rawurlencode($name) : "filename=\"$name\"";
            $msg .= "--$b\r\nContent-Type: $mime\r\nContent-Disposition: attachment; $fn\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($data), 76, "\r\n");
        }
        $msg .= "--$b--\r\n";
    } else {
        $msg = implode("\r\n", $h) . "\r\n" . $text;
    }
    $rcpt = array_map(fn($a) => $a[1], array_merge($to, $cc, $bcc));
    $smtp = new SmtpClient();
    $smtp->auth($m['email'], vault_open($m['password']));
    $smtp->send($m['email'], array_values(array_unique($rcpt)), $msg);
    $smtp->quit();
    if ($reply) { // marquer l'original comme « répondu »
        try { $im = mail_imap(); $im->open(mail_box((string)$reply['folder']), true); $im->cmd('UID STORE ' . (int)$reply['uid'] . ' +FLAGS.SILENT (\\Answered)', true); } catch (Throwable $e) { /* sans gravité */ }
    }
    return ['ok' => true];
}

// ---------- Rendu des messages (cadre isolé) et cache ----------

const MAIL_CACHE_TTL = 1800;

function mail_cache_file(string $box, int $uid): string
{
    $root = __DIR__ . '/../private';
    $dir = "$root/mailcache";
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
        if (!is_file("$root/.htaccess")) @file_put_contents("$root/.htaccess", "Require all denied\n");
    }
    return $dir . '/' . hash('sha256', 'v3|' . (mail_settings()['email'] ?? '') . '|' . $box . '|' . $uid) . '.bin'; // v3 : rendu aux couleurs du Dashboard
}

/** Corps déjà rendu (chiffré sur le disque, 30 minutes). */
function mail_cache_get(string $box, int $uid): ?string
{
    $f = mail_cache_file($box, $uid);
    if (!is_file($f) || filemtime($f) < time() - MAIL_CACHE_TTL) return null;
    $raw = (string)@file_get_contents($f);
    $n = SODIUM_CRYPTO_SECRETBOX_NONCEBYTES;
    $plain = strlen($raw) > $n ? sodium_crypto_secretbox_open(substr($raw, $n), substr($raw, 0, $n), vault_key()) : false;
    return $plain === false ? null : $plain;
}

function mail_cache_put(string $box, int $uid, string $html): void
{
    $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
    $f = mail_cache_file($box, $uid);
    @file_put_contents($f, $nonce . sodium_crypto_secretbox($html, $nonce, vault_key()), LOCK_EX);
    @chmod($f, 0600);
    if (random_int(1, 25) === 1) { // ménage des rendus expirés
        foreach (glob(dirname(mail_cache_file($box, $uid)) . '/*.bin') ?: [] as $old) if (filemtime($old) < time() - MAIL_CACHE_TTL) @unlink($old);
    }
}

function mail_view_url(array $q): string
{
    return 'mailview.php?' . http_build_query($q);
}

/** Document complet affiché dans le cadre du message. */
function mail_render(string $type, string $body, string $box, int $uid): string
{
    [$html, $styles] = $type === 'html' ? mail_view_html($body, $box, $uid) : [mail_view_text($body), ''];
    return mail_doc($html, $styles);
}

function mail_doc(string $body, string $styles): string
{
    // Aux couleurs du Dashboard : fond transparent (la carte du message se voit à travers), texte clair, Be Vietnam Pro.
    // Les couleurs propres au message sont adaptées dans la page (assets/mail.js) ; « html.orig » = affichage d'origine sur fond blanc.
    $base = 'html{background:transparent;color-scheme:dark}body{margin:0;padding:4px 20px 14px;font:400 14px/1.6 "Be Vietnam Pro","Helvetica Neue",-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#eeeef6;overflow-wrap:anywhere;-webkit-font-smoothing:antialiased}'
        . 'img{max-width:100%;height:auto}pre{white-space:pre-wrap}a{color:#bcb2fa;cursor:pointer}.txt{white-space:pre-wrap}.err{color:#bcb2fa}'
        . '.q{color:#a2a2b6;border-left:2px solid rgba(238,238,246,.2);padding-left:12px;margin-top:8px}'
        . 'html.orig{background:#fff;color-scheme:light}:where(html.orig) body{padding:22px 26px;color:#1f1f1f}:where(html.orig) a,:where(html.orig) .err{color:#5b4bd6}:where(html.orig) .q{color:#6b6b6b;border-left-color:#ddd}'
        . 'img.cete-inv{filter:invert(1) hue-rotate(180deg)!important}html.orig img.cete-inv{filter:none!important}'
        . '.hideq .gmail_quote,.hideq .gmail_extra,.hideq blockquote[type=cite],.hideq .q,.hideq #divRplyFwdMsg,.hideq #divRplyFwdMsg~*,.hideq .yahoo_quoted,.hideq #appendonsend~*{display:none!important}';
    // Après les styles du message : le cadre prend toujours la hauteur du contenu (pas de hauteur imposée ni de défilement interne).
    $fit = '<style>html,body{height:auto!important;min-height:0!important;max-height:none!important}html{overflow-x:auto!important;overflow-y:hidden!important}body{overflow:visible!important}</style>';
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank">' . MAIL_FONT_LINK . '<style>' . $base . '</style>' . $styles . $fit . '</head><body class="hideq">' . $body . '</body></html>';
}

/** Adresses web (http, https, www.) et e-mails repérés dans un texte : motif commun au texte brut et au HTML. */
const MAIL_LINK_RE = '~(?<![\w@/.-])((?:https?://|www\.)[^\s<>"\'«»]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,})~iu';
function mail_link_href(string $m): array
{
    $tail = '';
    while ($m !== '' && preg_match('/[.,;:!?)\]}\'"<>]$/', $m)) {
        // Parenthèse finale gardée si elle ferme une parenthèse ouverte dans l'adresse (ex. Wikipédia).
        if (str_ends_with($m, ')') && substr_count($m, '(') >= substr_count($m, ')')) break;
        $tail = substr($m, -1) . $tail; $m = substr($m, 0, -1);
    }
    $href = str_contains($m, '@') && !preg_match('#^(https?://|www\.)#i', $m) ? 'mailto:' . $m : (preg_match('#^www\.#i', $m) ? 'https://' . $m : $m);
    return [$m, $href, $tail];
}
/** Texte déjà échappé (htmlspecialchars) → liens cliquables. */
function mail_linkify_escaped(string $s): string
{
    return preg_replace_callback(MAIL_LINK_RE, function ($x) {
        [$m, $href, $tail] = mail_link_href(html_entity_decode($x[1], ENT_QUOTES, 'UTF-8'));
        if ($m === '') return $x[1];
        $e = fn($v) => htmlspecialchars($v, ENT_QUOTES, 'UTF-8');
        return '<a href="' . $e($href) . '" target="_blank" rel="noopener noreferrer">' . $e($m) . '</a>' . $e($tail);
    }, $s);
}
/** HTML d'un message : les adresses écrites en clair (hors liens existants) deviennent des liens. */
function mail_linkify_dom(DOMDocument $doc): void
{
    $xp = new DOMXPath($doc);
    $nodes = iterator_to_array($xp->query('//body//text()[not(ancestor::a) and not(ancestor::style) and not(ancestor::script) and not(ancestor::textarea) and not(ancestor::title)]'));
    foreach ($nodes as $t) {
        $text = $t->nodeValue;
        if (!preg_match(MAIL_LINK_RE, $text) || !preg_match_all(MAIL_LINK_RE, $text, $all, PREG_OFFSET_CAPTURE)) continue;
        $frag = $doc->createDocumentFragment();
        $pos = 0;
        foreach ($all[1] as [$raw, $off]) {
            [$m, $href, $tail] = mail_link_href($raw);
            if ($m === '') continue;
            if ($off > $pos) $frag->appendChild($doc->createTextNode(substr($text, $pos, $off - $pos)));
            $a = $doc->createElement('a');
            $a->setAttribute('href', $href); $a->setAttribute('target', '_blank'); $a->setAttribute('rel', 'noopener noreferrer');
            $a->appendChild($doc->createTextNode($m));
            $frag->appendChild($a);
            $pos = $off + strlen($m);
        }
        if ($pos < strlen($text)) $frag->appendChild($doc->createTextNode(substr($text, $pos)));
        $t->parentNode->replaceChild($frag, $t);
    }
}

/** Texte brut → HTML : échappé, liens cliquables, citation repliée. */
function mail_view_text(string $t): string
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
        return mail_linkify_escaped($s);
    };
    if ($cut === null) return '<div class="txt">' . $fmt($t) . '</div>';
    return '<div class="txt">' . $fmt(rtrim(implode("\n", array_slice($lines, 0, $cut)))) . '</div><div class="txt q">' . $fmt(implode("\n", array_slice($lines, $cut))) . '</div>';
}

/**
 * Nettoyage du HTML d'un message : ni script, ni formulaire, ni objet embarqué. Les images distantes sont désactivées
 * (data-src vers le relais du serveur) : la page les active sur demande, sans recharger le message.
 */
function mail_view_html(string $html, string $box, int $uid): array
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
    foreach (iterator_to_array($doc->getElementsByTagName('form')) as $f) {
        while ($f->firstChild) $f->parentNode->insertBefore($f->firstChild, $f);
        $f->parentNode->removeChild($f);
    }
    $xp = new DOMXPath($doc);
    foreach ($xp->query('//*') as $el) {
        /** @var DOMElement $el */
        foreach (iterator_to_array($el->attributes) as $a) {
            $name = strtolower($a->nodeName);
            if (str_starts_with($name, 'on') || in_array($name, ['formaction', 'srcdoc', 'ping', 'srcset', 'dynsrc', 'lowsrc', 'action', 'background', 'poster', 'xmlns:xlink', 'data-src', 'data-blocked'], true)) $el->removeAttribute($a->nodeName);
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
                $el->setAttribute('src', mail_view_url(['f' => $box, 'u' => $uid, 'cid' => rawurldecode($m[1])]));
            } elseif (preg_match('#^https://(dashboard\.cete\.studio|' . preg_quote((string)($_SERVER['HTTP_HOST'] ?? 'dashboard.cete.studio'), '#') . ')(/assets/[\w./-]+\.(png|jpe?g|gif|webp))$#i', $src, $own)) {
                // Images de l'outil lui-même (signature) : servies directement, sans relais ni blocage.
                $el->setAttribute('src', $own[2]);
            } elseif (preg_match('#^https?://#i', $src)) {
                // Images distantes affichées, relayées par le serveur : l'expéditeur ne voit ni l'adresse IP ni l'appareil.
                $el->setAttribute('src', mail_view_url(['px' => $src]));
            } elseif (!preg_match('#^data:image/(png|jpe?g|gif|webp);base64,#i', $src)) {
                $el->removeAttribute('src');
            }
        }
    }
    mail_linkify_dom($doc);
    $styles = '';
    foreach (iterator_to_array($doc->getElementsByTagName('style')) as $st) {
        $styles .= '<style>' . str_ireplace(['@import', '</style'], ['/* */', ''], $st->textContent) . '</style>';
        $st->parentNode->removeChild($st);
    }
    $body = $doc->getElementsByTagName('body')->item(0);
    $out = '';
    if ($body) foreach ($body->childNodes as $c) $out .= $doc->saveHTML($c);
    return [$out, $styles];
}

/**
 * HTML de la fenêtre de rédaction → HTML d'e-mail : seules les mises en forme proposées (gras, italique, souligné, titre,
 * listes, liens, citation) sont gardées, avec des styles en ligne lisibles dans toutes les messageries.
 */
function mail_compose_html(string $html): string
{
    $prev = libxml_use_internal_errors(true);
    $doc = new DOMDocument();
    $doc->loadHTML('<?xml encoding="utf-8"?><div id="root">' . $html . '</div>', LIBXML_NONET | LIBXML_COMPACT);
    libxml_clear_errors();
    libxml_use_internal_errors($prev);
    $root = $doc->getElementById('root');
    if (!$root) return '';
    $map = ['strong' => 'b', 'em' => 'i', 'h1' => 'h2'];
    $style = [
        'h2' => 'font-size:20px;line-height:1.3;font-weight:bold;margin:18px 0 8px',
        'h3' => 'font-size:16px;line-height:1.35;font-weight:bold;margin:14px 0 6px',
        'blockquote' => 'margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex;color:#555',
        'p' => 'margin:0 0 10px',
    ];
    $allowed = ['b', 'i', 'u', 'h2', 'h3', 'p', 'div', 'br', 'ul', 'ol', 'li', 'blockquote', 'a'];
    $walk = function (DOMNode $n) use (&$walk, $map, $style, $allowed): string {
        $out = '';
        foreach ($n->childNodes as $c) {
            if ($c instanceof DOMText) { $out .= htmlspecialchars($c->nodeValue, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); continue; }
            if (!$c instanceof DOMElement) continue;
            $tag = strtolower($c->nodeName);
            if (in_array($tag, ['script', 'style', 'head', 'title', 'iframe', 'object'], true)) continue;
            $tag = $map[$tag] ?? $tag;
            // Gras / italique posés par le navigateur en style (span style="font-weight:…")
            if ($tag === 'span') {
                $st = strtolower($c->getAttribute('style'));
                $inner = $walk($c);
                if (preg_match('/font-weight:\s*(bold|[6-9]00)/', $st)) $inner = "<b>$inner</b>";
                if (str_contains($st, 'font-style: italic') || str_contains($st, 'font-style:italic')) $inner = "<i>$inner</i>";
                $out .= $inner;
                continue;
            }
            if (!in_array($tag, $allowed, true)) { $out .= $walk($c); continue; }
            if ($tag === 'br') { $out .= '<br>'; continue; }
            $attr = isset($style[$tag]) ? ' style="' . $style[$tag] . '"' : '';
            if ($tag === 'a') {
                $href = trim($c->getAttribute('href'));
                if (!preg_match('#^(https?://|mailto:)#i', $href)) { $out .= $walk($c); continue; }
                $attr = ' href="' . htmlspecialchars($href, ENT_QUOTES, 'UTF-8') . '" target="_blank"';
            }
            $out .= "<$tag$attr>" . $walk($c) . "</$tag>";
        }
        return $out;
    };
    return trim($walk($root));
}
