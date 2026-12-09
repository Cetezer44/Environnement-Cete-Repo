// Environnement Cete — page « Mail » : la boîte Gmail de Cété Studio (IMAP/SMTP, mot de passe d'application).
// Dossiers et libellés, onglets Gmail (Principale, Promotions…), recherche, conversations, réponse, transfert, pièces jointes.
// Chaque mail est relié à un client quand l'adresse (ou le domaine) de l'expéditeur ou d'un destinataire est connue
// dans la base clients ou les contacts. Les corps de message s'affichent dans un cadre isolé (api/mailview.php).
'use strict';

window.CeteMail = (() => {
  let ctx; // { S, api, apiUpload, esc, icon, empty, topbar, render, route, modal, toast, guard, D, reload, refresh, avatar, badge, clientById }
  const M = {
    folders: null, gmail: false, folder: 'INBOX', cat: '', uidnext: 0, fresh: false, cache: new Map(), tcache: new Map(), q: '', clientFilter: 0, page: 0,
    list: null, total: 0, more: false, loading: false, error: '', checked: new Set(),
    open: null, thread: null, threadLoading: false, expanded: new Set(), orig: new Set(), unread: null, seq: 0,
  };
  const esc = (s) => ctx.esc(s);
  const conf = () => ctx.D()?.mail || {};
  const me = () => (conf().email || '').toLowerCase();
  const ic = (d) => `<svg class="ic" viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
  const I = {
    spark: 'M10 2.5L11.6 7.4L16.5 9L11.6 10.6L10 15.5L8.4 10.6L3.5 9L8.4 7.4L10 2.5ZM15.5 13.5L16.1 15.2L17.8 15.8L16.1 16.4L15.5 18.1L14.9 16.4L13.2 15.8L14.9 15.2L15.5 13.5Z',
    inbox: 'M2.5 11.5L5 4H15L17.5 11.5V16H2.5V11.5ZM2.5 11.5H7L8 13.5H12L13 11.5H17.5',
    star: 'M10 2.8L12.2 7.3L17.1 8L13.6 11.4L14.4 16.3L10 14L5.6 16.3L6.4 11.4L2.9 8L7.8 7.3L10 2.8Z',
    important: 'M3 4H13L17 10L13 16H3L6.5 10L3 4Z',
    sent: 'M17.5 2.5L9 11M17.5 2.5L12 17.5L9 11L2.5 8L17.5 2.5Z',
    drafts: 'M12.5 3.5L16.5 7.5L7 17H3V13L12.5 3.5Z',
    all: 'M2.5 4H17.5V7.5H2.5V4ZM3.5 7.5V16H16.5V7.5M8 10.5H12',
    junk: 'M10 2.5L17.5 16H2.5L10 2.5ZM10 8V11.5M10 14V14.01',
    trash: 'M4 6H16M8 6V4H12V6M5.5 6L6.5 17H13.5L14.5 6M8.5 9V14M11.5 9V14',
    label: 'M3 3H10L17 10L10 17L3 10V3ZM6.5 6.5V6.51',
    reply: 'M8 5L3 10L8 15M3 10H12C15 10 17 12 17 15.5',
    replyAll: 'M7 5L2 10L7 15M11 5L6 10L11 15M6 10H13C16 10 18 12 18 15.5',
    forward: 'M12 5L17 10L12 15M17 10H8C5 10 3 12 3 15.5',
    archive: 'M2.5 4H17.5V7.5H2.5V4ZM3.5 7.5V16H16.5V7.5M7.5 11L10 13.5L12.5 11',
    unread: 'M2.5 4.5H17.5V15.5H2.5V4.5ZM2.5 5L10 11L17.5 5',
    read: 'M2.5 8L10 3L17.5 8V16.5H2.5V8ZM2.5 8.5L10 13L17.5 8.5',
    move: 'M2.5 5.5V15.5H17.5V7H9.5L8 5H2.5V5.5ZM9 11.5H13M11.5 10L13 11.5L11.5 13',
    back: 'M12 5L7 10L12 15',
    clip: 'M15.5 9.5L9.8 15.2C8.2 16.8 5.7 16.8 4.1 15.2C2.5 13.6 2.5 11.1 4.1 9.5L10.2 3.4C11.3 2.3 13 2.3 14.1 3.4C15.2 4.5 15.2 6.2 14.1 7.3L8.2 13.2C7.6 13.8 6.7 13.8 6.1 13.2C5.5 12.6 5.5 11.7 6.1 11.1L11.5 5.7',
    task: 'M3 3H7V17H3V3ZM8 3H12V12H8V3ZM13 3H17V9H13V3Z',
    link: 'M8.5 11.5L11.5 8.5M7 9.5L5 11.5C3.9 12.6 3.9 14.4 5 15.5C6.1 16.6 7.9 16.6 9 15.5L11 13.5M9 6.5L11 4.5C12.1 3.4 13.9 3.4 15 4.5C16.1 5.6 16.1 7.4 15 8.5L13 10.5',
    more: 'M5 10H5.01M10 10H10.01M15 10H15.01',
    img: 'M3 4H17V16H3V4ZM3 13L7.5 9L11 12L13 10.5L17 14M12.5 7.5V7.51',
    contrast: 'M10 2.5A7.5 7.5 0 1 0 10 17.5A7.5 7.5 0 1 0 10 2.5ZM10 2.5V17.5M10 6.5H16.6M10 10H17.5M10 13.5H16.6',
  };
  const ROLE_ICON = { inbox: 'inbox', flagged: 'star', important: 'important', sent: 'sent', drafts: 'drafts', all: 'all', junk: 'junk', trash: 'trash' };
  try { M.uidnext = Number(localStorage.getItem('cete.mail.uidnext')) || 0; } catch { /* stockage indisponible */ }
  const GENERIC = /^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|aol|gmx|proton|protonmail|pm|orange|wanadoo|free|sfr|neuf|laposte|bbox|numericable|club-internet|aliceadsl|yopmail|mail|zoho)\.[a-z.]+$/i;

  // ---------- Clients : adresse exacte, sinon domaine (hors messageries grand public) ----------
  let IDX = null, IDX_KEY = '';
  function index() {
    const D = ctx.D();
    const key = `${D.clients.length}:${(D.contacts || []).length}:${D.clients.map((c) => c.email + c.website).join()}:${(D.contacts || []).map((c) => c.email).join()}`;
    if (IDX && key === IDX_KEY) return IDX;
    const emails = new Map(), domains = new Map();
    const dom = (e) => (e.split('@')[1] || '').toLowerCase();
    const addEmail = (e, id) => {
      e = String(e || '').trim().toLowerCase();
      if (!e.includes('@')) return;
      if (!emails.has(e)) emails.set(e, id);
      const d = dom(e);
      if (d && !GENERIC.test(d) && d !== dom(me()) && !domains.has(d)) domains.set(d, id);
    };
    D.clients.forEach((c) => {
      addEmail(c.email, c.id);
      const host = /^https?:\/\/([^/]+)/i.exec(c.website || '')?.[1]?.toLowerCase().replace(/^www\./, '');
      if (host && !GENERIC.test(host) && !domains.has(host)) domains.set(host, c.id);
    });
    (D.contacts || []).forEach((x) => addEmail(x.email, x.client_id));
    IDX = { emails, domains }; IDX_KEY = key;
    return IDX;
  }
  function clientOf(addrs) {
    const { emails, domains } = index();
    const list = addrs.filter((a) => a && a.email && a.email.toLowerCase() !== me());
    for (const a of list) { const id = emails.get(a.email.toLowerCase()); if (id) return ctx.clientById(id); }
    for (const a of list) { const id = domains.get((a.email.split('@')[1] || '').toLowerCase()); if (id) return ctx.clientById(id); }
    return null;
  }
  const people = (m) => [m.from, ...(m.to || []), ...(m.cc || [])];
  function clientAddresses(c) {
    const set = new Set();
    if (c.email) set.add(c.email.toLowerCase());
    (ctx.D().contacts || []).filter((x) => x.client_id === c.id && x.email).forEach((x) => set.add(x.email.toLowerCase()));
    const doms = new Set([...set].map((e) => e.split('@')[1]).filter((d) => d && !GENERIC.test(d)));
    const host = /^https?:\/\/([^/]+)/i.exec(c.website || '')?.[1]?.toLowerCase().replace(/^www\./, '');
    if (host && !GENERIC.test(host)) doms.add(host);
    // Une adresse dont le domaine est déjà couvert est inutile dans la recherche.
    return [...doms, ...[...set].filter((e) => !doms.has(e.split('@')[1]))];
  }

  // ---------- Formats ----------
  const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function when(iso, long = false) {
    if (!iso) return '';
    const d = new Date(iso), now = new Date();
    const hm = `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
    const sameDay = d.toDateString() === now.toDateString();
    if (long) return `${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })} à ${hm}`;
    if (sameDay) return hm;
    if (d.getFullYear() === now.getFullYear()) return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }
  const who = (a) => (a ? (a.email.toLowerCase() === me() ? 'moi' : a.name || a.email) : '');
  const full = (a) => (a.name ? `${a.name} <${a.email}>` : a.email);
  const size = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(b / 1e3))} Ko`);
  const viewUrl = (q) => `api/mailview.php?${new URLSearchParams(q)}`;
  const folderById = (id) => (M.folders || []).find((f) => f.id === id);
  const folderRole = (id) => folderById(id)?.role || '';
  const roleId = (r) => (M.folders || []).find((f) => f.role === r)?.id;
  const labelName = (raw) => {
    const f = (M.folders || []).find((x) => x.id === raw || x.path === raw);
    return f ? f.name : raw.replace(/^\\+/, '');
  };
  const SYS_LABELS = /^\\(Inbox|Important|Sent|Starred|Draft|Drafts|Spam|Trash|All)$/i;
  function initials(a) {
    const n = (a?.name || a?.email || '?').replace(/["']/g, '').trim();
    const w = n.split(/[\s.@_-]+/).filter(Boolean);
    return ((w[0]?.[0] || '?') + (w[1]?.[0] || '')).toUpperCase();
  }
  const personAvatar = (a, c) => (c ? ctx.avatar(c) : `<span class="avatar dark">${esc(initials(a))}</span>`);

  // ---------- Données ----------
  // Copie locale (ce navigateur seulement) des dossiers et des dernières listes ouvertes : affichage immédiat,
  // même après un rechargement, puis actualisation en arrière-plan. Effacée à la déconnexion.
  const STORE = 'cete.mail.cache';
  function loadStore() {
    if (M.storeLoaded) return;
    M.storeLoaded = true;
    try {
      const d = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!d || d.email !== me()) return;
      if (d.folders && !M.folders) { M.folders = d.folders; M.gmail = !!d.gmail; }
      (d.lists || []).forEach(([k, v]) => { if (!M.cache.has(k)) { M.cache.set(k, v); harvest(k, v.messages); } });
    } catch { /* stockage indisponible ou illisible */ }
  }
  let storeT = null;
  function saveStore() {
    clearTimeout(storeT);
    storeT = setTimeout(() => {
      try {
        const lists = [...M.cache.entries()].sort((a, b) => b[1].at - a[1].at).slice(0, 12);
        localStorage.setItem(STORE, JSON.stringify({ email: me(), gmail: M.gmail, folders: M.folders, lists }));
      } catch { try { localStorage.removeItem(STORE); } catch { /* */ } }
    }, 400);
  }
  function setCache(key, r) { harvest(key, M.cache.get(key)?.messages); M.cache.set(key, { ...r, at: Date.now() }); saveStore(); snippets(key); }
  // Aperçus : la liste arrive sans eux (lire le texte des messages est l'étape lente chez Gmail, ×10 sur une page) ;
  // ceux déjà connus sont repris, les autres sont lus ensuite par petits paquets, sans bloquer l'affichage.
  const snips = new Map();
  function harvest(key, rows) {
    let folder;
    try { folder = JSON.parse(key).folder; } catch { return; }
    (rows || []).forEach((m) => { if (m.snippet != null) snips.set(`${folder}|${m.uid}`, m.snippet); });
  }
  const snipQueue = [];
  let snipping = false;
  function snippets(key) {
    const e = M.cache.get(key);
    if (!e) return;
    const folder = JSON.parse(key).folder;
    for (const m of e.messages || []) {
      const k = `${folder}|${m.uid}`;
      if (m.snippet == null && snips.has(k)) m.snippet = snips.get(k);
      else if (m.snippet != null) snips.set(k, m.snippet);
    }
    if ((e.messages || []).some((m) => m.snippet == null) && !snipQueue.includes(key)) { snipQueue.push(key); drainSnippets(); }
  }
  async function drainSnippets() {
    if (snipping) return;
    snipping = true;
    try {
      while (snipQueue.length) {
        const key = snipQueue[0], e = M.cache.get(key), folder = JSON.parse(key).folder;
        const todo = (e?.messages || []).filter((m) => m.snippet == null).slice(0, 12);
        if (!todo.length) { snipQueue.shift(); continue; }
        let r;
        try { r = await ctx.api('mail_snippets', { folder, uids: todo.map((m) => m.uid) }); } catch { snipQueue.shift(); continue; }
        // Les lignes affichées et la copie locale partagent les mêmes objets : une seule mise à jour suffit.
        const rows = [...(e.messages || []), ...(M.listFolder === folder ? M.list || [] : [])];
        for (const m of todo) {
          const v = r.snippets?.[m.uid] ?? '';
          snips.set(`${folder}|${m.uid}`, v);
          rows.filter((x) => x.uid === m.uid).forEach((x) => { x.snippet = v; });
        }
        saveStore();
        if (onPage() && M.listFolder === folder) paintList();
        if (folder === 'INBOX' && document.getElementById('dash-mail')) paintPart('#dash-mail', previewBody());
      }
    } finally { snipping = false; }
  }
  // Après une action : la liste affichée est mise à jour dans la copie locale (sans l'effacer).
  function syncCache() {
    const e = M.cache.get(listKey());
    if (e && M.list) { M.cache.set(listKey(), { ...e, messages: M.list.slice(0, 60), total: M.total }); saveStore(); }
  }
  // Premier affichage : dossiers, première page et non-lus en une seule requête (une seule connexion à Gmail).
  async function boot() {
    const seq = ++M.seq;
    M.loading = !M.list; M.error = '';
    try {
      const r = await ctx.api('mail_boot', { ...listParams(), snippets: false, since: M.uidnext, fresh: M.fresh });
      M.fresh = false;
      M.folders = r.folders; M.gmail = r.gmail;
      news(r.unread);
      if (seq === M.seq) { applyList(r.list, false); setTimeout(warm, 300); }
      saveStore();
    } catch (e) { M.error = e.message; }
    M.loading = false;
    paint();
  }
  function listQuery() {
    let q = M.q;
    const c = M.clientFilter ? ctx.clientById(M.clientFilter) : null;
    if (c) {
      const addr = clientAddresses(c);
      const cq = M.gmail ? `{${addr.flatMap((a) => [`from:${a}`, `to:${a}`, `cc:${a}`]).join(' ')}}` : addr[0] || c.name;
      q = `${cq} ${q}`.trim();
    }
    return q;
  }
  function listParams() {
    const folder = M.clientFilter && M.gmail ? roleId('all') || M.folder : M.folder;
    // Les onglets (Principale, Promotions…) ne s'appliquent qu'à la boîte de réception Gmail, hors recherche.
    const cat = folder === 'INBOX' && !M.q && !M.clientFilter ? M.cat : '';
    return { folder, page: M.page, q: listQuery(), cat };
  }
  const listKey = () => JSON.stringify({ ...listParams(), page: 0 });
  function applyList(r, append) {
    M.listFolder = listParams().folder;
    M.list = append ? [...(M.list || []), ...r.messages] : r.messages;
    M.total = r.total; M.more = r.more;
    setCache(append ? JSON.stringify(listParams()) : listKey(), r); // pages suivantes : gardées à part (aperçus)
    const known = new Set(M.list.map((m) => m.uid));
    M.checked.forEach((u) => { if (!known.has(u)) M.checked.delete(u); });
  }
  // Dossier déjà vu : affiché tout de suite depuis la mémoire, puis actualisé en arrière-plan.
  async function loadList(keepPage = false, silent = false) {
    const seq = ++M.seq;
    if (!keepPage) M.page = 0;
    const hit = !keepPage && M.cache.get(listKey());
    if (hit) { applyList(hit, false); silent = true; }
    if (!silent) { M.loading = true; M.error = ''; }
    paintList();
    try {
      const r = await ctx.api('mail_list', { ...listParams(), snippets: false });
      if (seq !== M.seq) return;
      applyList(r, M.page > 0 && keepPage);
      if (!keepPage) setTimeout(warm, 300);
      M.loading = false;
    } catch (e) {
      if (seq !== M.seq) return;
      M.loading = false;
      if (!hit) M.error = e.message;
    }
    paintList();
  }
  // Conversations : lecture anticipée au survol (sans marquer comme lu), ouverture instantanée ensuite.
  // Une même conversation n'est jamais demandée deux fois en parallèle : l'ouverture reprend la lecture anticipée en cours.
  const tkey = (folder, uid) => `${folder}|${uid}`;
  const TTL = 600000;
  const inflight = new Map();
  function fetchThread(folder, uid, peek) {
    const k = tkey(folder, uid);
    if (inflight.has(k)) return inflight.get(k);
    const thread = (M.list || []).find((m) => m.uid === uid)?.thread || '';
    const p = ctx.api('mail_thread', { folder, uid, role: folderRole(folder), peek, thread })
      .then((r) => { M.tcache.set(k, { r, at: Date.now() }); if (M.tcache.size > 60) M.tcache.delete(M.tcache.keys().next().value); return r; })
      .finally(() => { inflight.delete(k); });
    inflight.set(k, p);
    return p;
  }
  // Survol : prioritaire, une requête en plus de la préparation en arrière-plan au plus.
  function prefetch(uid, background = false) {
    const folder = M.listFolder || M.folder;
    const k = tkey(folder, uid);
    const c = M.tcache.get(k);
    if ((c && Date.now() - c.at < TTL) || inflight.has(k) || inflight.size >= (background ? 1 : 2)) return;
    return fetchThread(folder, uid, true).catch(() => {});
  }
  // Après chaque liste : les premières conversations sont préparées à l'avance, une à la fois.
  async function prefetchTop() {
    for (const g of grouped().slice(0, 8)) {
      if (ctx.route() !== 'mail' || document.hidden) return;
      while (inflight.size) await new Promise((r) => setTimeout(r, 200));
      await prefetch(g.uid, true);
    }
  }
  // Survol d'un dossier : sa première page est chargée en mémoire avant le clic.
  function prefetchFolder(id) {
    const params = { folder: id, page: 0, q: '', cat: id === 'INBOX' ? M.cat : '' };
    const key = JSON.stringify(params);
    const hit = M.cache.get(key);
    if ((hit && Date.now() - hit.at < 60000) || M.folderFetch === key) return;
    M.folderFetch = key;
    return ctx.api('mail_list', { ...params, snippets: false }).then((r) => { setCache(key, r); }, () => {}).finally(() => { if (M.folderFetch === key) M.folderFetch = null; });
  }
  // Préparation en arrière-plan, une requête à la fois et seulement quand rien d'autre n'attend :
  // les premières conversations, puis les dossiers principaux et les libellés (première visite instantanée).
  let warming = false;
  async function warm() {
    if (warming) return;
    warming = true;
    const idle = async () => { while (M.loading || M.threadLoading || inflight.size || M.folderFetch) await new Promise((r) => setTimeout(r, 250)); };
    try {
      await prefetchTop();
      const ids = (M.folders || []).filter((f) => ['inbox', 'sent', 'drafts', 'flagged', 'junk'].includes(f.role) || !f.role).map((f) => f.id).slice(0, 10);
      for (const id of ids) {
        if (ctx.route() !== 'mail' || document.hidden) break;
        const hit = M.cache.get(JSON.stringify({ folder: id, page: 0, q: '', cat: id === 'INBOX' ? M.cat : '' }));
        if (hit && Date.now() - hit.at < 300000) continue;
        await idle();
        await prefetchFolder(id);
      }
    } finally { warming = false; }
  }
  function markSeen(uid, row) {
    if (row && !row.seen) { row.seen = true; if (M.unread) { M.unread = Math.max(0, M.unread - 1); badge(); } }
    (M.list || []).filter((m) => row && row.thread && m.thread === row.thread).forEach((m) => { m.seen = true; });
    const f = folderById(M.listFolder || M.folder);
    if (f && f.unseen && row) { f.unseen = Math.max(0, f.unseen - 1); paintFolders(); }
  }
  async function openThread(uid, folder = M.listFolder || M.folder) {
    const seq = ++M.tseq;
    M.open = { folder, uid }; M.expanded = new Set();
    const row = (M.list || []).find((m) => m.uid === uid);
    const c = M.tcache.get(tkey(folder, uid));
    const show = (r) => {
      M.thread = r;
      const last = r.messages[r.messages.length - 1];
      if (last) M.expanded.add(last.uid);
      r.messages.filter((m) => !m.seen).forEach((m) => M.expanded.add(m.uid));
    };
    if (c && Date.now() - c.at < TTL) {
      show(c.r);
      M.threadLoading = false;
      const unseen = c.r.messages.filter((m) => !m.seen).map((m) => m.uid);
      if (unseen.length) { ctx.api('mail_action', { folder: c.r.folder, uids: unseen, op: 'read' }).catch(() => {}); c.r.messages.forEach((m) => { m.seen = true; }); }
      markSeen(uid, row);
      paintList(); paintReader();
      return;
    }
    // Pendant la lecture : en-tête du message tout de suite (objet, expéditeur, aperçu), le corps suit.
    M.thread = null; M.threadLoading = true; M.pending = row || null;
    paintList(); paintReader();
    try {
      const wasPeek = inflight.has(tkey(folder, uid));
      const r = await fetchThread(folder, uid, false);
      if (seq !== M.tseq) return;
      show(r);
      // Reprise d'une lecture anticipée (« peek ») : le marquage comme lu part à part.
      const unseen = r.messages.filter((m) => !m.seen).map((m) => m.uid);
      if (wasPeek && unseen.length) ctx.api('mail_action', { folder: r.folder, uids: unseen, op: 'read' }).catch(() => {});
      r.messages.forEach((m) => { m.seen = true; });
      markSeen(uid, row);
    } catch (e) {
      if (seq !== M.tseq) return;
      M.thread = { error: e.message, messages: [] };
    }
    M.threadLoading = false; M.pending = null;
    paintList(); paintReader();
  }
  M.tseq = 0;
  // Nouveaux mails : relève toutes les minutes (onglet visible) ; un nouveau mail fait pulser la pastille du menu « Mail ».
  function news(r) {
    if (!r) return;
    const fresh = M.uidnext > 0 && r.uidnext > M.uidnext ? r.news || [] : [];
    M.unread = r.unread;
    if (r.uidnext) { M.uidnext = r.uidnext; try { localStorage.setItem('cete.mail.uidnext', String(r.uidnext)); } catch { /* */ } }
    if (fresh.length) {
      M.pulse = true;
      const n = fresh[0];
      ctx.toast(fresh.length > 1 ? `${fresh.length} nouveaux mails, dont ${n.from.name || n.from.email} : ${n.subject || '(sans objet)'}` : `Nouveau mail de ${n.from.name || n.from.email} : ${n.subject || '(sans objet)'}`);
      const f = folderById('INBOX') || (M.folders || []).find((x) => x.role === 'inbox');
      if (f) { f.unseen = r.unread; paintFolders(); }
    }
    badge();
    return fresh.length;
  }
  async function pollUnread() {
    if (!conf().configured || document.hidden || M.polling) return;
    M.polling = true;
    try {
      const got = news(await ctx.api('mail_unread', { since: M.uidnext }));
      if (document.getElementById('dash-mail')) {
        if (got) { const h = M.cache.get(inboxKey()); if (h) h.at = 0; refreshPreview(); } else paintPart('#dash-mail', previewBody());
      }
      if (got && ctx.route() === 'mail' && !M.q && !M.clientFilter && M.page === 0 && folderRole(M.folder) === 'inbox') loadList(false, true);
    } catch { /* hors ligne : on réessaiera */ } finally { M.polling = false; }
  }
  setInterval(pollUnread, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollUnread(); });
  // Survol d'une ligne pendant 150 ms : la conversation est préparée.
  let hoverT = null;
  document.addEventListener('mouseover', (e) => {
    const b = e.target.closest?.('.mrow-main');
    if (!b) return;
    clearTimeout(hoverT);
    hoverT = setTimeout(() => prefetch(Number(b.dataset.id)), 80);
  });
  let hoverF = null;
  document.addEventListener('mouseover', (e) => {
    const b = e.target.closest?.('.mf[data-act="mail-folder"]');
    if (!b) return;
    clearTimeout(hoverF);
    hoverF = setTimeout(() => prefetchFolder(b.dataset.id), 120);
  });

  function badge() {
    const a = document.querySelector('.nav-item[href="#/mail"]');
    document.title = document.title.replace(/^\(\d+\+?\) /, '');
    if (M.unread) document.title = `(${M.unread > 99 ? '99+' : M.unread}) ${document.title}`;
    if (!a) return;
    let b = a.querySelector('.nav-count');
    if (!M.unread) { b?.remove(); return; }
    if (!b) { b = document.createElement('span'); b.className = 'nav-count'; a.append(b); }
    b.textContent = M.unread > 99 ? '99+' : String(M.unread);
    b.classList.toggle('pulse', !!M.pulse && ctx.route() !== 'mail');
    b.title = M.pulse ? 'Nouveau mail' : `${M.unread} non lu${M.unread > 1 ? 's' : ''}`;
  }

  // ---------- Rendu ----------
  // Dossiers Gmail masqués dans la colonne (toujours accessibles par la recherche).
  const HIDDEN_ROLES = ['flagged', 'important', 'all'];
  // Recherche dans les libellés : filtre à vue (chemin complet affiché pendant la recherche), sans redessiner la colonne.
  function filterLabels() {
    const box = document.querySelector('.mf-labels');
    if (!box) return;
    const t = fold(M.labelQ).trim();
    let n = 0;
    box.querySelectorAll('.mf').forEach((b) => {
      const f = folderById(b.dataset.id);
      const ok = !t || fold(f?.path).includes(t);
      b.hidden = !ok; n += ok;
      b.classList.toggle('flat', !!t);
      const label = b.querySelector('span');
      if (label && f) label.textContent = t ? f.path.split(f.delim).join(' › ') : f.name.split(f.delim).pop();
    });
    const none = box.querySelector('.mf-none'); if (none) none.hidden = n > 0;
  }
  document.addEventListener('input', (e) => { if (e.target.matches?.('[data-label-q]')) { M.labelQ = e.target.value; filterLabels(); } });
  function folderItem(f) {
    const on = !M.clientFilter && f.id === M.folder;
    const count = f.role === 'inbox' && M.gmail && M.unread != null ? M.unread : f.unseen;
    return `<button class="mf ${on ? 'on' : ''}" data-act="mail-folder" data-id="${esc(f.id)}" data-css="--d:${Math.min(f.depth || 0, 4)}" title="${esc(f.path)}">
      ${ic(I[ROLE_ICON[f.role]] || I.label)}<span>${esc(f.role ? f.name : f.name.split(f.delim).pop())}</span>${count && !['sent', 'drafts', 'trash', 'all'].includes(f.role) ? `<b>${count}</b>` : ''}</button>`;
  }
  function viewFolders() {
    if (!M.folders) return M.error && !M.list ? '' : '<p class="caption mf-wait">Chargement…</p>';
    const sys = M.folders.filter((f) => f.role && !HIDDEN_ROLES.includes(f.role)), labels = M.folders.filter((f) => !f.role);
    return `${sys.map(folderItem).join('')}
      <div class="mf-hrow"><p class="overline mf-h">Libellés</p><button class="icon-btn mf-add" data-act="mail-label-new" aria-label="Créer un libellé" title="Créer un libellé">${ctx.icon('plus')}</button></div>
      ${labels.length ? `${labels.length > 3 ? `<label class="mf-search">${ctx.icon('search')}<input type="search" placeholder="Rechercher" aria-label="Rechercher un libellé" value="${esc(M.labelQ || '')}" data-label-q></label>` : ''}
        <div class="mf-labels">${labels.map((f) => folderItem(f)).join('')}<p class="caption mf-none" hidden>Aucun libellé trouvé.</p></div>` : ''}`;
  }

  // Conversations : sur Gmail, un seul rang par fil dans la page affichée.
  function grouped() {
    const out = [], seen = new Map();
    for (const m of M.list || []) {
      if (M.gmail && m.thread && seen.has(m.thread)) {
        const g = seen.get(m.thread);
        g.count++; g.uids.push(m.uid); if (!m.seen) g.seen = false;
        if (!g.names.includes(who(m.from))) g.names.push(who(m.from));
        continue;
      }
      const g = { ...m, count: 1, uids: [m.uid], names: [who(m.from)] };
      out.push(g);
      if (m.thread) seen.set(m.thread, g);
    }
    return out;
  }
  function row(g) {
    const sentBox = ['sent', 'drafts'].includes(folderRole(M.listFolder || M.folder));
    const c = clientOf(people(g));
    const isOpen = M.open && M.open.uid === g.uid && M.open.folder === (M.listFolder || M.folder);
    const checked = g.uids.every((u) => M.checked.has(u));
    const labels = (g.labels || []).filter((l) => !SYS_LABELS.test(l) && l !== M.folder).slice(0, 2);
    const fromLine = sentBox ? `À : ${esc((g.to || []).map(who).join(', ') || '(aucun destinataire)')}` : esc(g.names.slice(0, 3).join(', '));
    return `<div class="mrow ${g.seen ? '' : 'unread'} ${isOpen ? 'is-open' : ''} ${checked ? 'is-checked' : ''}" data-uid="${g.uid}">
      <button class="check" role="checkbox" aria-checked="${checked}" aria-label="Sélectionner" data-act="mail-check" data-id="${g.uid}">${ctx.icon('check')}</button>
      <button class="mrow-main" data-act="mail-open" data-id="${g.uid}">
        ${personAvatar(sentBox ? g.to?.[0] : g.from, c)}
        <span class="mrow-body">
          <span class="mrow-top"><span class="mrow-from">${fromLine}${g.count > 1 ? ` <em>${g.count}</em>` : ''}</span><span class="mrow-date">${g.attach ? ic(I.clip) : ''}${esc(when(g.date))}</span></span>
          <span class="mrow-subj">${esc(g.subject || '(sans objet)')}</span>
          ${g.snippet ? `<span class="mrow-snip">${esc(g.snippet)}</span>` : ''}
          ${c || labels.length ? `<span class="mrow-tags">${c ? `<span class="badge info">${esc(c.name)}</span>` : ''}${labels.map((l) => `<span class="badge">${esc(labelName(l))}</span>`).join('')}</span>` : ''}
        </span>
      </button>
      <span class="mrow-acts"><button class="mtog" data-act="mail-toggle-read" data-id="${g.uid}" aria-label="${g.seen ? 'Marquer comme non lu' : 'Marquer comme lu'}" title="${g.seen ? 'Marquer comme non lu' : 'Marquer comme lu'}">${ic(g.seen ? I.unread : I.read)}</button>
      <button class="mstar ${g.flagged ? 'on' : ''}" data-act="mail-star" data-id="${g.uid}" aria-pressed="${g.flagged}" aria-label="${g.flagged ? 'Retirer le suivi' : 'Suivre'}" title="${g.flagged ? 'Suivi' : 'Suivre'}">${ic(I.star)}</button></span>
    </div>`;
  }
  function listHead() {
    const f = folderById(M.folder);
    const c = M.clientFilter ? ctx.clientById(M.clientFilter) : null;
    const title = c ? `Échanges avec ${c.name}` : M.q ? `Recherche` : f?.name || M.folder;
    const nSel = M.checked.size;
    const allSel = (M.list || []).length > 0 && M.list.every((m) => M.checked.has(m.uid));
    const bulk = nSel ? `<div class="mbulk"><button class="check" role="checkbox" aria-checked="${allSel}" data-act="mail-check-all" aria-label="${allSel ? 'Tout désélectionner' : 'Tout sélectionner'}" title="${allSel ? 'Tout désélectionner' : 'Tout sélectionner'}">${ctx.icon('check')}</button>
        <span class="label-s">${nSel} sélectionné${nSel > 1 ? 's' : ''}</span><button class="aside" data-act="mail-check-all">${allSel ? 'Tout désélectionner' : 'Tout sélectionner'}</button>
        ${tool('archive', 'Archiver', 'mail-bulk', 'archive')}${tool('trash', 'Corbeille', 'mail-bulk', 'trash')}${tool('move', 'Déplacer vers…', 'mail-bulk-move')}${tool('unread', 'Marquer non lu', 'mail-bulk', 'unread')}
        <button class="icon-btn" data-act="mail-bulk" data-id="read" title="Marquer lu" aria-label="Marquer lu">${ctx.icon('check')}</button></div>` : '';
    // Écrans étroits : la colonne des dossiers devient une liste déroulante.
    const pick = M.folders ? `<select class="input mfolder-select" data-mail-folder aria-label="Dossier">${M.folders.filter((x) => !HIDDEN_ROLES.includes(x.role)).map((x) => `<option value="f:${esc(x.id)}" ${!M.clientFilter && x.id === M.folder ? 'selected' : ''}>${esc(x.name)}${x.unseen && x.role !== 'sent' ? ` (${x.unseen})` : ''}</option>`).join('')}</select>` : '';
    return `<div class="mlist-head">${pick}<div class="mlist-title"><h2 class="h-s">${esc(title)}</h2>
        <span class="caption">${M.loading ? 'Chargement…' : `${M.total} message${M.total > 1 ? 's' : ''}${M.q ? ` pour « ${esc(M.q)} »` : ''}`}</span>
        ${M.q || c ? `<button class="aside" data-act="mail-clear">Effacer</button>` : ''}
        <button class="icon-btn" data-act="mail-refresh" aria-label="Actualiser" title="Actualiser">${ctx.icon('refresh')}</button></div>
      ${bulk}</div>`;
  }
  function viewList() {
    if (M.error && !M.list) return `${listHead()}<div class="mlist-scroll">${errorBox(M.error)}</div>`;
    const rows = grouped();
    return `${listHead()}<div class="mlist-scroll">${rows.map(row).join('') || (M.loading || !M.list ? '<p class="empty">Chargement…</p>' : ctx.empty(M.q || M.clientFilter ? 'Aucun message trouvé.' : 'Aucun message ici.'))}
      ${M.more && !M.loading ? '<button class="kadd more" data-act="mail-more">Messages plus anciens</button>' : ''}</div>`;
  }
  function errorBox(msg) {
    return `<div class="merr"><p class="label-m">Lecture de la boîte impossible</p><p class="caption">${esc(msg)}</p>
      <div class="acts-row"><button class="btn secondary small" data-act="mail-retry">Réessayer</button><a class="btn ghost small" href="#/configuration" data-act="mail-goconf">Configuration</a></div></div>`;
  }
  const tool = (i, label, act, id = '') => `<button class="icon-btn" data-act="${act}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}">${ic(I[i])}</button>`;
  function addrLine(label, list) {
    return list && list.length ? `<span>${label} ${list.map((a) => `<span title="${esc(a.email)}">${esc(who(a))}</span>`).join(', ')}</span>` : '';
  }
  function message(m, i, all) {
    const multi = all.length > 1;
    const open = !multi || M.expanded.has(m.uid);
    const f = M.thread.folder;
    const atts = m.attachments.map((a) => {
      const viewable = /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(a.type);
      return `<span class="matt">${ic(a.type.startsWith('image/') ? I.img : I.clip)}<a href="${esc(viewUrl({ f, u: m.uid, part: a.part, dl: viewable ? '' : 1 }))}" ${viewable ? 'target="_blank" rel="noopener"' : 'download'} title="${viewable ? 'Ouvrir' : 'Télécharger'} ${esc(a.name)}">${esc(a.name)}</a><span class="caption">${size(a.size)}</span>
        <a class="icon-btn" href="${esc(viewUrl({ f, u: m.uid, part: a.part, dl: 1 }))}" download aria-label="Télécharger ${esc(a.name)}" title="Télécharger">${ctx.icon('download')}</a></span>`;
    }).join('');
    const src = viewUrl({ f, u: m.uid });
    const nAtt = m.attachments.length;
    return `<article class="mmsg ${open ? '' : 'closed'}" data-uid="${m.uid}">
      <header class="mmsg-head"><button class="mmsg-fold" data-act="mail-fold" data-id="${m.uid}" aria-expanded="${open}" ${multi ? '' : 'disabled'}>${personAvatar(m.from, clientOf([m.from]))}
        <span class="stack"><span class="label-m">${esc(m.from.name || m.from.email)} <span class="caption mmsg-addr">${m.from.name ? '&lt;' + esc(m.from.email) + '&gt;' : ''}</span></span>
          <span class="caption mmsg-to">${addrLine('À', m.to)}${addrLine('Cc', m.cc)}</span>
          <span class="caption mmsg-sum">${nAtt ? `${nAtt} pièce${nAtt > 1 ? 's' : ''} jointe${nAtt > 1 ? 's' : ''}` : ''}</span></span></button>
        <span class="caption mmsg-date">${esc(when(m.date, true))}</span>
        <span class="mmsg-tools">${m.hasBody ? tool('contrast', 'Affichage d\'origine (fond clair)', 'mail-orig', m.uid).replace('<button ', `<button aria-pressed="${M.orig.has(m.uid)}" `) : ''}${tool('reply', 'Répondre', 'mail-reply', m.uid)}${tool('forward', 'Transférer', 'mail-forward', m.uid)}</span></header>
      <div class="mmsg-content">
      ${m.hasBody ? `<div class="mmsg-frame"><iframe title="Message de ${esc(who(m.from))}" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" ${open ? 'src' : 'data-src'}="${esc(src)}" data-uid="${m.uid}"></iframe></div>
        <div class="mmsg-bar"><button class="mq" data-act="mail-quote" data-id="${m.uid}" hidden title="Afficher le message cité" aria-label="Afficher le message cité">${ic(I.more)}</button></div>` : ''}
      ${atts ? `<div class="matts">${atts}</div>` : ''}
      ${m.unsubscribe && i === all.length - 1 ? `<p class="caption munsub"><a href="${esc(m.unsubscribe)}" target="_blank" rel="noopener noreferrer">Se désabonner</a></p>` : ''}
      </div>
    </article>`;
  }
  function pendingReader() {
    const m = M.pending;
    if (!m) return '<p class="empty">Ouverture du message…</p>';
    return `<div class="mread-tools">${tool('back', 'Retour à la liste', 'mail-close')}<span class="spacer"></span></div>
      <div class="mread-scroll" aria-busy="true"><div class="mread-head"><h2 class="h-m">${esc(m.subject || '(sans objet)')}</h2></div>
        <article class="mmsg mpending"><header class="mmsg-head"><span class="mmsg-fold">${personAvatar(m.from, clientOf([m.from]))}
          <span class="stack"><span class="label-m">${esc(m.from.name || m.from.email)}</span><span class="caption mmsg-to">${addrLine('À', m.to)}</span></span></span>
          <span class="caption mmsg-date">${esc(when(m.date, true))}</span></header>
          <div class="mmsg-content"><p class="mpending-snip">${esc(m.snippet || '')}</p><div class="mpending-bar"></div></div></article></div>`;
  }
  function viewReader() {
    if (!M.open) {
      return `<div class="mread-empty">${ic(I.inbox)}<p class="h-s">Aucun message ouvert</p><p class="caption">Choisis un message dans la liste, ou écris-en un nouveau.</p>
        <button class="btn secondary small" data-act="mail-compose">${ctx.icon('plus')}Nouveau message</button></div>`;
    }
    if (M.threadLoading || !M.thread) return pendingReader();
    if (M.thread.error) return `<div class="mread-tools">${tool('back', 'Retour à la liste', 'mail-close')}</div>${errorBox(M.thread.error)}`;
    const msgs = M.thread.messages;
    if (!msgs.length) return `<div class="mread-tools">${tool('back', 'Retour à la liste', 'mail-close')}</div>${ctx.empty('Message introuvable (déplacé ou supprimé).')}`;
    const last = msgs[msgs.length - 1];
    const c = clientOf(msgs.flatMap(people));
    const role = folderRole(M.open.folder);
    const labels = (M.thread.labels || []).filter((l) => !SYS_LABELS.test(l));
    const inInbox = (M.thread.labels || []).includes('\\Inbox') || (!M.gmail && role === 'inbox');
    const starred = msgs.some((m) => m.flagged);
    const userLabels = (M.folders || []).filter((f) => !f.role);
    return `<div class="mread-tools">${tool('back', 'Retour à la liste', 'mail-close')}
        ${role === 'trash' || role === 'junk' ? tool('inbox', 'Remettre dans la boîte de réception', 'mail-act', 'inbox') + tool('trash', 'Supprimer définitivement', 'mail-act', 'delete')
          : `${inInbox || role === 'inbox' ? tool('archive', 'Archiver (e)', 'mail-act', 'archive') : tool('inbox', 'Remettre dans la boîte de réception', 'mail-act', 'inbox')}${tool('junk', 'Signaler comme spam', 'mail-act', 'spam')}${tool('trash', 'Supprimer (#)', 'mail-act', 'trash')}`}
        ${tool('unread', 'Marquer comme non lu', 'mail-act', 'unread')}
        <button class="icon-btn mstar ${starred ? 'on' : ''}" data-act="mail-act" data-id="${starred ? 'unstar' : 'star'}" aria-pressed="${starred}" title="${starred ? 'Retirer le suivi' : 'Suivre'}" aria-label="${starred ? 'Retirer le suivi' : 'Suivre'}">${ic(I.star)}</button>
        ${userLabels.length ? `<select class="input mlabel" data-mail-label aria-label="Ajouter un libellé"><option value="">Libellé…</option>${userLabels.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select>` : ''}
        <span class="spacer"></span>
        <button class="btn secondary small" data-act="mail-task">${ic(I.task)}Créer une tâche</button></div>
      <div class="mread-scroll">
        <div class="mread-head"><h2 class="h-m">${esc(last.subject || msgs[0].subject || '(sans objet)')}</h2>
          <div class="mread-chips">${c ? `<a class="mchip" href="#/clients" data-act="mail-goclient" data-id="${c.id}" title="Ouvrir la fiche client">${ctx.avatar(c, 'xs')}<span>${esc(c.name)}</span></a><button class="aside" data-act="mail-client" data-id="${c.id}">Tous les échanges</button>`
            : `<button class="mchip ghost" data-act="mail-link">${ic(I.link)}<span>Relier à un client</span></button>`}
            ${labels.map((l) => `<span class="badge">${esc(labelName(l))}<button class="mx" data-act="mail-unlabel" data-id="${esc(l)}" aria-label="Retirer le libellé ${esc(labelName(l))}">×</button></span>`).join('')}</div></div>
        ${message(last, msgs.length - 1, msgs)}
        <div class="mread-reply"><button class="btn secondary small" data-act="mail-reply" data-id="${last.uid}">${ic(I.reply)}Répondre</button>
          ${(last.to || []).length + (last.cc || []).length > 1 ? `<button class="btn secondary small" data-act="mail-replyall" data-id="${last.uid}">${ic(I.replyAll)}Répondre à tous</button>` : ''}
          <button class="btn secondary small" data-act="mail-forward" data-id="${last.uid}">${ic(I.forward)}Transférer</button></div>
        ${msgs.slice(0, -1).reverse().map((m) => message(m, msgs.indexOf(m), msgs)).join('')}
      </div>`;
  }

  function view() {
    hashParams();
    const c = conf();
    if (!c.configured) {
      return ctx.topbar('Mail', 'Boîte Gmail de Cété Studio') + `<section class="card msetup"><div class="mread-empty">${ic(I.inbox)}<p class="h-m">Connecte ta boîte Gmail</p>
        <p class="caption">Un mot de passe d'application Google suffit (lecture en IMAP, envoi en SMTP). Les mails restent dans Gmail.</p>
        <a class="btn" href="#/configuration" data-act="mail-goconf">Configurer la messagerie</a></div></section>`;
    }
    M.pulse = false;
    loadStore();
    const stored = M.folders && !M.booted;
    if (stored) { M.booted = true; const hit = M.cache.get(listKey()); if (hit && !M.list) applyList(hit, false); boot(); }
    else if (!M.folders && !M.loading && !M.error) { M.booted = true; boot(); }
    else if (!M.list && !M.loading && !M.error) loadList();
    const acts = `<form class="msearch" data-mail-search role="search"><span class="msearch-ic">${ctx.icon('search')}</span><input class="input" name="q" value="${esc(M.q)}" placeholder="${M.gmail ? 'Rechercher (syntaxe Gmail : from:, has:attachment…)' : 'Rechercher dans les mails'}" aria-label="Rechercher dans les mails"></form>
      <button class="btn" data-act="mail-compose">${ctx.icon('plus')}Nouveau message</button>`;
    return `${ctx.topbar('Mail', c.email, acts)}
      <div class="mail ${M.open ? 'reading' : ''}">
        <nav class="card mfolders" aria-label="Dossiers">${viewFolders()}</nav>
        <section class="card mlist" aria-label="Messages">${viewList()}</section>
        <section class="card mread" aria-label="Lecture">${viewReader()}</section>
      </div>`;
  }

  // Mises à jour partielles : la page n'est pas redessinée en entier (les cadres des messages ne se rechargent pas).
  const onPage = () => ctx.route() === 'mail' && document.querySelector('.mail');
  function paintPart(sel, html) {
    const el = document.querySelector(sel);
    if (!el) return null;
    el.innerHTML = html;
    ctx.applyDynamicStyles(el);
    return el;
  }
  function paintFolders() {
    if (!onPage()) return;
    const had = document.activeElement?.matches?.('[data-label-q]');
    paintPart('.mfolders', viewFolders());
    filterLabels();
    if (had) { const q = document.querySelector('[data-label-q]'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }
  }
  function paintList() {
    if (!onPage()) return;
    const sc = document.querySelector('.mlist-scroll')?.scrollTop || 0;
    paintPart('.mlist', viewList());
    const s = document.querySelector('.mlist-scroll'); if (s) s.scrollTop = sc;
    document.querySelector('.mail')?.classList.toggle('reading', !!M.open);
  }
  function paintReader() {
    if (!onPage()) return;
    const el = paintPart('.mread', viewReader());
    document.querySelector('.mail')?.classList.toggle('reading', !!M.open);
    if (el) wireFrames(el);
  }
  function paint() { if (onPage()) { paintFolders(); paintList(); paintReader(); } }

  // ---------- Cadres des messages : hauteur au contenu, couleurs du Dashboard, liens, citations repliées ----------
  function wireFrames(root) { root.querySelectorAll('iframe[data-uid]').forEach(watchFrame); }
  // Le cadre est préparé dès que le texte du message est là, sans attendre ses images (un relais d'image lent
  // retardait l'événement « load » : le message restait dans une petite fenêtre).
  function watchFrame(fr) {
    if (fr._watch) return;
    const seen = new WeakSet();
    const ready = () => {
      let doc;
      try { doc = fr.contentDocument; } catch { fr.classList.add('ready'); return true; }
      if (!doc || !doc.body || doc.URL === 'about:blank' || doc.readyState === 'loading') return false;
      if (!seen.has(doc)) { seen.add(doc); try { setupDoc(fr, doc); } catch { /* affichage tel quel */ } fr.classList.add('ready'); }
      return true;
    };
    fr._watch = () => { if (fr.isConnected && fr.hasAttribute('src') && !ready()) setTimeout(fr._watch, 40); };
    fr.addEventListener('load', () => { ready(); fr.classList.add('ready'); fr._fit?.(); });
    fr._watch();
  }
  function setupDoc(fr, doc) {
    const wrap = fr.parentElement, art = fr.closest('.mmsg'), uid = Number(fr.dataset.uid);
    // Hauteur mesurée cadre réduit à zéro (les hauteurs en % ou en vh du message ne faussent pas la mesure) ;
    // l'enveloppe garde sa hauteur pendant la mesure pour ne pas faire sauter le défilement.
    const fit = () => {
      if (!fr.isConnected || !fr.offsetParent) return;
      wrap.style.minHeight = fr.offsetHeight + 'px';
      fr.style.height = '0px';
      const h = Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight, 40);
      fr.style.height = Math.ceil(h) + 'px';
      wrap.style.minHeight = '';
    };
    fr._fit = fit;
    const orig = M.orig.has(uid);
    doc.documentElement.classList.toggle('orig', orig);
    wrap.classList.toggle('orig', orig);
    if (!orig) themeDoc(doc);
    themeImages(doc);
    fit();
    doc.querySelectorAll('img').forEach((im) => { if (!im.complete) { im.addEventListener('load', fit); im.addEventListener('error', fit); } });
    try { new ResizeObserver(fit).observe(doc.body); } catch { setTimeout(fit, 600); }
    doc.fonts?.ready?.then(fit).catch(() => {});
    const hasQuote = doc.querySelector('.gmail_quote, .gmail_extra, blockquote[type=cite], .q, #divRplyFwdMsg, .yahoo_quoted');
    const q = art?.querySelector('.mq'); if (q) q.hidden = !hasQuote;
    doc.addEventListener('click', (e) => {
      // Liens web : ouverts depuis la page (nouvel onglet du navigateur), y compris dans l'application installée.
      const w = e.target.closest('a[href^="http://"], a[href^="https://"]');
      if (w) { e.preventDefault(); window.open(w.href, '_blank', 'noopener,noreferrer'); return; }
      const a = e.target.closest('a[href^="mailto:"]');
      if (!a) return;
      e.preventDefault();
      const u = new URL(a.getAttribute('href'));
      compose({ to: decodeURIComponent(u.pathname), subject: u.searchParams.get('subject') || '' });
    });
  }

  // Couleurs du message adaptées au thème sombre : fonds clairs → transparents ou assombris, textes et filets sombres
  // → éclaircis ; les fonds déjà sombres ou colorés (boutons, bandeaux) et les photos ne changent pas.
  const rgbaOf = (v) => {
    const m = /^rgba?\(([^)]+)\)$/.exec(v || '');
    if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    return p.length >= 3 && p.every((n) => !Number.isNaN(n)) ? [p[0], p[1], p[2], p[3] ?? 1] : null;
  };
  const hslOf = ([r, g, b]) => {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, Math.min(1, s), l];
  };
  const hsla = (h, s, l, a) => `hsla(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%, ${+a.toFixed(3)})`;
  const veil = (a) => `rgba(238, 238, 246, ${+a.toFixed(3)})`;
  function darkText(c) {
    const [h, s, l] = hslOf(c);
    return c[3] === 0 || l >= 0.62 ? null : hsla(h, Math.min(s, 0.85), 0.93 - l * 0.5, c[3]);
  }
  function darkFill(c) {
    if (c[3] === 0) return null;
    const [h, s, l] = hslOf(c);
    if (l <= 0.5 || (s >= 0.45 && l <= 0.62)) return null; // sombre, ou couleur vive (bouton, bandeau) : gardé
    return s < 0.2 || l > 0.97 ? veil(Math.min(0.22, (1 - l) * 0.5) * c[3]) : hsla(h, s * 0.55, 0.13 + (1 - l) * 0.4, c[3]);
  }
  function darkLine(c) {
    if (c[3] === 0) return null;
    const [, s, l] = hslOf(c);
    if (l > 0.5 && s < 0.25) return veil(0.16 * c[3]);
    return darkText(c);
  }
  const SIDES = ['top', 'right', 'bottom', 'left'];
  function themeDoc(doc) {
    const view = doc.defaultView;
    const jobs = [];
    let left = 9000;
    // « bright » : l'élément est posé sur un fond vif ou clair conservé ; son texte sombre reste alors tel quel.
    const walk = (el, bright) => {
      if (left-- <= 0) return;
      const cs = view.getComputedStyle(el), set = [];
      let c = rgbaOf(cs.backgroundColor), n = c && darkFill(c);
      if (n) { set.push(['background-color', n]); if (c[3] > 0.5) bright = false; }
      else if (c && c[3] > 0.5) bright = hslOf(c)[2] > 0.45;
      c = rgbaOf(cs.color); n = !bright && c && darkText(c);
      if (n) set.push(['color', n]);
      for (const side of SIDES) {
        if (cs.getPropertyValue(`border-${side}-style`) === 'none' || !parseFloat(cs.getPropertyValue(`border-${side}-width`))) continue;
        c = rgbaOf(cs.getPropertyValue(`border-${side}-color`)); n = !bright && c && darkLine(c);
        if (n) set.push([`border-${side}-color`, n]);
      }
      if (set.length) jobs.push([el, set]);
      for (const k of el.children) walk(k, bright);
    };
    walk(doc.documentElement, false);
    const undo = [];
    for (const [el, set] of jobs) for (const [p, v] of set) {
      undo.push([el, p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
      el.style.setProperty(p, v, 'important');
    }
    doc._undo = undo;
  }
  function unthemeDoc(doc) {
    for (const [el, p, v, prio] of doc._undo || []) { if (v) el.style.setProperty(p, v, prio); else el.style.removeProperty(p); }
    doc._undo = null;
  }
  // Logos et pictos sombres sur fond transparent (signature…) : inversés pour rester lisibles sur le fond sombre.
  function themeImages(doc) {
    [...doc.images].slice(0, 80).forEach((im) => {
      const run = () => {
        try {
          const w = im.naturalWidth, h = im.naturalHeight;
          if (!w || !h) return;
          const k = Math.min(1, 64 / Math.max(w, h)), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
          const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
          const g = cv.getContext('2d', { willReadFrequently: true });
          g.drawImage(im, 0, 0, cw, ch);
          const d = g.getImageData(0, 0, cw, ch).data;
          let clear = 0, weight = 0, lum = 0;
          for (let i = 0; i < d.length; i += 4) {
            const a = d[i + 3] / 255;
            if (a < 0.15) { clear++; continue; }
            weight += a; lum += a * (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
          }
          if (clear / (cw * ch) > 0.15 && weight && lum / weight < 0.3) im.classList.add('cete-inv');
        } catch { /* image illisible : laissée telle quelle */ }
      };
      if (im.complete) run(); else im.addEventListener('load', run, { once: true });
    });
  }
  function toggleOrig(id) {
    const uid = Number(id), fr = document.querySelector(`iframe[data-uid="${uid}"]`);
    const on = !M.orig.has(uid);
    if (on) M.orig.add(uid); else M.orig.delete(uid);
    document.querySelector(`[data-act="mail-orig"][data-id="${uid}"]`)?.setAttribute('aria-pressed', String(on));
    let doc;
    try { doc = fr?.contentDocument; } catch { return; }
    if (!doc?.body || doc.URL === 'about:blank') return;
    doc.documentElement.classList.toggle('orig', on);
    fr.parentElement.classList.toggle('orig', on);
    if (on) unthemeDoc(doc); else themeDoc(doc);
    fr._fit?.();
  }

  // ---------- Aperçu de la boîte de réception (Dashboard) ----------
  const inboxKey = () => JSON.stringify({ folder: 'INBOX', page: 0, q: '', cat: M.cat });
  function previewBody(n = 6) {
    const hit = M.cache.get(inboxKey());
    const head = `<div class="card-head"><h2 class="h-s">Boîte de réception</h2><a class="aside" href="#/mail">${M.unread ? `${M.unread} non lu${M.unread > 1 ? 's' : ''} · ` : ''}Ouvrir Mail</a></div>`;
    if (!hit) return head + `<p class="empty">${M.previewError ? esc(M.previewError) : 'Chargement des derniers mails…'}</p>`;
    const rows = [], threads = new Set();
    for (const m of hit.messages || []) {
      if (m.thread && threads.has(m.thread)) continue;
      if (m.thread) threads.add(m.thread);
      rows.push(m);
      if (rows.length >= n) break;
    }
    if (!rows.length) return head + ctx.empty('Boîte de réception vide.');
    return head + rows.map((m) => {
      const c = clientOf(people(m));
      return `<a class="list-row dmail ${m.seen ? '' : 'unread'}" href="#/mail?open=${m.uid}">${personAvatar(m.from, c)}
        <span class="stack"><span class="dmail-top"><span class="label-m">${esc(who(m.from) || '(expéditeur inconnu)')}</span><span class="caption">${esc(when(m.date))}</span></span>
        <span class="dmail-subj">${esc(m.subject || '(sans objet)')}</span>${m.snippet ? `<span class="caption dmail-snip">${esc(m.snippet)}</span>` : ''}</span></a>`;
    }).join('');
  }
  // Relecture si la copie a plus d'une minute ; l'aperçu se redessine seul, sans recharger la page.
  function refreshPreview() {
    const key = inboxKey(), hit = M.cache.get(key);
    if ((hit && Date.now() - hit.at <= 60000) || M.previewing) return;
    M.previewing = true; M.previewError = '';
    ctx.api('mail_list', { folder: 'INBOX', page: 0, q: '', cat: M.cat, snippets: false })
      .then((r) => { setCache(key, r); }, (e) => { M.previewError = e.message; })
      .finally(() => { M.previewing = false; if (ctx.route() === 'dashboard') paintPart('#dash-mail', previewBody()); });
  }
  function preview() {
    if (!conf().configured) {
      return `<section class="card grow dmailbox"><div class="card-head"><h2 class="h-s">Boîte de réception</h2></div><p class="empty">Connecte la boîte Gmail pour voir les derniers mails ici.</p>
        <div><a class="btn secondary small" href="#/configuration" data-act="mail-goconf">Configurer la messagerie</a></div></section>`;
    }
    loadStore();
    refreshPreview();
    return `<section class="card grow dmailbox" id="dash-mail" aria-label="Boîte de réception">${previewBody()}</section>`;
  }

  function hashParams() {
    const m = /\?(.*)$/.exec(location.hash);
    if (!m) return;
    const p = new URLSearchParams(m[1]);
    history.replaceState(null, '', '#/mail');
    if (p.get('client')) { M.clientFilter = Number(p.get('client')); M.q = ''; M.list = null; M.open = null; }
    if (p.get('to')) setTimeout(() => compose({ to: p.get('to') }), 0);
    // Depuis l'aperçu du Dashboard : boîte de réception, message ouvert.
    if (p.get('open')) {
      const uid = Number(p.get('open'));
      M.folder = 'INBOX'; M.clientFilter = 0; M.q = ''; M.page = 0; M.list = null; M.open = { folder: 'INBOX', uid };
      setTimeout(() => openThread(uid, 'INBOX'), 0);
    }
  }

  // ---------- Rédaction ----------
  function addressBook() {
    const D = ctx.D(), seen = new Map();
    const add = (name, email) => { if (email && !seen.has(email.toLowerCase())) seen.set(email.toLowerCase(), name ? `${name} <${email}>` : email); };
    D.clients.forEach((c) => add(c.contact || c.name, c.email));
    (D.contacts || []).forEach((x) => add(x.name, x.email));
    (M.list || []).forEach((m) => [m.from, ...(m.to || [])].forEach((a) => a && a.email.toLowerCase() !== me() && add(a.name, a.email)));
    return [...seen.values()];
  }
  // Rédaction mise en forme : le contenu est du HTML simple (gras, italique, titre), nettoyé par le serveur à l'envoi.
  const lines = (t) => esc(t).replace(/\n/g, '<br>');
  const reSubject = (s, p) => (p === 're' ? (/^re\s*:/i.test(s || '') ? s : `Re: ${s || ''}`) : (/^(tr|fwd?)\s*:/i.test(s || '') ? s : `Tr: ${s || ''}`));
  function quoteBlock(m, text) {
    const head = `Le ${new Date(m.date).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}, ${full(m.from)} a écrit :`;
    return `<div><br></div><div>${esc(head)}</div><blockquote>${lines(text)}</blockquote>`;
  }
  function fwdBlock(m, text) {
    return `<div><br></div><div>---------- Message transféré ----------<br>De : ${esc(full(m.from))}<br>Date : ${esc(when(m.date, true))}<br>Objet : ${esc(m.subject)}<br>À : ${esc((m.to || []).map(full).join(', '))}${(m.cc || []).length ? `<br>Cc : ${esc(m.cc.map(full).join(', '))}` : ''}</div><div><br></div><div>${lines(text)}</div>`;
  }
  function startReply(uid, mode) {
    const m = M.thread.messages.find((x) => x.uid === Number(uid));
    if (!m) return;
    const src = { folder: M.thread.folder, uid: m.uid };
    if (mode === 'forward') {
      compose({ subject: reSubject(m.subject, 'tr'), forward: { ...src, attachments: m.attachments }, quoteOf: m, mode });
      return;
    }
    const mine = m.from.email.toLowerCase() === me();
    const primary = mine ? (m.to || []) : (m.replyTo?.length ? m.replyTo : [m.from]);
    let cc = [];
    if (mode === 'all') {
      const skip = new Set([me(), ...primary.map((a) => a.email.toLowerCase())]);
      cc = [...(mine ? [] : m.to || []), ...(m.cc || [])].filter((a) => { const k = a.email.toLowerCase(); if (skip.has(k)) return false; skip.add(k); return true; });
    }
    compose({ to: primary.map(full).join(', '), cc: cc.map(full).join(', '), subject: reSubject(m.subject, 're'), reply: src, quoteOf: m, mode });
  }
  // Prénom du destinataire : nom affiché dans l'adresse, sinon contact ou contact de facturation de la base clients.
  function firstName(addr) {
    const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(addr);
    let name = m ? m[1].trim() : '';
    const email = (m ? m[2] : addr).trim().toLowerCase();
    if (!name && email.includes('@')) {
      const D = ctx.D();
      name = (D.contacts || []).find((x) => (x.email || '').toLowerCase() === email)?.name
        || D.clients.find((c) => (c.email || '').toLowerCase() === email)?.contact || '';
    }
    if (!name || /@|no-?reply|ne-?pas-?r|info|contact|bonjour|hello|service|support|team|équipe/i.test(name)) return '';
    const w = name.replace(/^(m\.|mme|mlle|monsieur|madame|dr)\s+/i, '').split(/\s+/)[0];
    return w.length > 1 ? w.charAt(0).toUpperCase() + w.slice(1) : '';
  }
  // « Bonjour Prénom, » au premier message que j'envoie à la personne dans la journée, « Prénom, » ensuite.
  const rcptList = (to) => String(to).split(/[,;](?=(?:[^"]*"[^"]*")*[^"]*$)/).map((x) => x.trim()).filter(Boolean);
  const rcptEmail = (addr) => { const m = /<([^>]+)>\s*$/.exec(addr); const e = (m ? m[1] : addr).trim().toLowerCase(); return /^[^\s@"(){}<>]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(e) ? e : ''; };
  function greeting(to, again = false) {
    const list = rcptList(to);
    if (list.length > 1) return 'Bonjour à tous,';
    const n = list.length ? firstName(list[0]) : '';
    return n ? (again ? `${n},` : `Bonjour ${n},`) : 'Bonjour,';
  }
  const WROTE = new Map(); // adresse → { day, p: Promise<bool> }
  const today = () => new Date().toDateString();
  function wroteToday(email) {
    if (!email || email === me()) return Promise.resolve(false);
    const hit = WROTE.get(email);
    if (hit && hit.day === today() && (hit.sure || Date.now() - hit.at < 120000)) return hit.p;
    const p = ctx.api('mail_wrote_today', { addr: email }).then((r) => !!r.again, () => false);
    WROTE.set(email, { day: today(), at: Date.now(), p });
    p.then((again) => { const h = WROTE.get(email); if (h && h.p === p && again) h.sure = true; });
    return p;
  }
  const markWrote = (to) => rcptList(to).map(rcptEmail).filter(Boolean).forEach((e) => WROTE.set(e, { day: today(), at: Date.now(), sure: true, p: Promise.resolve(true) }));
  let draftOpen = false;
  function compose(o = {}) {
    if (draftOpen && !confirm('Un message est en cours de rédaction. Le remplacer ?')) return;
    draftOpen = true;
    const root = document.getElementById('modal-root');
    const book = addressBook();
    const fwdAtt = o.forward?.attachments || [];
    const title = o.mode === 'forward' ? 'Transférer' : o.reply ? (o.mode === 'all' ? 'Répondre à tous' : 'Répondre') : 'Nouveau message';
    root.innerHTML = `<div class="modal-back"><form class="card modal mcompose" role="dialog" aria-modal="true" aria-label="${esc(title)}" novalidate>
      <div class="card-head"><h2 class="h-m">${esc(title)}</h2><span class="caption">De : ${esc(conf().name ? `${conf().name} <${conf().email}>` : conf().email)}</span></div>
      <datalist id="mail-book">${book.map((b) => `<option value="${esc(b)}">`).join('')}</datalist>
      <label class="mfield"><span>À</span><input class="input" name="to" list="mail-book" value="${esc(o.to || '')}" autocomplete="off">
        <button type="button" class="aside" data-ccbcc ${o.cc ? 'hidden' : ''}>Cc / Cci</button></label>
      <label class="mfield" ${o.cc ? '' : 'hidden'} data-cc><span>Cc</span><input class="input" name="cc" list="mail-book" value="${esc(o.cc || '')}" autocomplete="off"></label>
      <label class="mfield" hidden data-cc><span>Cci</span><input class="input" name="bcc" list="mail-book" autocomplete="off"></label>
      <label class="mfield"><span>Objet</span><input class="input" name="subject" value="${esc(o.subject || '')}"></label>
      <div class="mtools" role="toolbar" aria-label="Mise en forme">
        <button type="button" data-fmt="bold" title="Gras (⌘B)" aria-label="Gras"><b>G</b></button>
        <button type="button" data-fmt="italic" title="Italique (⌘I)" aria-label="Italique"><i>I</i></button>
        <span class="mtools-sep"></span>
        <button type="button" data-fmt="h2" title="Titre" aria-label="Titre">Titre</button>
        <span class="mtools-sep"></span>
        <button type="button" class="mai-btn" data-ai-open title="Rédiger le message à partir d'une consigne">${ic(I.spark)}Rédiger avec l'IA</button>
      </div>
      <div class="mai" data-ai hidden></div>
      <div class="input mbody" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Message"></div>
      <div class="msig-prev"><label class="checkline"><input type="checkbox" name="withsig" ${conf().signature_on !== false ? 'checked' : ''}><span>Signature</span></label></div>
      ${o.quoteOf ? '<div class="mquote" data-quote-box><p class="caption">Chargement du message d\'origine…</p></div>' : ''}
      ${fwdAtt.length ? `<div class="matts">${fwdAtt.map((a) => `<label class="matt"><input type="checkbox" name="fwd" value="${esc(a.part)}" checked>${ic(I.clip)}<span>${esc(a.name)}</span><span class="caption">${size(a.size)}</span></label>`).join('')}</div>` : ''}
      <div class="mfiles"><label class="btn ghost small">${ic(I.clip)}Joindre des fichiers<input type="file" name="files" multiple hidden></label><span class="caption" data-files></span></div>
      <p class="error" role="alert"></p>
      <div class="acts"><span class="caption left">⌘ ↵ pour envoyer</span><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn" type="submit">${ic(I.sent)}Envoyer</button></div>
    </form></div>`;
    const form = root.querySelector('form'), body = form.querySelector('.mbody');
    // Trame de chaque message : « Bonjour Prénom, » en titre gras, une ligne pour écrire, « Bonne journée. » en italique.
    body.innerHTML = `<h2 data-greet><b>${esc(greeting(o.to || ''))}</b></h2><div data-write><br></div><div><br></div><div><i>Bonne journée.</i></div>`;
    const sigOn = form.querySelector('[name=withsig]');
    const quoteBox = form.querySelector('[data-quote-box]');
    try { document.execCommand('defaultParagraphSeparator', false, 'div'); } catch { /* navigateur ancien */ }
    const caretStart = () => { const r = document.createRange(); r.setStart(body.querySelector('[data-write]') || body.firstChild || body, 0); r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); };
    // La salutation suit les destinataires tant qu'elle n'a pas été retouchée à la main.
    const toIn = form.querySelector('[name=to]');
    let greetAuto = true;
    body.addEventListener('input', (e) => { const g = body.querySelector('[data-greet]'); if (g && g.contains(getSelection().anchorNode)) greetAuto = false; });
    const setGreet = (again) => { const g = body.querySelector('[data-greet]'); if (greetAuto && g) g.innerHTML = `<b>${esc(greeting(toIn.value, again))}</b>`; };
    let greetTimer = 0;
    const syncGreet = (wait = 0) => {
      setGreet(false);
      clearTimeout(greetTimer);
      const list = rcptList(toIn.value), email = list.length === 1 ? rcptEmail(list[0]) : '';
      if (!email || !firstName(list[0])) return;
      const asked = toIn.value;
      greetTimer = setTimeout(() => wroteToday(email).then((again) => { if (again && form.isConnected && toIn.value === asked) setGreet(true); }), wait);
    };
    toIn.addEventListener('input', () => syncGreet(450));
    toIn.addEventListener('change', () => syncGreet(0));
    syncGreet(0);
    // Barre de mise en forme : gras, italique, titre (bascule titre ↔ texte). Le collage se fait en texte brut.
    const tools = form.querySelector('.mtools');
    const refresh = () => {
      if (!body.contains(getSelection().anchorNode)) return;
      tools.querySelector('[data-fmt=bold]').classList.toggle('on', document.queryCommandState('bold'));
      tools.querySelector('[data-fmt=italic]').classList.toggle('on', document.queryCommandState('italic'));
      tools.querySelector('[data-fmt=h2]').classList.toggle('on', /^h2$/i.test(document.queryCommandValue('formatBlock')));
    };
    tools.addEventListener('mousedown', (e) => {
      const b = e.target.closest('[data-fmt]');
      if (!b) return;
      e.preventDefault(); // garde la sélection dans le message
      if (!body.contains(getSelection().anchorNode)) body.focus();
      const f = b.dataset.fmt;
      if (f === 'h2') document.execCommand('formatBlock', false, /^h2$/i.test(document.queryCommandValue('formatBlock')) ? 'div' : 'h2');
      else document.execCommand(f);
      refresh();
    });
    document.addEventListener('selectionchange', refresh);
    body.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    let dirty = false;
    form.addEventListener('input', () => { dirty = true; });
    const close = (force) => { if (!force && dirty && !confirm('Abandonner ce message ?')) return; root.innerHTML = ''; draftOpen = false; document.removeEventListener('selectionchange', refresh); };
    root.querySelector('[data-close]').onclick = () => close(false);
    root.querySelector('.modal-back').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-back') && !dirty) close(true); });
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close(false);
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); }
    });
    form.querySelector('[data-ccbcc]').onclick = (e) => { form.querySelectorAll('[data-cc]').forEach((x) => { x.hidden = false; }); e.target.hidden = true; form.querySelector('[name=cc]').focus(); };
    const filesIn = form.querySelector('input[type=file]');
    filesIn.addEventListener('change', () => {
      const fs = [...filesIn.files];
      form.querySelector('[data-files]').textContent = fs.length ? fs.map((f) => `${f.name} (${size(f.size)})`).join(', ') : '';
    });
    if (o.quoteOf) {
      ctx.api('mail_text', { folder: (o.reply || o.forward).folder, uid: o.quoteOf.uid }).then((r) => {
        const text = r.text.trim();
        quoteBox.innerHTML = (o.mode === 'forward' ? fwdBlock(o.quoteOf, text) : quoteBlock(o.quoteOf, text)).replace(/^<div><br><\/div>/, '');
      }, () => { quoteBox.remove(); });
    }
    // ---------- Rédaction assistée (Claude) ----------
    const aiBox = form.querySelector('[data-ai]');
    const aiMode = o.mode === 'forward' ? 'forward' : o.reply ? (o.mode === 'all' ? 'all' : 'reply') : 'new';
    let aiPrev = null, aiLast = '';
    const aiSetup = () => {
      aiBox.innerHTML = `<p class="label-s">Rédaction assistée par Claude</p>
        <p class="caption">Colle une clé API Anthropic (console.anthropic.com › API Keys). Elle est vérifiée puis chiffrée sur le serveur.</p>
        <div class="mai-row"><input class="input" type="password" data-ai-key placeholder="sk-ant-…" autocomplete="off"><button type="button" class="btn small" data-ai-save>Enregistrer</button></div><p class="error" data-ai-err></p>`;
      const k = aiBox.querySelector('[data-ai-key]');
      k.focus();
      aiBox.querySelector('[data-ai-save]').onclick = async () => {
        const e = aiBox.querySelector('[data-ai-err]'); e.textContent = '';
        try { const r = await ctx.api('ai_settings', { key: k.value }); ctx.S.data.ai = r.ai; aiPrompt(); ctx.toast('Clé API enregistrée.'); } catch (ex) { e.textContent = ex.message; }
      };
      k.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); aiBox.querySelector('[data-ai-save]').click(); } });
    };
    // Le corps proposé remplace tout ce qui se trouve entre « Bonjour …, » et « Bonne journée. » (les deux restent en place).
    const aiInsert = (text) => {
      const kids = [...body.children];
      const g = body.querySelector('[data-greet]');
      const end = [...kids].reverse().find((n) => /^bonne journée\.?$/i.test(n.textContent.trim()));
      const paras = text.split(/\n{2,}/).map((p) => `<div>${esc(p.trim()).replace(/\n/g, '<br>')}</div>`).join('<div><br></div>');
      if (g && end && kids.indexOf(end) > kids.indexOf(g)) {
        kids.slice(kids.indexOf(g) + 1, kids.indexOf(end)).forEach((n) => n.remove());
        end.insertAdjacentHTML('beforebegin', `${paras}<div><br></div>`);
      } else body.insertAdjacentHTML('afterbegin', `${paras}<div><br></div>`);
      dirty = true;
    };
    const aiPrompt = () => {
      aiBox.innerHTML = `<div class="mai-row"><textarea class="input" rows="2" data-ai-q placeholder="${aiMode === 'new' ? 'Ex. : propose un rendez-vous jeudi pour lancer la refonte du site' : 'Ex. : accepte la date, demande les textes de la page d\'accueil avant vendredi'}">${esc(aiLast)}</textarea>
          <button type="button" class="btn small" data-ai-go>${ic(I.spark)}Générer</button></div>
        <p class="caption mai-hint" data-ai-hint>${aiMode === 'new' ? 'Claude rédige le corps du message' : 'Claude lit le mail d\'origine et rédige le corps de la réponse'} ; « Bonjour » et « Bonne journée. » restent en place. Entrée pour générer.</p><p class="error" data-ai-err></p>`;
      const q = aiBox.querySelector('[data-ai-q]'), go = aiBox.querySelector('[data-ai-go]');
      q.focus(); q.setSelectionRange(q.value.length, q.value.length);
      q.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go.click(); } if (e.key === 'Escape') { aiBox.hidden = true; body.focus(); } });
      go.onclick = async () => {
        const prompt = q.value.trim(), err = aiBox.querySelector('[data-ai-err]');
        if (!prompt) { q.focus(); return; }
        aiLast = prompt; err.textContent = '';
        go.disabled = true; q.disabled = true; go.lastChild.textContent = 'Rédaction…'; aiBox.classList.add('busy');
        try {
          const src = o.reply || o.forward;
          const r = await ctx.api('mail_ai_draft', { prompt, mode: aiMode, folder: src?.folder || '', uid: o.quoteOf?.uid || 0,
            from: o.quoteOf?.from ? full(o.quoteOf.from) : '', to: form.querySelector('[name=to]').value, subject: form.querySelector('[name=subject]').value,
            draft: aiPrev === null ? body.innerText.replace(/^\s*bonjour[^\n]*\n/i, '').replace(/bonne journée\.?\s*$/i, '').trim() : '' });
          if (aiPrev === null) aiPrev = body.innerHTML;
          aiInsert(r.text);
          aiBox.querySelector('[data-ai-hint]').innerHTML = 'Proposition insérée : relis-la avant d\'envoyer. <button type="button" class="link" data-ai-undo>Revenir au texte d\'avant</button> · <button type="button" class="link" data-ai-again>Régénérer</button>';
          aiBox.querySelector('[data-ai-undo]').onclick = () => { if (aiPrev !== null) { body.innerHTML = aiPrev; aiPrev = null; } aiPrompt(); };
          aiBox.querySelector('[data-ai-again]').onclick = () => { if (aiPrev !== null) body.innerHTML = aiPrev; aiPrev = null; go.click(); };
        } catch (ex) { err.textContent = ex.message; }
        go.disabled = false; q.disabled = false; go.lastChild.textContent = 'Générer'; aiBox.classList.remove('busy');
      };
    };
    form.querySelector('[data-ai-open]').onclick = () => {
      if (!aiBox.hidden) { aiBox.hidden = true; return; }
      aiBox.hidden = false;
      if (ctx.D().ai?.configured) aiPrompt(); else aiSetup();
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(form));
      const btn = form.querySelector('[type=submit]');
      const err = form.querySelector('.error');
      if (!v.to.trim() && !v.cc?.trim() && !v.bcc?.trim()) { err.textContent = 'Ajoute au moins un destinataire.'; return; }
      if (!v.subject.trim() && !confirm('Envoyer ce message sans objet ?')) return;
      const quote = form.querySelector('[data-quote-box]');
      const payload = { to: v.to, cc: v.cc || '', bcc: v.bcc || '', subject: v.subject, html: body.innerHTML, body: body.innerText, reply: o.reply || null,
        quote_html: quote && !quote.querySelector('p.caption:only-child') ? quote.innerHTML : '', signature: sigOn.checked,
        forward: o.forward ? { folder: o.forward.folder, uid: o.forward.uid, parts: [...form.querySelectorAll('[name=fwd]:checked')].map((x) => x.value) } : null };
      const files = [...filesIn.files];
      if (files.reduce((s, f) => s + f.size, 0) > 24e6) { err.textContent = 'Pièces jointes trop lourdes : 25 Mo au total.'; return; }
      err.textContent = '';
      // Envoi différé de 10 s : la fenêtre est mise de côté (contenu, pièces jointes compris) et peut revenir telle quelle.
      const back = root.querySelector('.modal-back');
      back.remove(); draftOpen = false; document.removeEventListener('selectionchange', refresh);
      const restore = (msg = '') => {
        if (draftOpen && !confirm('Un message est en cours de rédaction. Le remplacer par celui dont l\'envoi est annulé ?')) return false;
        root.innerHTML = ''; root.appendChild(back); draftOpen = true;
        document.addEventListener('selectionchange', refresh);
        btn.disabled = false; btn.lastChild.textContent = 'Envoyer'; err.textContent = msg;
        body.focus();
        return true;
      };
      const send = async () => {
        try {
          if (files.length) {
            const fd = new FormData();
            fd.append('data', JSON.stringify(payload));
            files.forEach((f) => fd.append('files[]', f));
            await ctx.apiUpload('mail_send', fd);
          } else await ctx.api('mail_send', payload);
          markWrote([payload.to, payload.cc, payload.bcc].filter(Boolean).join(', '));
          ctx.toast('Message envoyé.');
          if (o.reply && M.open) setTimeout(() => { if (M.open) openThread(M.open.uid, M.open.folder); }, 2500);
          if (folderRole(M.folder) === 'sent') setTimeout(() => loadList(false, true), 2500);
        } catch (ex) {
          ctx.toast(`Le message n'est pas parti : ${ex.message}`, true);
          restore(ex.message);
        }
      };
      delayedSend({ label: v.subject.trim() || '(sans objet)', to: v.to || v.cc || v.bcc, send, restore });
    };
    (o.to ? (o.subject ? body : form.querySelector('[name=subject]')) : form.querySelector('[name=to]')).focus();
    if (o.to && o.subject) { body.focus(); caretStart(); }
  }

  // ---------- Envoi différé (10 s pour annuler) ----------
  const UNDO_S = 10;
  const pendingSends = new Set();
  function delayedSend({ label, to, send, restore }) {
    let stack = document.getElementById('msend-stack');
    if (!stack) { stack = document.createElement('div'); stack.id = 'msend-stack'; stack.setAttribute('aria-live', 'polite'); document.body.appendChild(stack); }
    const el = document.createElement('div');
    el.className = 'card msend';
    el.setAttribute('role', 'status');
    el.innerHTML = `<div class="msend-top"><span class="msend-n" aria-hidden="true">${UNDO_S}</span><div class="stack"><p class="label-m">Envoi dans <span data-left>${UNDO_S}</span> s</p><p class="caption">${esc(label)}${to ? ` · ${esc(String(to).split(',')[0].replace(/<.*>/, '').trim())}` : ''}</p></div></div>
      <div class="msend-bar"><i></i></div>
      <div class="msend-acts"><button type="button" class="btn secondary small" data-undo>Annuler l'envoi</button><button type="button" class="btn ghost small" data-now>Envoyer maintenant</button></div>`;
    stack.appendChild(el);
    const bar = el.querySelector('.msend-bar i');
    requestAnimationFrame(() => { bar.style.transitionDuration = `${UNDO_S}s`; bar.classList.add('run'); });
    const job = { done: false };
    pendingSends.add(job);
    const end = () => { job.done = true; pendingSends.delete(job); clearInterval(tick); clearTimeout(timer); el.classList.add('out'); setTimeout(() => el.remove(), 200); };
    const go = () => { if (job.done) return; end(); send(); };
    let left = UNDO_S;
    const tick = setInterval(() => { left -= 1; el.querySelector('[data-left]').textContent = Math.max(0, left); el.querySelector('.msend-n').textContent = Math.max(0, left); }, 1000);
    const timer = setTimeout(go, UNDO_S * 1000);
    job.undo = () => { if (job.done) return; if (!restore()) return; end(); ctx.toast('Envoi annulé : le message est de nouveau ouvert.'); };
    el.querySelector('[data-undo]').onclick = job.undo;
    el.querySelector('[data-now]').onclick = go;
    el.querySelector('[data-undo]').focus({ preventScroll: true });
  }
  // ⌘Z / Ctrl+Z hors d'un champ de saisie : annule le dernier envoi en attente.
  document.addEventListener('keydown', (e) => {
    if (!pendingSends.size || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable) return;
    e.preventDefault(); [...pendingSends].pop().undo();
  });
  // Fermer l'onglet pendant le décompte : le navigateur demande confirmation (le message ne partirait pas).
  window.addEventListener('beforeunload', (e) => { if (pendingSends.size) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- Actions ----------
  // Action sur des lignes de la liste (sélection, clic droit, boutons de ligne). Les messages qui quittent le dossier disparaissent.
  async function listAct(op, uids, extra = {}) {
    if (!uids.length) return;
    const folder = M.listFolder || M.folder;
    if (op === 'delete' && !confirm(`Supprimer définitivement ${uids.length > 1 ? `ces ${uids.length} messages` : 'ce message'} ? Impossible de revenir en arrière.`)) return;
    await act(op, folder, uids, extra);
    const n = uids.length, s = n > 1 ? 's' : '';
    const rows = (M.list || []).filter((m) => uids.includes(m.uid));
    if (op === 'read' || op === 'unread') {
      rows.forEach((m) => { m.seen = op === 'read'; });
      if (op === 'unread' && M.open && uids.includes(M.open.uid)) { M.open = null; M.thread = null; paintReader(); }
    } else if (op === 'star' || op === 'unstar') {
      rows.forEach((m) => { m.flagged = op === 'star'; });
    } else {
      const role = folderRole(folder);
      const stays = (op === 'archive' && role !== 'inbox') || (op === 'inbox' && !['trash', 'junk'].includes(role)) || op === 'label';
      if (!stays) {
        M.list = (M.list || []).filter((m) => !uids.includes(m.uid));
        if (M.open && uids.includes(M.open.uid)) { M.open = null; M.thread = null; paintReader(); }
      }
      const where = op === 'move' || op === 'label' ? ` vers « ${labelName(extra.label)} »` : '';
      ctx.toast(`${n} message${s} ${{ archive: `archivé${s}`, trash: `dans la corbeille`, spam: `signalé${s} comme spam`, inbox: `remis en boîte de réception`, delete: `supprimé${s} définitivement`, move: `déplacé${s}${where}`, label: `classé${s}${where}` }[op] || 'mis à jour'}.`);
    }
    // Compteur du dossier mis à jour tout de suite (les messages non lus qui partent ou changent d'état).
    const f = folderById(folder);
    if (f && f.unseen != null) {
      const unseenGone = rows.filter((m) => !m.seen || op === 'read').length;
      if (op === 'unread') f.unseen += rows.length; else if (op !== 'star' && op !== 'unstar') f.unseen = Math.max(0, f.unseen - unseenGone);
      paintFolders();
    }
    syncCache();
    paintList();
  }
  // Compteurs de tous les dossiers relus après une action (une requête, groupée si plusieurs actions s'enchaînent).
  let countT = null;
  function refreshCounts() {
    clearTimeout(countT);
    countT = setTimeout(async () => {
      try {
        const r = await ctx.api('mail_folders', {});
        const by = new Map(r.folders.map((f) => [f.id, f]));
        (M.folders || []).forEach((f) => { const n = by.get(f.id); if (n && n.unseen != null) { f.unseen = n.unseen; f.total = n.total; } });
        const inbox = by.get('INBOX');
        if (inbox && inbox.unseen != null) { M.unread = inbox.unseen; badge(); }
        paintFolders(); saveStore();
      } catch { /* sans gravité */ }
    }, 900);
  }

  // Création d'un libellé (au premier niveau ou sous un libellé existant) ; then(id) reçoit le libellé créé.
  function labelModal(name = '', then = null) {
    const labels = (M.folders || []).filter((f) => !f.role).sort((a, b) => a.path.localeCompare(b.path, 'fr'));
    ctx.modal({ title: 'Nouveau libellé', submit: 'Créer', values: { name, parent: '' },
      fields: [{ name: 'name', label: 'Nom du libellé', required: true, wide: true, placeholder: 'Clients/AMCA' },
        ...(labels.length ? [{ name: 'parent', label: 'Imbriquer sous (facultatif)', type: 'select', wide: true, placeholder: 'Aucun, au premier niveau', options: labels.map((f) => [f.id, f.path.split(f.delim).join(' › ')]) }] : [])],
      note: M.gmail ? 'Le libellé est créé dans Gmail et apparaît aussi dans la boîte en ligne.' : 'Le libellé est créé comme dossier sur le serveur de messagerie.',
      onSubmit: async (v) => {
        const r = await ctx.api('mail_label_create', { name: v.name, parent: v.parent || '' });
        M.folders = r.folders; M.gmail = r.gmail;
        saveStore(); paintFolders();
        const f = M.folders.find((x) => x.id === r.id);
        ctx.toast(`Libellé « ${f ? f.path : v.name} » créé.`);
        if (then) setTimeout(() => ctx.guard(then)(r.id), 0);
      } });
  }

  // Suggestions de « Déplacer vers » : où ont déjà été rangés les mails de cet expéditeur (mémoire locale),
  // le libellé qui porte le nom du client relié, puis un libellé dont le nom figure dans l'expéditeur ou l'objet.
  const MOVE_MEM = 'cete.mail.moves';
  const moveMem = () => { try { return JSON.parse(localStorage.getItem(MOVE_MEM) || '{}'); } catch { return {}; } };
  const senderKeys = (m) => { const e = (m?.from?.email || '').toLowerCase(); return e ? [e, '@' + e.split('@')[1]] : []; };
  const PUBLIC_MAIL = /@(gmail|googlemail|yahoo|hotmail|outlook|live|icloud|me|orange|free|sfr|laposte|wanadoo)\./;
  function rememberMove(msgs, label) {
    const mem = moveMem();
    msgs.forEach((m) => senderKeys(m).forEach((k) => { if (!(k.startsWith('@') && PUBLIC_MAIL.test(k))) mem[k] = { label, at: Date.now() }; }));
    const keep = Object.entries(mem).sort((a, b) => b[1].at - a[1].at).slice(0, 400);
    try { localStorage.setItem(MOVE_MEM, JSON.stringify(Object.fromEntries(keep))); } catch { /* stockage indisponible */ }
  }
  const movedMsgs = (uids) => {
    const pool = [...(M.list || []), ...(M.thread?.messages || [])];
    return uids.map((u) => pool.find((m) => m.uid === u)).filter(Boolean);
  };
  // Adresses à interroger : l'expéditeur, ou les destinataires quand c'est moi qui ai écrit.
  const suggestAddrs = (msgs) => [...new Set(msgs.flatMap((m) => {
    const from = (m.from?.email || '').toLowerCase();
    return from && from !== me() ? [from] : (m.to || []).map((a) => (a.email || '').toLowerCase());
  }).filter(Boolean))].slice(0, 4);
  const SUGG_CACHE = new Map();
  function remoteSuggest(addrs) {
    const key = addrs.join(',');
    if (!key || !M.gmail) return Promise.resolve([]);
    const hit = SUGG_CACHE.get(key);
    if (hit && Date.now() - hit.at < 600000) return hit.p;
    const p = ctx.api('mail_move_suggest', { addrs }).then((r) => r.labels || [], () => []);
    SUGG_CACHE.set(key, { p, at: Date.now() });
    return p;
  }
  function moveSuggestions(msgs, list, remote = []) {
    const labels = list.filter((f) => !f.role), score = new Map();
    const add = (id, pts, why) => { if (!list.some((f) => f.id === id)) return; const o = score.get(id) || { pts: 0, best: -1, why }; o.pts += pts; if (pts > o.best) { o.best = pts; o.why = why; } score.set(id, o); };
    // Historique Gmail : libellés déjà portés par les échanges avec ces personnes.
    remote.forEach((r) => add(r.label, 80 + Math.min(r.count, 20), `${r.count} mail${r.count > 1 ? 's' : ''} ${r.via === 'adresse' ? 'avec cette personne' : 'de ce domaine'} déjà rangé${r.count > 1 ? 's' : ''} ici`));
    const mem = moveMem();
    msgs.forEach((m) => {
      const [e, d] = senderKeys(m);
      if (e && mem[e]) add(mem[e].label, 100, 'déjà utilisé pour cet expéditeur');
      else if (d && mem[d]) add(mem[d].label, 60, 'déjà utilisé pour ce domaine');
      const c = clientOf(people(m));
      if (c) {
        const cn = fold(c.name).replace(/[^a-z0-9]+/g, ' ').trim();
        labels.forEach((f) => { const ln = fold(f.name.split(f.delim).pop()).replace(/[^a-z0-9]+/g, ' ').trim(); if (ln.length > 1 && (cn.includes(ln) || ln.includes(cn))) add(f.id, 50, `client ${c.name}`); });
      }
      const hay = fold(`${m.from?.name || ''} ${m.from?.email || ''} ${m.subject || ''}`);
      labels.forEach((f) => { const ln = fold(f.name.split(f.delim).pop()).trim(); if (ln.length > 2 && hay.includes(ln)) add(f.id, 20, 'nom trouvé dans le mail'); });
    });
    return [...score.entries()].sort((a, b) => b[1].pts - a[1].pts).slice(0, 3).map(([id, o]) => ({ f: list.find((x) => x.id === id), why: o.why }));
  }

  // Fenêtre « Déplacer vers » : tous les dossiers et libellés, avec recherche (↑ ↓ Entrée).
  function moveModal(uids, multi = M.checked.size > 0) {
    const from = M.listFolder || M.folder;
    const list = (M.folders || []).filter((f) => !['all', 'drafts', 'sent', 'important', 'flagged', 'trash', 'junk'].includes(f.role) && f.id !== from);
    const root = document.getElementById('modal-root');
    const n = uids.length;
    const msgs = movedMsgs(uids);
    const sugg = moveSuggestions(msgs, list);
    const suggBox = (sg, waiting) => (sg.length || waiting ? `<p class="overline mmove-h">Suggestions${waiting ? ' <span class="caption" data-sugg-wait>· recherche dans Gmail…</span>' : ''}</p>${sg.map(({ f, why }) => opt(f, why)).join('')}<p class="overline mmove-h">Tous les dossiers</p>` : '');
    const opt = (f, why) => `<button type="button" role="option" class="mf sugg" data-label="${esc(f.id)}" data-search="${esc(fold(f.path + ' ' + f.name))}">${ic(I[ROLE_ICON[f.role]] || I.label)}<span>${esc(f.role ? f.name : f.path.split(f.delim).join(' › '))}</span><em class="caption">${esc(why)}</em></button>`;
    root.innerHTML = `<div class="modal-back"><div class="card modal mmove" role="dialog" aria-modal="true" aria-label="Déplacer vers">
      <div class="card-head"><h2 class="h-m">Déplacer vers</h2><span class="caption">${n} message${n > 1 ? 's' : ''}</span></div>
      <input class="input" type="search" placeholder="Rechercher un dossier" aria-label="Rechercher un dossier" data-move-q>
      <div class="mmove-list" role="listbox" aria-label="Dossiers"><div class="mmove-sugg" data-sugg-box>${suggBox(sugg, M.gmail)}</div>${list.map((f) => `<button type="button" role="option" class="mf" data-label="${esc(f.id)}" data-search="${esc(fold(f.path + ' ' + f.name))}" data-css="--d:${Math.min(f.depth || 0, 4)}">${ic(I[ROLE_ICON[f.role]] || I.label)}<span>${esc(f.role ? f.name : f.name.split(f.delim).pop())}</span>${f.depth ? `<em class="caption">${esc(f.path.split(f.delim).slice(0, -1).join(' › '))}</em>` : ''}</button>`).join('') || '<p class="empty">Aucun autre dossier.</p>'}</div>
      <div class="acts"><button type="button" class="btn secondary small left" data-new-label>${ctx.icon('plus')}Nouveau libellé</button><button type="button" class="btn ghost" data-close>Annuler</button></div></div></div>`;
    ctx.applyDynamicStyles(root);
    const close = () => { root.innerHTML = ''; };
    const q = root.querySelector('[data-move-q]');
    // Nouveau libellé depuis cette fenêtre : les messages y sont déplacés dès sa création.
    root.querySelector('[data-new-label]').onclick = () => { const t = q.value.trim(); close(); labelModal(t, async (id) => { if (multi) M.checked.clear(); rememberMove(msgs, id); await listAct('move', uids, { label: id }); }); };
    const visible = () => [...root.querySelectorAll('.mmove-list [role=option]')].filter((b) => !b.hidden && !b.closest('[hidden]'));
    const go = ctx_guard(async (b) => { close(); if (multi) M.checked.clear(); rememberMove(msgs, b.dataset.label); await listAct('move', uids, { label: b.dataset.label }); });
    q.addEventListener('input', () => { const t = fold(q.value).trim(); root.querySelectorAll('.mmove-list [role=option]').forEach((b) => { b.hidden = !!t && !b.dataset.search.includes(t); }); root.querySelector('[data-sugg-box]').hidden = !!t; });
    root.querySelector('.mmove-list').addEventListener('click', (e) => { const b = e.target.closest('[role=option]'); if (b) go(b); });
    // Les suggestions tirées de l'historique Gmail arrivent ensuite et complètent les premières.
    const box = root.querySelector('[data-sugg-box]');
    if (M.gmail) remoteSuggest(suggestAddrs(msgs)).then((remote) => {
      if (!box.isConnected) return;
      const focused = document.activeElement === q;
      box.innerHTML = suggBox(moveSuggestions(msgs, list, remote), false);
      box.hidden = !!fold(q.value).trim();
      if (focused) q.focus();
    });
    root.querySelector('[data-close]').onclick = close;
    root.querySelector('.modal-back').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-back')) close(); });
    root.querySelector('.modal').addEventListener('keydown', (e) => {
      const opts = visible(), i = opts.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); opts[Math.min(i + 1, opts.length - 1)]?.focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); if (i <= 0) q.focus(); else opts[i - 1].focus(); }
      if (e.key === 'Enter' && document.activeElement === q) { e.preventDefault(); if (opts[0]) go(opts[0]); }
    });
    q.focus();
  }
  const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  // Menu du clic droit sur un mail : répondre, transférer, lu / non lu, suivi, archiver, déplacer, spam, supprimer, tâche.
  function closeMenu() { document.querySelector('.mctx')?.remove(); }
  function contextMenu(e, row) {
    const uid = Number(row.dataset.uid);
    const g = grouped().find((x) => x.uid === uid);
    if (!g) return;
    e.preventDefault();
    closeMenu();
    // Clic droit sur une ligne cochée : le menu agit sur toute la sélection.
    const multi = M.checked.size > 1 && g.uids.every((u) => M.checked.has(u));
    const uids = multi ? [...M.checked] : g.uids;
    const rows = (M.list || []).filter((m) => uids.includes(m.uid));
    const allSeen = rows.every((m) => m.seen), allFlag = rows.every((m) => m.flagged);
    const role = folderRole(M.listFolder || M.folder);
    const item = (icon, label, op, extra = '') => `<button role="menuitem" data-op="${op}" ${extra}>${ic(I[icon])}<span>${esc(label)}</span></button>`;
    const sep = '<i role="separator"></i>';
    const m = document.createElement('div');
    m.className = 'mctx card';
    m.setAttribute('role', 'menu');
    m.setAttribute('aria-label', multi ? `${uids.length} messages` : g.subject || 'Message');
    m.innerHTML = (multi ? `<p class="caption mctx-h">${uids.length} messages sélectionnés</p>` : `${item('reply', 'Répondre', 'reply')}${item('replyAll', 'Répondre à tous', 'replyall')}${item('forward', 'Transférer', 'forward')}${sep}`)
      + item(allSeen ? 'unread' : 'read', allSeen ? 'Marquer comme non lu' : 'Marquer comme lu', allSeen ? 'unread' : 'read')
      + item('star', allFlag ? 'Retirer le suivi' : 'Suivre', allFlag ? 'unstar' : 'star')
      + sep
      + (role === 'inbox' ? item('archive', 'Archiver', 'archive') : '')
      + (['trash', 'junk', 'all'].includes(role) || (role === '' && M.gmail) ? item('inbox', 'Remettre dans la boîte de réception', 'inbox') : '')
      + item('move', 'Déplacer vers…', 'moveto') + '<div class="mctx-sub" data-ctx-sugg hidden></div>'
      + (role !== 'junk' ? item('junk', 'Signaler comme spam', 'spam') : '')
      + (['trash', 'junk'].includes(role) ? item('trash', 'Supprimer définitivement', 'delete', 'class="danger"') : item('trash', 'Supprimer', 'trash', 'class="danger"'))
      + (multi ? '' : `${sep}${item('task', 'Créer une tâche', 'task')}`);
    document.body.append(m);
    ctx.applyDynamicStyles(m);
    // Position : au pointeur, sans sortir de la fenêtre.
    const place = () => {
      const r = m.getBoundingClientRect();
      m.style.left = Math.max(8, Math.min(e.clientX, innerWidth - r.width - 8)) + 'px';
      m.style.top = Math.max(8, Math.min(e.clientY, innerHeight - r.height - 8)) + 'px';
    };
    place();
    // Dossiers suggérés juste sous « Déplacer vers… » : déplacement en un clic (mêmes suggestions que la fenêtre).
    const from = M.listFolder || M.folder;
    const dest = (M.folders || []).filter((f) => !['all', 'drafts', 'sent', 'important', 'flagged', 'trash', 'junk'].includes(f.role) && f.id !== from);
    const msgs = movedMsgs(uids), suggBox = m.querySelector('[data-ctx-sugg]');
    const paintSugg = (remote) => {
      const sg = moveSuggestions(msgs, dest, remote).slice(0, 3);
      const had = suggBox.contains(document.activeElement);
      suggBox.innerHTML = sg.map(({ f, why }) => `<button role="menuitem" data-op="move" data-label="${esc(f.id)}" title="${esc(why.charAt(0).toUpperCase() + why.slice(1))}">${ic(I[ROLE_ICON[f.role]] || I.label)}<span>${esc(f.role ? f.name : f.path.split(f.delim).join(' › '))}</span></button>`).join('');
      suggBox.hidden = !sg.length;
      if (had) (suggBox.querySelector('button') || m.querySelector('[data-op=moveto]'))?.focus();
      place();
    };
    paintSugg([]);
    if (M.gmail) remoteSuggest(suggestAddrs(msgs)).then((remote) => { if (m.isConnected && remote.length) paintSugg(remote); });
    m.querySelector('[role=menuitem]')?.focus();
    m.addEventListener('click', ctx_guard(async (ev) => {
      const b = ev.target.closest('[role=menuitem]');
      if (!b) return;
      const op = b.dataset.op;
      closeMenu();
      if (op === 'moveto') { moveModal(uids, multi); return; }
      if (['reply', 'replyall', 'forward', 'task'].includes(op)) {
        if (!M.open || M.open.uid !== uid || !M.thread?.messages?.length) await openThread(uid);
        const last = M.thread?.messages?.[M.thread.messages.length - 1];
        if (!last) return;
        if (op === 'task') taskFromMail(); else startReply(last.uid, { reply: 'one', replyall: 'all', forward: 'forward' }[op]);
        return;
      }
      if (multi) M.checked.clear();
      if (op === 'move' && b.dataset.label) rememberMove(msgs, b.dataset.label);
      await listAct(op, uids, b.dataset.label ? { label: b.dataset.label } : {});
    }));
    m.addEventListener('keydown', (ev) => {
      const items = [...m.querySelectorAll('[role=menuitem]')].filter((x) => x.offsetParent);
      const i = items.indexOf(document.activeElement);
      if (ev.key === 'ArrowDown') { ev.preventDefault(); items[(i + 1) % items.length]?.focus(); }
      if (ev.key === 'ArrowUp') { ev.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
      if (ev.key === 'Escape') { ev.preventDefault(); closeMenu(); row.querySelector('.mrow-main')?.focus(); }
    });
  }
  document.addEventListener('contextmenu', (e) => {
    const row = e.target.closest?.('.mlist .mrow');
    if (row && ctx.route() === 'mail') contextMenu(e, row); else closeMenu();
  });
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('.mctx')) closeMenu(); });
  document.addEventListener('scroll', closeMenu, true);
  window.addEventListener('blur', closeMenu);
  window.addEventListener('hashchange', closeMenu);
  const listUids = (uid) => { const g = grouped().find((x) => x.uid === Number(uid)); return g ? g.uids : [Number(uid)]; };
  async function act(op, folder, uids, extra = {}) {
    await ctx.api('mail_action', { folder, uids, op, ...extra });
    M.tcache.clear(); // conversations à relire ; les listes restent affichées et s'actualisent
    refreshCounts();
  }
  const LEAVES = { archive: 'Conversation archivée.', trash: 'Conversation placée dans la corbeille.', spam: 'Conversation signalée comme spam.', inbox: 'Conversation remise dans la boîte de réception.', delete: 'Conversation supprimée définitivement.' };
  async function threadAct(op) {
    const t = M.thread, open = M.open;
    if (!t || !open) return;
    if (op === 'delete' && !confirm('Supprimer définitivement cette conversation ? Elle ne pourra pas être récupérée.')) return;
    const uids = t.messages.map((m) => m.uid);
    await act(op, t.folder, op === 'unread' ? [uids[uids.length - 1]] : uids);
    if (op === 'star' || op === 'unstar') {
      const on = op === 'star';
      t.messages.forEach((m) => { m.flagged = on; });
      const r = (M.list || []).find((m) => m.uid === open.uid); if (r) r.flagged = on;
      const b = document.querySelector('.mread-tools .mstar');
      if (b) { b.classList.toggle('on', on); b.dataset.id = on ? 'unstar' : 'star'; b.setAttribute('aria-pressed', String(on)); b.title = b.ariaLabel = on ? 'Retirer le suivi' : 'Suivre'; }
      paintList();
      return;
    }
    if (op === 'unread') { const r = (M.list || []).find((m) => m.uid === open.uid); if (r) r.seen = false; M.open = null; M.thread = null; pollUnread(); paint(); return; }
    // La conversation quitte le dossier affiché : on passe à la suivante.
    const rows = grouped();
    const i = rows.findIndex((g) => g.uid === open.uid);
    const role = folderRole(t.folder === open.folder ? open.folder : M.listFolder || M.folder);
    const leaving = ['trash', 'spam', 'delete'].includes(op) || (op === 'archive' && role === 'inbox') || (op === 'inbox' && ['trash', 'junk'].includes(role));
    if (leaving && i >= 0) M.list = M.list.filter((m) => !rows[i].uids.includes(m.uid) && !(rows[i].thread && m.thread === rows[i].thread));
    syncCache();
    const next = leaving ? grouped()[i] : null;
    ctx.toast(LEAVES[op]);
    if (next) openThread(next.uid); else { M.open = null; M.thread = null; paint(); }
    pollUnread();
  }
  function taskFromMail() {
    const msgs = M.thread?.messages || [];
    const last = msgs[msgs.length - 1];
    if (!last) return;
    const D = ctx.D();
    if (!D.clients.length) { ctx.toast('Crée d\'abord un client : chaque tâche est reliée à un client.', true); return; }
    const c = clientOf(msgs.flatMap(people));
    ctx.modal({ title: 'Créer une tâche depuis ce mail', submit: 'Créer la tâche',
      values: { title: last.subject || '', client_id: c?.id || '', col: 'todo', notes: `Mail de ${full(last.from)}, ${when(last.date, true)}.\nObjet : ${last.subject}` },
      fields: [{ name: 'title', label: 'Titre', required: true, wide: true }, { name: 'client_id', label: 'Client (obligatoire)', type: 'select', options: D.clients.map((x) => [x.id, x.name]), placeholder: 'Choisir un client', required: true, wide: true },
        { name: 'col', label: 'Colonne', type: 'select', options: [['todo', 'À faire'], ['doing', 'En cours'], ['review', 'En validation']] }, { name: 'due_date', label: 'Échéance', type: 'date' },
        { name: 'notes', label: 'Notes', type: 'textarea', wide: true }],
      note: c ? `Client reconnu d'après les adresses du mail : ${c.name}.` : 'Aucun client reconnu dans les adresses : choisis-le dans la liste.',
      onSubmit: async (v) => {
        await ctx.api('save', { entity: 'tasks', row: { ...v, tag: v.col === 'doing' ? 'En cours' : 'Normale', position: D.tasks.length + 1 } });
        await ctx.refresh();
        ctx.toast('Tâche créée dans Projets.');
      } });
  }
  function linkModal() {
    const msgs = M.thread?.messages || [];
    const addrs = [];
    msgs.flatMap(people).forEach((a) => { if (a && a.email.toLowerCase() !== me() && !addrs.some((x) => x.email === a.email)) addrs.push(a); });
    if (!addrs.length) return;
    const D = ctx.D();
    if (!D.clients.length) { ctx.toast('Aucun client dans la base.', true); return; }
    ctx.modal({ title: 'Relier à un client', submit: 'Relier',
      values: { email: addrs[0].email },
      fields: [{ name: 'email', label: 'Adresse', type: 'select', options: addrs.map((a) => [a.email, full(a)]), wide: true, required: true },
        { name: 'client_id', label: 'Client', type: 'select', options: D.clients.map((x) => [x.id, x.name]), placeholder: 'Choisir un client', required: true, wide: true },
        { name: 'role', label: 'Rôle (facultatif)', wide: true, placeholder: 'Direction, chef de projet…' }],
      note: 'L\'adresse est ajoutée aux contacts du client : ses prochains mails, et ceux de son domaine, seront reliés automatiquement.',
      onSubmit: async (v) => {
        const a = addrs.find((x) => x.email === v.email);
        await ctx.api('save', { entity: 'contacts', row: { client_id: v.client_id, name: a?.name || '', email: v.email, role: v.role || '' } });
        await ctx.refresh();
        paint();
        ctx.toast('Adresse reliée au client.');
      } });
  }

  const actions = {
    'mail-goconf': () => {},
    'mail-folder': (id) => { M.folder = id; M.clientFilter = 0; M.q = ''; M.list = null; M.checked.clear(); M.open = null; M.thread = null; const s = document.querySelector('[data-mail-search] input'); if (s) s.value = ''; paintFolders(); paintReader(); loadList(); },
    'mail-client': (id) => { M.clientFilter = Number(id); M.q = ''; M.list = null; M.checked.clear(); paintFolders(); loadList(); },
    'mail-clear': () => { M.q = ''; M.clientFilter = 0; const s = document.querySelector('[data-mail-search] input'); if (s) s.value = ''; M.list = null; paintFolders(); loadList(); },
    'mail-refresh': () => { M.tcache.clear(); M.fresh = true; boot(); },
    'mail-retry': () => { M.error = ''; M.list = null; if (!M.folders) boot(); else loadList(); if (M.open) openThread(M.open.uid, M.open.folder); },
    'mail-more': () => { M.page++; loadList(true); },
    'mail-open': (id) => openThread(Number(id)),
    'mail-close': () => { M.open = null; M.thread = null; paintList(); paintReader(); },
    'mail-check': (id) => { const u = listUids(id); const all = u.every((x) => M.checked.has(x)); u.forEach((x) => (all ? M.checked.delete(x) : M.checked.add(x))); paintList(); },
    'mail-uncheck': () => { M.checked.clear(); paintList(); },
    // Tous les messages affichés (pages déjà chargées comprises).
    'mail-check-all': () => { const all = (M.list || []).every((m) => M.checked.has(m.uid)); if (all) M.checked.clear(); else (M.list || []).forEach((m) => M.checked.add(m.uid)); paintList(); },
    'mail-bulk-move': () => moveModal([...M.checked], true),
    'mail-label-new': () => labelModal(),
    'ai-config': () => aiConfigModal(),
    'ai-disconnect': async () => { if (!confirm('Retirer la clé API ? La rédaction assistée sera désactivée.')) return; const r = await ctx.api('ai_disconnect', {}); ctx.S.data.ai = r.ai; ctx.render(); ctx.toast('Clé API retirée.'); },
    'mail-bulk': async (op) => { const uids = [...M.checked]; M.checked.clear(); await listAct(op, uids); },
    'mail-toggle-read': async (id) => { const g = grouped().find((x) => x.uid === Number(id)); if (g) await listAct(g.seen ? 'unread' : 'read', g.uids); },
    'mail-star': async (id) => {
      const r = (M.list || []).find((m) => m.uid === Number(id));
      if (!r) return;
      r.flagged = !r.flagged; paintList();
      try { await act(r.flagged ? 'star' : 'unstar', M.listFolder || M.folder, [r.uid]); } catch (e) { r.flagged = !r.flagged; paintList(); throw e; }
    },
    'mail-act': (op) => threadAct(op),
    'mail-unlabel': async (label) => { await act('unlabel', M.thread.folder, M.thread.messages.map((m) => m.uid), { label }); M.thread.labels = M.thread.labels.filter((l) => l !== label); paintReader(); if (M.folder === label) { M.list = (M.list || []).filter((m) => m.uid !== M.open.uid); paintList(); } },
    'mail-fold': (id, el) => {
      const art = el.closest('.mmsg');
      const open = art.classList.toggle('closed') === false;
      el.setAttribute('aria-expanded', String(open));
      if (open) { M.expanded.add(Number(id)); const fr = art.querySelector('iframe[data-src]'); if (fr) { fr.src = fr.dataset.src; fr.removeAttribute('data-src'); fr._watch?.(); } else art.querySelector('iframe')?._fit?.(); }
      else M.expanded.delete(Number(id));
    },
    'mail-quote': (id) => {
      const fr = document.querySelector(`iframe[data-uid="${id}"]`);
      const body = fr?.contentDocument?.body;
      if (body) { body.classList.toggle('hideq'); fr._fit?.(); }
    },
    'mail-orig': (id) => toggleOrig(id),
    'mail-compose': () => compose(),
    'mail-reply': (id) => startReply(id, 'one'),
    'mail-replyall': (id) => startReply(id, 'all'),
    'mail-forward': (id) => startReply(id, 'forward'),
    'mail-task': () => taskFromMail(),
    'mail-link': () => linkModal(),
    'mail-goclient': (id) => { ctx.S.clientId = Number(id); },
    // Configuration
    'mail-config': () => configModal(),
    'mail-test': async (id, el) => {
      el.disabled = true; el.textContent = 'Test en cours…';
      try {
        const r = await ctx.api('mail_test', {});
        const ok = r.imap === 'ok' && r.smtp === 'ok';
        ctx.toast(ok ? `Connexion réussie : lecture et envoi OK (${r.inbox?.total ?? 0} messages en boîte de réception).` : `Lecture : ${r.imap === 'ok' ? 'OK' : r.imap} — Envoi : ${r.smtp === 'ok' ? 'OK' : r.smtp}`, !ok);
      } finally { el.disabled = false; el.textContent = 'Tester la connexion'; }
    },
    'mail-disconnect': async (id, el) => {
      if (el.dataset.armed !== '1') { el.dataset.armed = '1'; el.textContent = 'Confirmer la déconnexion'; return; }
      const r = await ctx.api('mail_disconnect', {});
      ctx.S.data.mail = r.mail; reset(); ctx.render(); ctx.toast('Messagerie déconnectée. Pense à révoquer le mot de passe d\'application dans ton compte Google.');
    },
  };

  // Recherche, libellé (formulaires de la page)
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-mail-search]');
    if (!f) return;
    e.preventDefault(); e.stopPropagation();
    M.q = f.q.value.trim(); M.list = null; M.checked.clear();
    loadList();
  }, true);
  document.addEventListener('change', (e) => {
    const s = e.target.closest('[data-mail-folder]');
    if (!s) return;
    actions['mail-folder'](s.value.slice(2));
  });
  document.addEventListener('change', ctx_guard(async (e) => {
    const s = e.target.closest('[data-mail-label]');
    if (!s || !s.value || !M.thread) return;
    const label = s.value;
    await act('label', M.thread.folder, M.thread.messages.map((m) => m.uid), { label });
    if (!M.thread.labels.includes(label)) M.thread.labels.push(label);
    paintReader();
    ctx.toast(`Libellé « ${labelName(label)} » ajouté.`);
  }));
  function ctx_guard(fn) { return (...a) => ctx.guard(fn)(...a); }

  // Raccourcis clavier (comme Gmail) : c nouveau, r répondre, a répondre à tous, f transférer, e archiver, # supprimer, j/k suivant/précédent, / rechercher.
  document.addEventListener('keydown', (e) => {
    if (ctx.route() !== 'mail' || !conf().configured || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest('input, textarea, select, [contenteditable]') || document.querySelector('#modal-root .modal-back')) return;
    const last = M.thread?.messages?.[M.thread.messages.length - 1];
    const go = (d) => { const rows = grouped(); const i = rows.findIndex((g) => M.open && g.uid === M.open.uid); const n = rows[i < 0 ? 0 : i + d]; if (n) { openThread(n.uid); document.querySelector(`.mrow[data-uid="${n.uid}"]`)?.scrollIntoView({ block: 'nearest' }); } };
    const k = e.key;
    const run = { c: () => compose(), '/': () => document.querySelector('[data-mail-search] input')?.focus(), j: () => go(1), k: () => go(-1),
      r: () => last && startReply(last.uid, 'one'), a: () => last && startReply(last.uid, 'all'), f: () => last && startReply(last.uid, 'forward'),
      e: () => M.thread && threadAct(folderRole(M.open.folder) === 'inbox' || (M.thread.labels || []).includes('\\Inbox') ? 'archive' : 'inbox'), '#': () => M.thread && threadAct('trash'),
      u: () => actions['mail-close'](), Escape: () => M.open && actions['mail-close']() }[k];
    if (!run) return;
    e.preventDefault();
    ctx.guard(run)();
  });

  // ---------- Configuration ----------
  function configSection() {
    const c = conf();
    const body = c.configured
      ? `<div class="list-row"><span class="avatar dark">${ic(I.inbox)}</span><span class="stack"><span class="label-m">${esc(c.email)}</span><span class="caption">${esc(c.name || 'Nom d\'expéditeur non renseigné')} · lecture IMAP, envoi SMTP</span></span></div>
        <div class="msig-conf"><p class="caption">${c.signature_on !== false ? 'Signature ajoutée à la fin de chaque mail' : 'Signature désactivée'}${c.signature_html ? ' · signature personnalisée' : ' · signature Cété Studio'}</p>
          ${c.signature_on !== false ? '<iframe title="Signature" sandbox="allow-same-origin" src="api/mailview.php?sig=1" tabindex="-1"></iframe>' : ''}</div>
        <div class="acts-row"><button class="btn secondary small" type="button" data-act="mail-test">Tester la connexion</button><button class="btn ghost small" type="button" data-act="mail-config">Modifier</button><button class="btn danger small" type="button" data-act="mail-disconnect">Déconnecter</button></div>`
      : `<ol class="msteps caption"><li>Active la <a href="https://myaccount.google.com/signinoptions/twosv" target="_blank" rel="noopener">validation en deux étapes</a> du compte Google.</li>
          <li>Crée un <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">mot de passe d'application</a> (nom : « Dashboard Cété »). Google affiche 16 lettres.</li>
          <li>Colle-le ici : il est vérifié auprès de Gmail puis chiffré sur le serveur.</li></ol>
        <button class="btn" type="button" data-act="mail-config">Connecter la boîte Gmail</button>`;
    const ai = ctx.D().ai || {};
    const aiRow = `<div class="mai-conf"><div class="list-row"><span class="avatar dark">${ic(I.spark)}</span><span class="stack"><span class="label-m">Rédaction assistée (Claude)</span>
        <span class="caption">${ai.configured ? `Clé API enregistrée (…${esc(ai.hint)})${ai.style ? ' · style d\'écriture personnalisé' : ''}` : 'Bouton « Rédiger avec l\'IA » dans la fenêtre de rédaction : il faut une clé API Anthropic.'}</span></span></div>
      <div class="acts-row"><button class="btn ${ai.configured ? 'ghost' : 'secondary'} small" type="button" data-act="ai-config">${ai.configured ? 'Modifier' : 'Ajouter une clé API'}</button>${ai.configured ? '<button class="btn danger small" type="button" data-act="ai-disconnect">Retirer la clé</button>' : ''}</div></div>`;
    return `<section class="card" id="messagerie"><div class="card-head"><h2 class="h-s">Messagerie (Gmail)</h2><span class="aside">${c.configured ? 'Connectée' : 'À configurer'}</span></div>${body}${aiRow}</section>`;
  }
  function aiConfigModal() {
    const ai = ctx.D().ai || {};
    ctx.modal({ title: 'Rédaction assistée (Claude)', submit: 'Enregistrer', values: { style: ai.style || '' },
      fields: [{ name: 'key', label: ai.configured ? `Clé API Anthropic (laisser vide pour garder …${ai.hint})` : 'Clé API Anthropic', type: 'password', wide: true, required: !ai.configured, placeholder: 'sk-ant-…' },
        { name: 'style', label: 'Style d\'écriture (facultatif)', type: 'textarea', wide: true, rows: 4, placeholder: 'Ex. : je tutoie les clients avec qui je travaille depuis longtemps ; phrases courtes ; pas de formules trop commerciales.' }],
      note: 'Clé à créer sur console.anthropic.com › API Keys (facturation à l\'usage sur ton compte Anthropic). Elle est vérifiée puis chiffrée sur le serveur et ne sera plus affichée.',
      onSubmit: async (v) => { const r = await ctx.api('ai_settings', v); ctx.S.data.ai = r.ai; ctx.render(); ctx.toast('Rédaction assistée configurée.'); } });
  }
  function configModal() {
    const c = conf();
    ctx.modal({ title: 'Messagerie Gmail', submit: c.configured ? 'Enregistrer' : 'Connecter',
      values: { email: c.email || ctx.D().settings?.company?.email || '', name: c.name || 'Cété Studio', signature_html: c.signature_html || '', signature_on: c.signature_on !== false },
      fields: [{ name: 'email', label: 'Adresse Gmail', type: 'email', required: true, wide: true },
        { name: 'password', label: c.configured ? 'Mot de passe d\'application (laisser vide pour garder l\'actuel)' : 'Mot de passe d\'application (16 lettres)', type: 'password', wide: true, required: !c.configured },
        { name: 'name', label: 'Nom d\'expéditeur', wide: true, placeholder: 'Cété Studio' },
        { name: 'signature_on', label: 'Ajouter la signature à la fin de chaque mail', type: 'checkbox', wide: true },
        { name: 'signature_html', label: 'Signature HTML personnalisée (laisser vide pour la signature Cété Studio)', type: 'textarea', wide: true, rows: 4, placeholder: '<table>…</table>' }],
      note: 'Le mot de passe est vérifié auprès de Gmail avant d\'être enregistré, puis chiffré. Il ne sera plus affiché.',
      onSubmit: async (v) => { const r = await ctx.api('mail_settings', { ...v, signature_on: v.signature_on === 'on' }); ctx.S.data.mail = r.mail; reset(); ctx.render(); ctx.toast('Messagerie connectée.'); } });
  }

  function clearStore() { try { localStorage.removeItem(STORE); } catch { /* */ } M.cache.clear(); M.tcache.clear(); M.storeLoaded = false; M.booted = false; }
  function reset() { clearStore(); Object.assign(M, { folders: null, list: null, open: null, thread: null, error: '', q: '', clientFilter: 0, page: 0, unread: null, polled: false }); M.checked.clear(); IDX = null; }

  function after(root) { wireFrames(root); filterLabels(); }
  // Appelé à chaque rendu de l'application : pastille des non-lus dans la barre latérale, sur toutes les pages.
  function tick() {
    if (conf().configured && M.unread === null && !M.polled) { M.polled = true; pollUnread(); }
    badge();
  }

  return { init: (c) => { ctx = c; }, clearStore, view, after, tick, actions, configSection, compose, preview };
})();
