/* Environnement Cete — application (sans dépendance, sans étape de build). */
(() => {
'use strict';

// ---------- Utilitaires ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sum = (a) => a.reduce((x, y) => x + (Number(y) || 0), 0);
const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur = (n, exact = false) => {
  const v = Number(n) || 0;
  const s = exact && Math.abs(v % 1) > 0.004 ? nf2.format(Math.abs(v)) : nf0.format(Math.abs(v));
  return (v < 0 ? '−' : '') + s.replace(/[  ]/g, ' ') + ' €';
};
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const parseDate = (iso) => { if (!iso) return null; const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const dShort = (iso, pad = true) => { const d = parseDate(iso); return d ? `${pad ? String(d.getDate()).padStart(2, '0') : d.getDate()} ${MONTHS_SHORT[d.getMonth()]}` : ''; };
const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const isoToday = () => { const d = today(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const daysSince = (iso) => { const d = parseDate(iso); return d ? Math.round((today() - d) / 864e5) : 0; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const ICONS = {
  lock: 'M5 9H15V17H5V9ZM7 9V6.5a3 3 0 0 1 6 0V9M10 12.5V14.5',
  download: 'M10 3V13M6 9L10 13L14 9M4 16H16',
  up: 'M10 16V4M5 9L10 4L15 9',
  down: 'M10 4V16M5 11L10 16L15 11',
  file: 'M5 2.5H12L15.5 6V17.5H5V2.5ZM12 2.5V6H15.5',
  calendar: 'M3 5H17V17H3V5ZM3 8.5H17M7 3V6.5M13 3V6.5',
  refresh: 'M16 10A6 6 0 1 1 14.2 5.8M16 3.5V7H12.5',
  grid: 'M3 3H9V9H3V3ZM11 3H17V9H11V3ZM3 11H9V17H3V11ZM11 11H17V17H11V11Z',
  wallet: 'M3 6H17M17 6L15 3H5L3 6V16H17V6ZM13 11H15',
  users: 'M2 17C2 14 4 12 7 12C10 12 12 14 12 17M14 12.5C16.5 12.5 18 14.2 18 17M4 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0ZM12.3 8a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0Z',
  kanban: 'M3 3H7V17H3V3ZM8 3H12V12H8V3ZM13 3H17V9H13V3Z',
  settings: 'M10 2V5M10 15V18M2 10H5M15 10H18M4.3 4.3L6.4 6.4M13.6 13.6L15.7 15.7M4.3 15.7L6.4 13.6M13.6 6.4L15.7 4.3M7.5 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0Z',
  plus: 'M10 4V16M4 10H16',
  'arrow-in': 'M14 6L6 14M12 14H6V8',
  'arrow-out': 'M6 14L14 6M14 12V6H8',
  check: 'M4 10.5L8 14.5L16 5.5',
  chevron: 'M8 5L13 10L8 15',
  logout: 'M8 3H4V17H8M12 14L16 10L12 6M16 10H8',
  copy: 'M7 7V4H16V13H13M4 7H13V16H4V7Z',
  eye: 'M2 10C3.8 6.5 6.6 4.5 10 4.5S16.2 6.5 18 10C16.2 13.5 13.4 15.5 10 15.5S3.8 13.5 2 10ZM7.5 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0Z',
  folder: 'M2.5 5.5V15.5H17.5V7H9.5L8 5H2.5V5.5Z',
  frame: 'M7 3V17M13 3V17M3 7H17M3 13H17',
  pen: 'M12.5 3.5L16.5 7.5L7 17H3V13L12.5 3.5ZM10.5 5.5L14.5 9.5',
  globe: 'M2.5 10a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0-15 0ZM2.5 10H17.5M10 2.5C12 4.6 13 7.1 13 10S12 15.4 10 17.5C8 15.4 7 12.9 7 10S8 4.6 10 2.5Z',
  phone: 'M5 2.5H8L9.5 6.5L7.5 8C8.4 9.9 10.1 11.6 12 12.5L13.5 10.5L17.5 12V15C17.5 16.4 16.4 17.5 15 17.5C8.1 17.5 2.5 11.9 2.5 5C2.5 3.6 3.6 2.5 5 2.5Z',
  mail: 'M2.5 4.5H17.5V15.5H2.5V4.5ZM2.5 5L10 11L17.5 5',
  search: 'M3 8.5a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0ZM12.5 12.5L17 17',
  trash: 'M4 6H16M8 6V4H12V6M5.5 6L6.5 17H13.5L14.5 6M8.5 9V14M11.5 9V14',
  present: 'M3 3H17V13H3V3ZM10 13V17M7 17H13M6 6.5H11M6 9.5H14',
  'eye-off': 'M2 10C3.8 6.5 6.6 4.5 10 4.5S16.2 6.5 18 10C16.2 13.5 13.4 15.5 10 15.5S3.8 13.5 2 10ZM7.5 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0ZM3.5 3.5L16.5 16.5',
};
const icon = (name) => `<svg class="ic" viewBox="0 0 20 20" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
const LOGO = `<svg class="logo" viewBox="0 0 55 18" role="img" aria-label="Cété"><path d="M7.12 17.09C2.98 17.09 0 14.03 0 9.91 0 5.79 3.03 2.74 7.12 2.74c2.82 0 5.24 1.38 6.33 4.06L11.16 8c-.48-1.49-1.99-2.82-4.04-2.82-2.55 0-4.41 1.97-4.41 4.73 0 2.87 1.94 4.73 4.41 4.73 1.86 0 3.56-.98 4.25-2.98l2.26 1.07c-1.06 2.98-3.61 4.36-6.51 4.36Z"/><path d="M22.33 17.09c-4.04 0-6.89-2.95-6.89-7.26 0-4.25 3.03-7.09 6.91-7.09 4.15 0 6.51 3.16 6.51 6.77 0 .53-.03 1.04-.08 1.36H18.1c.35 2.39 1.99 3.88 4.28 3.88 1.7 0 3.14-.77 3.91-2.02l1.96 1.28c-1.06 1.8-3.16 3.08-5.92 3.08Zm-4.2-8.45h8.16c-.03-1.94-1.68-3.59-3.96-3.59-2.31 0-3.8 1.51-4.2 3.59Z"/><path d="M36.63 16.74c-2.13 0-3.72-1.11-3.72-3.69V5.42h-2.39V3.08h2.44V0h2.61v3.08h4.06v2.34h-4.06v7.5c0 1.06.56 1.46 1.38 1.46h2.45v2.36h-2.77Z"/><path d="M48.46 17.09c-4.04 0-6.88-2.95-6.88-7.26 0-4.25 3.03-7.09 6.91-7.09C52.63 2.74 55 5.9 55 9.51c0 .53-.03 1.04-.08 1.36H44.24c.34 2.39 1.99 3.88 4.28 3.88 1.7 0 3.13-.77 3.9-2.02l1.97 1.28c-1.06 1.8-3.16 3.08-5.93 3.08Zm-4.2-8.45h8.16c-.03-1.94-1.67-3.59-3.96-3.59-2.31 0-3.8 1.51-4.2 3.59Z"/></svg>`;

// ---------- État et API ----------
// showCA : le chiffre d'affaires est masqué à chaque ouverture, et affiché seulement sur demande.
const S = { docRevealed: {}, showDocs: true, clientQuery: '', showCA: false, revealed: {}, limits: { tx: 12, pend: 8 }, user: null, csrf: null, data: null, clientId: null, txFilter: 'all', boardFilter: 0, newTaskCol: null };

async function api(route, body) {
  const opt = body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF': S.csrf || '' }, body: JSON.stringify(body) };
  let res;
  try { res = await fetch(`api/index.php?r=${route}`, { credentials: 'same-origin', ...opt }); } catch { throw new Error('Connexion au serveur impossible.'); }
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && S.user) { S.user = null; boot(); }
  if (!res.ok) throw new Error(json.error || 'Erreur inattendue.');
  return json;
}
function toast(msg, isError = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (isError ? ' err' : '');
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), isError ? 7000 : 4500);
}
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, true); } };
async function reload() { S.data = await api('data'); render(); }
const save = async (entity, row) => { await api('save', { entity, row }); await reload(); };
const D = () => S.data;
const clientById = (id) => D().clients.find((c) => c.id === id);
const snap = () => D().settings.snapshot || null;

// Les styles dynamiques passent par le CSSOM (la politique de sécurité interdit les attributs style).
function applyDynamicStyles(root) {
  $$('[data-h]', root).forEach((el) => { el.style.height = el.dataset.h + 'px'; });
  $$('[data-w]', root).forEach((el) => { el.style.width = el.dataset.w + '%'; });
  // Positions et couleurs calculées (calendrier) : « prop:valeur;… », posées via le CSSOM (compatible CSP).
  $$('[data-css]', root).forEach((el) => { el.dataset.css.split(';').forEach((d) => { const i = d.indexOf(':'); if (i > 0) el.style.setProperty(d.slice(0, i).trim(), d.slice(i + 1).trim()); }); });
  $$('[data-logo]', root).forEach((el) => { const c = clientById(Number(el.dataset.logo)); if (c && c.logo) el.style.backgroundImage = `url("${c.logo}")`; });
}

// ---------- Fragments ----------
const avatar = (c, cls = '') => c
  ? `<span class="avatar ${esc(c.tone)} ${c.logo ? 'has-logo' : ''} ${cls}" ${c.logo ? `data-logo="${c.id}"` : ''} title="${esc(c.name)}">${esc(c.initials)}</span>`
  : `<span class="avatar dark ${cls}">?</span>`;
const badge = (label, tone = '') => `<span class="badge ${tone}">${esc(label)}</span>`;
const INV_STATUS = { brouillon: ['Brouillon', ''], a_facturer: ['À facturer', 'info'], envoyee: ['En attente', 'accent'], payee: ['Payée', ''], annulee: ['Annulée', ''] };
const CLIENT_STATUS = { actif: ['Actif', 'info'], impaye: ['Impayé', 'accent'], relance: ['Relance', 'accent'], inactif: ['Inactif', ''] };
const COLS = [['todo', 'À faire'], ['doing', 'En cours'], ['review', 'En validation'], ['done', 'Terminé']];
const TAGS = { 'Priorité haute': 'accent', 'Normale': '', 'En cours': 'info', 'Attente client': 'info', 'À facturer': '', 'Facturé': '' };
function ageBadge(iso) {
  const n = daysSince(iso);
  return n > 60 ? badge('+ 60 jours', 'accent') : n > 30 ? badge('+ 30 jours', 'accent') : badge('À échéance');
}
const toSend = () => D().invoices.filter((i) => i.status === 'brouillon' || i.status === 'a_facturer').sort((a, b) => a.id - b.id);
const pending = () => D().invoices.filter((i) => i.status === 'envoyee').sort((a, b) => (a.date || '').localeCompare(b.date || ''));
const invoiceRow = (i, withDate = false, withAge = false) => {
  const c = clientById(i.client_id);
  const [lab, tone] = INV_STATUS[i.status] || [i.status, ''];
  return `<button class="list-row" data-act="edit-invoice" data-id="${i.id}">${avatar(c)}
    <span class="stack"><span class="label-m">${esc(c ? c.name : 'Client supprimé')}</span><span class="caption">${esc(i.label || (i.number ? 'n° ' + i.number : ''))}</span></span>
    ${withDate ? `<span class="date">${dShort(i.date)}</span>` : ''}<span class="amount num">${eur(i.amount_ht)}</span>${withAge ? ageBadge(i.date) : badge(lab, tone)}</button>`;
};
const optRow = (o, n) => `<div class="list-row ${o.done ? 'is-done' : ''}"><span class="rank">${n}</span>
  <span class="stack"><span class="label-m">${esc(o.title)}</span><span class="caption">${esc(o.detail)}</span></span>
  <span class="gain">${esc(o.gain)}</span>
  <button class="check" role="checkbox" aria-checked="${o.done ? 'true' : 'false'}" aria-label="Marquer « ${esc(o.title)} » comme fait" data-act="toggle-opt" data-id="${o.id}">${icon('check')}</button></div>`;
const kpi = (label, value, detail) => `<div class="card kpi grow"><p class="overline">${esc(label)}</p><p class="display-m num">${esc(value)}</p><p class="muted">${esc(detail)}</p></div>`;
const topbar = (title, sub, actions = '') => `<header class="topbar"><div class="titles"><h1 class="h-l">${esc(title)}</h1><p class="muted">${esc(sub)}</p></div><div class="actions">${actions}</div></header>`;
const ca = (v) => (S.showCA ? eur(v) : '··· €');
const caToggle = () => `<button class="icon-btn" data-act="toggle-ca" aria-pressed="${S.showCA}" aria-label="${S.showCA ? 'Masquer' : 'Afficher'} le chiffre d'affaires" title="${S.showCA ? 'Masquer' : 'Afficher'} le chiffre d'affaires">${icon(S.showCA ? 'eye-off' : 'eye')}</button>`;
const more = (key, total, step) => (total > S.limits[key] ? `<button class="kadd more" data-act="more" data-id="${key}" data-step="${step}">Afficher la suite (${total - S.limits[key]} de plus)</button>` : '');
const empty = (msg) => `<p class="empty">${esc(msg)}</p>`;

// ---------- Écrans publics ----------
function viewLogin() {
  return `<div class="login"><i class="halo h1"></i><i class="halo h2"></i><div class="login-photo"><canvas aria-hidden="true"></canvas>
      <div class="tile logo-tile">${LOGO}</div>
      <div class="tile t1">${icon('plus')}<p class="h-m">Chiffre d'affaires,<br>clients et projets.</p></div>
      <div class="tile t2"><p class="overline">${new Date().getFullYear()}</p><p class="display-m">Cété Studio</p></div>
    </div>
    <div class="login-panel">
      <div class="card login-card">${LOGO}
        <div><h1 class="display-m">Connexion</h1><p class="muted" id="login-sub">Accède à ton espace Cété : chiffre d'affaires, comptabilité, clients et projets.</p></div>
        <form id="login-form" novalidate><div class="fields">
          <label class="field"><span>E-mail</span><input class="input" type="email" name="email" autocomplete="username" required autofocus></label>
          <label class="field"><span>Mot de passe</span><input class="input" type="password" name="password" autocomplete="current-password" required></label></div>
          <div class="line"><label class="remember"><input type="checkbox" name="remember"> Rester connecté</label><button type="button" class="link" data-act="forgot">Mot de passe oublié ?</button></div>
          <p class="error" role="alert"></p>
          <button class="btn block" type="submit">Se connecter</button></form>
      </div></div></div>`;
}
function viewSetup() {
  return `<div class="login"><div class="login-panel"><i class="halo h1"></i><i class="halo h2"></i>
    <div class="card login-card">${LOGO}
      <div><h1 class="display-m">Installation</h1><p class="muted">À faire une seule fois : relie la base de données de l'hébergement et crée ton compte.</p></div>
      <form id="setup-form" novalidate><div class="fields">
        <p class="overline">Base de données MySQL</p>
        <label class="field"><span>Serveur (ex. xxxx.mysql.db)</span><input class="input" name="db_host" required autocomplete="off"></label>
        <label class="field"><span>Nom de la base</span><input class="input" name="db_name" required autocomplete="off"></label>
        <label class="field"><span>Utilisateur</span><input class="input" name="db_user" required autocomplete="off"></label>
        <label class="field"><span>Mot de passe de la base</span><input class="input" type="password" name="db_pass" required autocomplete="off"></label>
        <p class="overline">Ton compte</p>
        <label class="field"><span>Nom</span><input class="input" name="name" required autocomplete="name"></label>
        <label class="field"><span>E-mail</span><input class="input" type="email" name="email" required autocomplete="username"></label>
        <label class="field"><span>Mot de passe (12 caractères minimum)</span><input class="input" type="password" name="password" required minlength="12" autocomplete="new-password"></label></div>
        <p class="error" role="alert"></p>
        <button class="btn block" type="submit">Installer</button></form>
    </div></div></div>`;
}

// ---------- Écrans de l'application ----------
const NAV = [['dashboard', 'Dashboard', 'grid'], ['comptabilite', 'Comptabilité', 'wallet'], ['clients', 'Clients', 'users'], ['projets', 'Projets', 'kanban'], ['propositions', 'Propales', 'present'], ['cms', 'CMS', 'globe'], ['calendrier', 'Calendrier', 'calendar'], ['mail', 'Mail', 'mail'], ['perso', 'Espace personnel', 'lock'], ['configuration', 'Configuration', 'settings']];
const route = () => { const r = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]; return NAV.some((n) => n[0] === r) ? r : 'dashboard'; };
function shell(content) {
  const r = route();
  const u = S.user;
  const item = ([id, label, ic]) => `<a class="nav-item" href="#/${id}" data-tip="${label}" data-tip="${label}" ${r === id ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`;
  return `<div class="shell"><aside class="sidebar"><a class="logo-wrap" href="#/dashboard" aria-label="Accueil">${LOGO}</a>
    <nav aria-label="Navigation principale">${NAV.filter((n) => n[0] !== 'perso').map(item).join('')}</nav>
    <div class="spacer"></div>
    <nav class="nav-bottom" aria-label="Espace personnel">${NAV.filter((n) => n[0] === 'perso').map(item).join('')}</nav>
    <div class="user"><div class="who"><p class="label-s">${esc(u.name)}</p><p class="caption">${esc(D().settings.company?.name || 'Cété Studio')}</p></div>
      <button class="icon-btn" data-act="logout" aria-label="Se déconnecter" title="Se déconnecter">${icon('logout')}</button></div>
  </aside><main class="main">${content}</main></div>`;
}

function metrics() {
  const s = snap();
  if (!s) return null;
  const now = new Date(s.asOf);
  const y = s.year, m = y === now.getFullYear() ? now.getMonth() : 11;
  const cur = s.months[y] || Array(12).fill(0), prev = s.months[y - 1] || null;
  const total = sum(cur), prevTotal = prev ? sum(prev) : 0;
  const full = sum(cur.slice(0, m)), samePrev = prev ? sum(prev.slice(0, m)) : 0;
  return { s, now, y, m, cur, prev, total, prevTotal, pace: m ? full * 12 / m : 0, delta: samePrev ? (full - samePrev) / samePrev : null };
}
function readingLabel(s) {
  const d = new Date(s.asOf);
  const time = `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === new Date().toDateString() ? `dernière lecture Tiime à ${time}` : `dernière lecture Tiime le ${d.getDate()} ${MONTHS[d.getMonth()]} à ${time}`;
}

function viewDashboard() {
  const k = metrics();
  const d = new Date();
  const dateLabel = cap(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  const pendingSync = !TIIME.ext() && D().settings.sync_request?.requestedAt;
  const syncLabel = S.tiimeBusy ? 'Lecture de Tiime…' : pendingSync ? 'Mise à jour demandée' : 'Mettre à jour les données Tiime';
  const head = topbar(`Bonjour ${S.user.name.split(' ')[0]}`, `${dateLabel} · ${k ? readingLabel(k.s) : 'aucune lecture Tiime pour le moment'}`,
    `<button class="btn secondary" data-act="sync" ${pendingSync || S.tiimeBusy ? 'disabled' : ''}>${syncLabel}</button><button class="btn" data-act="new-invoice">Nouvelle facture</button>`);
  let hero = `<section class="card hero grow"><p class="overline">Chiffre d'affaires HT</p>${empty("Les chiffres apparaîtront après la première lecture de Tiime.")}</section>`;
  let side = '';
  if (k) {
    const max = Math.max(...k.cur, 1), maxIdx = k.cur.indexOf(Math.max(...k.cur));
    const ratio = k.prevTotal ? k.total / k.prevTotal : 0;
    hero = `<section class="card hero grow"><div class="top"><p class="overline">Chiffre d'affaires HT ${k.y}</p><span class="hero-tools">${k.delta === null ? '' : badge(`${k.delta < 0 ? '−' : '+'}${Math.abs(Math.round(k.delta * 100))} % face à ${k.y - 1}`, 'accent')}${caToggle()}</span></div>
      <p class="display-xl num">${ca(k.total)}</p>
      <div class="progress" role="img" aria-label="${Math.round(ratio * 100)} % du niveau ${k.y - 1}"><i data-w="${Math.min(ratio * 100, 100).toFixed(1)}"></i></div>
      <p class="muted">${k.prevTotal ? `${Math.round(ratio * 100)} % du niveau ${k.y - 1} (${ca(k.prevTotal)}). ` : ''}Rythme annuel : ${ca(k.pace)}.</p>
      <div class="bars">${k.cur.map((v, i) => `<div class="m ${i === k.m ? 'now' : i === maxIdx ? 'max' : ''}" title="${cap(MONTHS[i])}${S.showCA ? ' : ' + eur(v) : ''}"><i data-h="${Math.max(4, Math.round(v / max * 120))}"></i><span class="caption">${MONTHS[i][0].toUpperCase()}</span></div>`).join('')}</div></section>`;
    side = `<div class="col kpis-side">${kpi('À encaisser', eur(k.s.dueTTC), 'TTC, dû par les clients')}${kpi('Trésorerie', eur(k.s.treso), 'Solde bancaire')}${kpi('Ce mois', ca(k.cur[k.m]), k.m ? `${ca(k.cur[k.m - 1])} en ${MONTHS[k.m - 1]}` : `${cap(MONTHS[k.m])} en cours`)}</div>`;
  }
  // Tâches en cours : « En cours » d'abord, puis « À faire » et « En validation », par échéance.
  const rank = { doing: 0, todo: 1, review: 2 };
  const open = D().tasks.filter((t) => t.col in rank);
  const tasks = [...open].sort((a, b) => rank[a.col] - rank[b.col] || (a.due_date || '9').localeCompare(b.due_date || '9')).slice(0, 6);
  const taskRow = (t) => {
    const c = clientById(t.client_id), late = t.due_date && t.due_date < isoToday();
    const b = t.tag === 'Priorité haute' ? badge('Urgent', 'accent') : t.col === 'doing' ? badge('En cours', 'info') : t.col === 'review' ? badge('En validation', 'info') : badge('À faire');
    return `<div class="list-row"><button class="check" role="checkbox" aria-checked="false" aria-label="Terminer « ${esc(t.title)} »" data-act="toggle-task" data-id="${t.id}">${icon('check')}</button>
      ${avatar(c)}<button class="stack" data-act="edit-task" data-id="${t.id}"><span class="label-m">${esc(t.title)}</span><span class="caption ${late ? 'late' : ''}">${esc(c?.name || '')} · ${t.due_date ? (late ? 'en retard, ' : 'échéance ') + dShort(t.due_date, false) : 'sans échéance'}</span></button>${b}</div>`;
  };
  // Raccourcis propale : une prestation pré-cochée, puis les dernières propositions modifiées.
  const SHORT = [['identite', 'Identité visuelle', 'pen'], ['webflow', 'Site Webflow', 'globe'], ['shopify', 'Site Shopify', 'wallet'], ['seo', 'Référencement', 'search']];
  const props = [...(D().proposals || [])].sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || '')).slice(0, 3);
  const propCard = `<section class="card dprop"><div class="card-head"><h2 class="h-s">Nouvelle propale</h2><a class="aside" href="#/propositions">Toutes les propales</a></div>
    <div class="dprop-grid">${SHORT.map(([id, l, ic]) => `<button class="dprop-btn" data-act="pf-new" data-id="${id}"><span class="round">${icon(ic)}</span><span class="label-m">${l}</span></button>`).join('')}
      <button class="dprop-btn blank" data-act="pf-new"><span class="round">${icon('plus')}</span><span class="label-m">Sur mesure</span></button></div>
    ${props.length ? `<div class="dprop-recent"><span class="overline">Récentes</span>${props.map((p) => `<a href="#/propositions/${p.id}" class="badge ${p.status === 'published' ? 'info' : ''}">${esc(p.name)}</a>`).join('')}</div>` : ''}</section>`;
  const taskCard = `<section class="card grow"><div class="card-head"><h2 class="h-s">Tâches en cours</h2><a class="aside" href="#/projets">${open.length} tâche${open.length > 1 ? 's' : ''} · ouvrir le kanban</a></div>${tasks.map(taskRow).join('') || empty('Aucune tâche en cours.')}</section>`;
  return head + `<div class="dash">
    <div class="dash-main">
      <div class="row">${hero}${side}</div>
      ${propCard}
      <div class="row">${taskCard}${MAIL.preview()}</div>
    </div>
    ${CAL.todayPanel()}
  </div>`;
}

// Salaires : virements de la catégorie Tiime « SALAIRES » (Trade Republic compris), par date de virement.
// Moyenne = total ÷ mois écoulés de l'exercice (le mois en cours ne compte qu'une fois son salaire versé).
function salariesCard(y) {
  const list = D().transactions.filter((t) => /^salaires?$/i.test((t.category || '').trim()) && t.amount < 0 && (t.date || '').startsWith(String(y)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const total = -sum(list.map((t) => t.amount));
  const now = new Date();
  let months = 12;
  if (y === now.getFullYear()) { const m = now.getMonth() + 1; months = list.some((t) => Number(t.date.slice(5, 7)) === m) ? m : Math.max(1, m - 1); }
  const label = (t) => t.label.replace(/^(Tremblais Charles|Charles Tremblais)\s*-\s*/i, '').replace(/\s*-\s*-\s*/g, ' - ');
  return `<section class="card subs"><div class="card-head"><h2 class="h-s">Salaires</h2><span class="aside">${list.length} virement${list.length > 1 ? 's' : ''}</span></div>
    <div class="minis"><div class="mini"><span class="overline">Total ${y}</span><b class="num">${eur(total)}</b></div><div class="mini"><span class="overline">Moyenne / mois</span><b class="num">${eur(total / months)}</b><span class="caption">sur ${months} mois</span></div></div>
    <div class="inv-scroll">${list.map((t) => `<button class="list-row" data-act="edit-tx" data-id="${t.id}"><span class="stack"><span class="label-m">${esc(label(t))}</span><span class="caption">${dShort(t.date, false)}</span></span><span class="amount num">${eur(-t.amount, true)}</span></button>`).join('') || empty('Aucun virement de salaire cette année.')}</div></section>`;
}

function viewCompta() {
  const k = metrics(), s = k?.s || {};
  const tx = D().transactions.filter((t) => S.txFilter === 'all' || (S.txFilter === 'in') === (t.amount > 0));
  const txRow = (t) => `<button class="list-row" data-act="edit-tx" data-id="${t.id}"><span class="round">${icon(t.amount > 0 ? 'arrow-in' : 'arrow-out')}</span>
    <span class="stack"><span class="label-m">${esc(t.label)}</span><span class="caption">${esc(t.category)}</span></span><span class="date">${dShort(t.date)}</span>
    <span class="amount num ${t.amount > 0 ? '' : 'muted'}">${t.amount > 0 ? '+' : ''}${eur(t.amount, true)}</span></button>`;
  const subs = D().subscriptions;
  const subRow = (x) => `<div class="list-row"><span class="avatar dark">${esc(x.name[0]?.toUpperCase() || '?')}</span><button class="stack" data-act="edit-sub" data-id="${x.id}"><span class="label-m">${esc(x.name)}</span><span class="caption">${esc(x.usage_label)}</span></button>
    <span class="amount num">${eur(x.amount, true)}</span><button class="toggle" role="switch" aria-checked="${x.active ? 'true' : 'false'}" aria-label="Charge ${esc(x.name)} active" data-act="toggle-sub" data-id="${x.id}"></button></div>`;
  const pend = pending(), send = toSend();
  const filter = (id, label) => `<button class="badge ${S.txFilter === id ? 'light' : ''}" data-act="tx-filter" data-id="${id}" aria-pressed="${S.txFilter === id}">${label}</button>`;
  const legal = D().settings.company?.legal;
  return topbar('Comptabilité', `Exercice ${k?.y || new Date().getFullYear()}${legal ? ' · ' + legal : ''} · données Tiime`, `<button class="btn secondary" data-act="export">Exporter</button><button class="btn" data-act="new-invoice">Nouvelle facture</button>`)
    + `<div class="row">${kpi('Trésorerie', s.treso != null ? eur(s.treso) : '—', s.asOf ? `Solde bancaire au ${dShort(s.asOf.slice(0, 10), false)}` : 'Solde bancaire')}${kpi('À encaisser', s.dueTTC != null ? eur(s.dueTTC) : '—', 'TTC, dû par les clients')}${kpi(`URSSAF ${k?.y || ''}`, s.urssaf != null ? eur(s.urssaf) : '—', s.urssafDetail || 'Prélevé sur l\'exercice')}${kpi('TVA à reverser', s.tvaEst != null ? eur(s.tvaEst) : '—', s.tvaDetail || 'Estimation Tiime')}</div>
    <div class="row"><section class="card grow"><div class="card-head"><h2 class="h-s">Transactions</h2><span class="hero-tools"><span class="aside">${tx.length} opération${tx.length > 1 ? 's' : ''}</span><button class="aside" data-act="new-tx">Ajouter</button></span></div>
        <div class="row" data-filters>${filter('all', 'Toutes')}${filter('in', 'Entrantes')}${filter('out', 'Sortantes')}</div>${tx.slice(0, S.limits.tx).map(txRow).join('') || empty('Aucune transaction.')}${more('tx', tx.length, 50)}</section>
      <div class="side-col"><section class="card subs"><div class="card-head"><h2 class="h-s">Charges mensuelles</h2><span class="aside">${eur(sum(subs.filter((x) => x.active).map((x) => x.amount)))} / mois</span></div>${subs.map(subRow).join('') || empty('Aucune charge mensuelle.')}
        <button class="kadd" data-act="new-sub">${icon('plus')}Ajouter une charge</button></section>${salariesCard(k?.y || new Date().getFullYear())}</div></div>
    <div class="row"><section class="card grow"><div class="card-head"><h2 class="h-s">Factures en attente</h2><span class="aside">${s.unpaidHT != null ? eur(s.unpaidHT) : eur(sum(pend.map((i) => i.amount_ht)))} HT</span></div>${pend.slice(0, S.limits.pend).map((i) => invoiceRow(i, true, true)).join('') || empty('Aucune facture en attente.')}${more('pend', pend.length, 100)}</section>
      <section class="card grow"><div class="card-head"><h2 class="h-s">Factures à envoyer</h2><span class="aside">${eur(sum(send.map((i) => i.amount_ht)))} HT</span></div>${send.map((i) => invoiceRow(i)).join('') || empty('Rien à envoyer.')}</section></div>
    <section class="card"><div class="card-head"><h2 class="h-s">Optimisations par ordre de priorité</h2><button class="aside" data-act="new-opt">${D().optimisations.length} actions · ajouter</button></div>${D().optimisations.map((o, i) => optRow(o, i + 1)).join('') || empty('Aucune action.')}</section>`;
}

// Coffre d'accès : les mots de passe restent masqués et ne sont demandés au serveur qu'au clic sur l'œil.
function vaultBlock(c) {
  const items = (D().credentials || []).filter((x) => x.client_id === c.id);
  const row = (x) => {
    const shown = Object.prototype.hasOwnProperty.call(S.revealed, x.id);
    const pass = !x.has_password ? '<span class="muted">—</span>' : shown ? `<span class="secret">${esc(S.revealed[x.id])}</span>` : '<span class="secret masked">••••••••</span>';
    return `<div class="list-row cred"><button class="stack" data-act="edit-cred" data-id="${x.id}" title="Modifier"><span class="label-m">${esc(x.site)}</span><span class="caption">${esc(x.login || 'Sans identifiant')}</span>${x.has_password ? `<span class="cred-pass">${pass}</span>` : ''}</button>
      ${x.has_password ? `<span class="cred-tools"><button class="icon-btn" data-act="reveal" data-id="${x.id}" aria-pressed="${shown}" aria-label="${shown ? 'Masquer' : 'Afficher'} le mot de passe de ${esc(x.site)}" title="${shown ? 'Masquer' : 'Afficher'}">${icon(shown ? 'eye-off' : 'eye')}</button><button class="icon-btn" data-act="copy-pass" data-id="${x.id}" aria-label="Copier le mot de passe de ${esc(x.site)}" title="Copier le mot de passe">${icon('copy')}</button></span>` : ''}</div>`;
  };
  return `<div><div class="card-head"><h3 class="h-s">Accès</h3><span class="aside">${items.length} accès</span></div>${items.map(row).join('') || empty('Aucun accès enregistré.')}
    <button class="kadd more" data-act="new-cred" data-id="${c.id}">${icon('plus')}Ajouter un accès</button></div>`;
}
function credModal(x, clientId) {
  modal({ title: x ? 'Accès' : 'Nouvel accès', values: x ? { site: x.site, login: x.login } : {},
    fields: [{ name: 'site', label: 'Nom du site', required: true, wide: true, placeholder: 'Webflow, Figma, hébergement…' }, { name: 'login', label: 'Identifiant', wide: true },
      { name: 'password', label: x?.has_password ? 'Mot de passe (laisser vide pour ne pas le changer)' : 'Mot de passe', type: 'password', wide: true }],
    note: 'Le mot de passe est chiffré sur le serveur et reste masqué jusqu\'au clic sur l\'œil.',
    onSubmit: async (v) => { await api('credential', { id: x?.id, client_id: clientId, site: v.site, login: v.login, password: v.password }); if (x) delete S.revealed[x.id]; await reload(); },
    onDelete: x && (async () => { await api('credential_delete', { id: x.id }); delete S.revealed[x.id]; await reload(); }) });
}
async function revealPass(id) {
  if (!Object.prototype.hasOwnProperty.call(S.revealed, id)) S.revealed[id] = (await api('reveal', { id })).password;
  return S.revealed[id];
}

// Recherche dans la base clients : insensible aux accents et à la casse, filtre sans recharger la page.
const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const matchesQuery = (c) => !S.clientQuery || fold([c.name, c.contact, c.email].join(' ')).includes(fold(S.clientQuery).trim());
function filterClients(q) {
  S.clientQuery = q;
  const n = fold(q).trim();
  let shown = 0;
  for (const r of document.querySelectorAll('.client-row')) { const ok = !n || r.dataset.search.includes(n); r.hidden = !ok; shown += ok; }
  const e = $('.search-empty'); if (e) e.hidden = shown > 0;
}

// Raccourcis de la fiche : dossier Dropbox, fichier Figma, site, nouveau mail Gmail. Un raccourci vide ouvre la saisie du lien.
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
// Gmail ne sait pas préremplir la fenêtre « Nouveau message » de la boîte de réception : l'adresse est copiée au clic, ⌘V dans « À ».
function gmailUrl() {
  const u = /@gmail\.com$/i.test(S.user?.email || '') ? `?authuser=${encodeURIComponent(S.user.email)}` : '';
  return `https://mail.google.com/mail/${u}#inbox?compose=new`;
}
const mailLink = (email, label, cls, inner) => D().mail?.configured
  ? `<a class="${cls}" href="#/mail?to=${encodeURIComponent(email)}" title="Écrire à ${esc(email)}" aria-label="Écrire à ${esc(label)}">${inner}</a>`
  : `<a class="${cls}" href="${esc(gmailUrl())}" target="_blank" rel="noopener noreferrer" data-mail="${esc(email)}" title="Nouveau message à ${esc(email)} (adresse copiée, ⌘V dans « À »)" aria-label="Écrire à ${esc(label)}">${inner}</a>`;
const copyBtn = (email, label) => `<button class="icon-btn" data-act="copy-email" data-email="${esc(email)}" title="Copier ${esc(email)}" aria-label="Copier l'adresse de ${esc(label)}">${icon('copy')}</button>`;

// Sur Mac, le dossier Dropbox s'ouvre dans le Finder via la petite app « Cete Finder » (lien cete-finder://, sans fenêtre) ; ⌥-clic garde la version web.
const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
function dropboxLocal(url) {
  const m = /^https:\/\/www\.dropbox\.com\/home\/(.+)$/i.exec(url || '');
  if (!m || !IS_MAC) return '';
  let path; try { path = decodeURIComponent(m[1]); } catch { return ''; }
  return `cete-finder://open/${encodeURIComponent(path)}`;
}
function shortcutsBlock(c) {
  const items = [['folder', 'Dropbox', safeUrl(c.dropbox_url)], ['frame', 'Figma', safeUrl(c.figma_url)], ['globe', 'Site', safeUrl(c.website)], ['mail', 'E-mail', c.email ? gmailUrl() : '']];
  return `<div class="shortcuts">${items.map(([ic, lab, url]) => {
    const local = lab === 'Dropbox' ? dropboxLocal(url) : '';
    if (lab === 'E-mail' && url) return mailLink(c.email, c.contact || c.name, 'shortcut', `${icon(ic)}<span>${lab}</span>`);
    if (local) return `<a class="shortcut" href="${esc(local)}" data-web="${esc(url)}" title="Ouvrir dans le Finder (⌥-clic : Dropbox web)">${icon(ic)}<span>${lab}</span></a>`;
    return url
    ? `<a class="shortcut" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${lab === 'E-mail' ? 'Nouveau mail à ' + esc(c.email) : 'Ouvrir ' + esc(url)}">${icon(ic)}<span>${lab}</span></a>`
    : `<button class="shortcut empty-link" data-act="edit-links" data-id="${c.id}" title="Ajouter le lien ${lab}">${icon(ic)}<span>${lab}</span></button>`; }).join('')}
    <button class="icon-btn" data-act="edit-links" data-id="${c.id}" aria-label="Modifier les raccourcis de ${esc(c.name)}" title="Modifier les liens">${icon('pen')}</button></div>`;
}
// Contacts : un contact de facturation (champs de la fiche) et autant de contacts supplémentaires que nécessaire.
function contactRow({ act, id, over, name, sub, email, phone }) {
  return `<div class="list-row contact"><button class="stack" data-act="${act}" data-id="${id}" title="Modifier">${over ? `<span class="overline">${over}</span>` : ''}<span class="label-m">${esc(name) || '<span class="muted">À renseigner</span>'}</span>${sub ? `<span class="caption">${esc(sub)}</span>` : ''}</button>
    <span class="cred-tools">${email ? copyBtn(email, name || email) + mailLink(email, name || email, 'icon-btn', icon('mail')) : ''}${phone ? `<a class="icon-btn" href="tel:${esc(phone.replace(/[^+\d]/g, ''))}" title="Appeler le ${esc(phone)}" aria-label="Appeler ${esc(name || phone)}">${icon('phone')}</a>` : ''}</span></div>`;
}
function contactsBlock(c) {
  const extra = (D().contacts || []).filter((x) => x.client_id === c.id);
  const n = extra.length + (c.contact || c.email ? 1 : 0);
  const mails = D().mail?.configured && (c.email || extra.some((x) => x.email) || c.website) ? `<a class="aside" href="#/mail?client=${c.id}" title="Mails échangés avec ${esc(c.name)}">Voir les mails</a> · ` : '';
  return `<div><div class="card-head"><h3 class="h-s">Contacts</h3><span class="aside">${mails}${n} contact${n > 1 ? 's' : ''}</span></div>
    ${contactRow({ act: 'edit-billing', id: c.id, over: 'Facturation', name: c.contact, sub: [c.email, c.phone].filter(Boolean).join(' · '), email: c.email, phone: c.phone })}
    ${extra.map((x) => contactRow({ act: 'edit-contact', id: x.id, name: x.name, sub: [x.role, x.email, x.phone].filter(Boolean).join(' · '), email: x.email, phone: x.phone })).join('')}
    <button class="kadd more" data-act="new-contact" data-id="${c.id}">${icon('plus')}Ajouter un contact</button></div>`;
}
function billingModal(c) {
  modal({ title: `Contact de facturation · ${c.name}`, values: { contact: c.contact || '', email: c.email || '', phone: c.phone || '' },
    fields: [{ name: 'contact', label: 'Nom', wide: true }, { name: 'email', label: 'E-mail', type: 'email', wide: true }, { name: 'phone', label: 'Téléphone', type: 'tel', wide: true }],
    note: 'Cet e-mail sert aussi au raccourci « E-mail » de la fiche.',
    onSubmit: (v) => save('clients', { ...v, id: c.id }) });
}
function contactModal(x, clientId) {
  modal({ title: x ? 'Contact' : 'Nouveau contact', values: x || {},
    fields: [{ name: 'name', label: 'Nom', wide: true }, { name: 'role', label: 'Rôle', wide: true, placeholder: 'Direction, chef de projet, communication…' },
      { name: 'email', label: 'E-mail', type: 'email', wide: true }, { name: 'phone', label: 'Téléphone', type: 'tel', wide: true }],
    onSubmit: (v) => { if (!v.name && !v.email) throw new Error('Indique au moins un nom ou un e-mail.'); return save('contacts', { ...v, id: x?.id, client_id: x?.client_id ?? clientId }); },
    onDelete: x && (async () => { await api('delete', { entity: 'contacts', id: x.id }); await reload(); }) });
}
function linksModal(c) {
  modal({ title: `Raccourcis · ${c.name}`, values: { dropbox_url: c.dropbox_url || '', figma_url: c.figma_url || '', website: c.website || '', email: c.email || '' },
    fields: [{ name: 'dropbox_url', label: 'Dossier Dropbox', wide: true, placeholder: 'https://www.dropbox.com/home/…' }, { name: 'figma_url', label: 'Figma', wide: true, placeholder: 'https://www.figma.com/files/project/… ou /design/…' },
      { name: 'website', label: 'Site internet', wide: true, placeholder: 'client.fr' }, { name: 'email', label: 'E-mail du client', type: 'email', wide: true }],
    note: 'L\'e-mail ouvre un nouveau message adressé au client (page Mail, ou Gmail si la messagerie n\'est pas connectée).',
    onSubmit: (v) => save('clients', { ...v, id: c.id }) });
}

function viewClients() {
  const list = D().clients;
  if (!clientById(S.clientId)) S.clientId = list[0]?.id || null;
  const k = metrics(), total = k?.total || sum(list.map((c) => c.ca)) || 1, year = k?.y || new Date().getFullYear();
  const row = (c) => { const [lab, tone] = CLIENT_STATUS[c.status] || CLIENT_STATUS.actif; return `<button class="list-row client-row" role="row" aria-selected="${c.id === S.clientId}" data-act="select-client" data-id="${c.id}" data-search="${esc(fold([c.name, c.contact, c.email].join(' ')))}" ${matchesQuery(c) ? '' : 'hidden'}>${avatar(c)}
    <span class="stack"><span class="label-m">${esc(c.name)}</span><span class="caption">${c.ca > 0 ? `${Math.round(c.ca / total * 100)} % du CA ${year}` : 'Pas de CA facturé en ' + year}</span></span>
    <span class="c-ca label-m num">${ca(c.ca)}</span><span class="c-enc num">${eur(c.encours)}</span><span class="c-st">${badge(lab, tone)}</span></button>`; };
  const c = clientById(S.clientId);
  let detail = '';
  if (c) {
    const inv = D().invoices.filter((i) => i.client_id === c.id);
    const [lab, tone] = CLIENT_STATUS[c.status] || CLIENT_STATUS.actif;
    detail = `<aside class="card solid detail"><div class="head"><button data-act="logo" data-id="${c.id}" title="Changer le logo" aria-label="Changer le logo de ${esc(c.name)}">${avatar(c, 'lg')}</button>
        <div class="stack"><h2 class="h-m">${esc(c.name)}</h2><p>${badge(lab === 'Actif' ? 'Client actif' : lab, tone)}</p></div><button class="aside label-s muted" data-act="edit-client" data-id="${c.id}">Modifier</button></div>
      <div class="minis"><div class="mini"><span class="overline">CA ${year}</span><b class="num">${ca(c.ca)}</b></div><div class="mini"><span class="overline">Encours</span><b class="num">${eur(c.encours)}</b></div></div>
      ${shortcutsBlock(c)}
      ${vaultBlock(c)}
      ${contactsBlock(c)}
      <div><div class="card-head"><h3 class="h-s">Factures liées</h3><span class="aside">${inv.length} facture${inv.length > 1 ? 's' : ''}</span></div>
      <div class="inv-scroll" tabindex="0" aria-label="Factures de ${esc(c.name)}">${inv.map((i) => { const [l, t] = INV_STATUS[i.status] || [i.status, '']; return `<button class="list-row" data-act="edit-invoice" data-id="${i.id}"><span class="stack"><span class="label-m">${i.number ? 'n° ' + esc(i.number) : 'À émettre'}</span><span class="caption">${[dShort(i.date, false), esc(i.label)].filter(Boolean).join(' · ')}</span></span><span class="amount num">${eur(i.amount_ht)}</span>${badge(l, t)}</button>`; }).join('') || empty('Aucune facture reliée.')}</div></div>
      <button class="btn block" data-act="new-invoice" data-id="${c.id}">Nouvelle facture pour ${esc(c.name)}</button></aside>`;
  }
  const billed = list.filter((x) => x.ca > 0).length;
  return topbar('Clients', `${billed} client${billed > 1 ? 's' : ''} facturé${billed > 1 ? 's' : ''} en ${year} · reliés à leurs factures Tiime`, `<button class="btn secondary" data-act="import">Importer</button><button class="btn" data-act="new-client">Nouveau client</button>`)
    + `<div class="row"><section class="card grow" role="table" aria-label="Base clients"><div class="card-head"><h2 class="h-s">Base clients</h2><span class="hero-tools"><span class="aside">Trié par CA ${year}</span>${caToggle()}</span></div>
      <label class="search">${icon('search')}<input class="input" type="search" data-search-input value="${esc(S.clientQuery)}" placeholder="Rechercher un client, un contact, un e-mail…" aria-label="Rechercher un client" autocomplete="off"></label>
      <div class="table-head"><span class="overline stack">Client</span><span class="overline c-ca">CA ${year}</span><span class="overline c-enc">Encours</span><span class="overline c-st">Statut</span></div>
      ${list.map(row).join('') || empty('Aucun client. Ajoute le premier avec « Nouveau client ».')}<p class="empty search-empty" ${list.some(matchesQuery) ? 'hidden' : ''}>Aucun client ne correspond à cette recherche.</p></section>${detail}</div>`;
}

function viewProjets() {
  const all = D().tasks, tasks = S.boardFilter ? all.filter((t) => t.client_id === S.boardFilter) : all;
  const card = (t) => {
    const c = clientById(t.client_id);
    const when = t.due_date ? `${t.col === 'review' ? 'Envoyé le' : t.col === 'done' ? 'Livré le' : 'Échéance'} ${dShort(t.due_date, false)}` : 'Sans échéance';
    return `<button class="kcard" draggable="true" data-act="edit-task" data-id="${t.id}">${t.tag ? badge(t.tag, TAGS[t.tag] ?? '') : ''}<span class="h-s">${esc(t.title)}</span>
      <span class="client">${avatar(c)}${esc(c?.name || '')}</span><span class="foot"><span class="caption">${when}</span><span class="label-m num">${t.amount != null ? eur(t.amount) : 'À chiffrer'}</span></span></button>`;
  };
  const options = D().clients.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  const form = (col) => `<form class="knew" data-form="new-task" data-col="${col}" novalidate><p class="h-s">Nouvelle tâche</p>
    <label class="field"><span>Titre</span><input class="input" name="title" required placeholder="Bannière newsletter"></label>
    <label class="field"><span>Client (obligatoire)</span><select class="input" name="client_id" required><option value="">Choisir un client</option>${options}</select></label>
    <p class="caption">Une tâche ne peut pas être créée sans client.</p><p class="error" role="alert"></p>
    <div class="acts"><button class="btn small" type="submit">Ajouter</button><button class="btn ghost small" type="button" data-act="cancel-task">Annuler</button></div></form>`;
  const column = ([id, label]) => { const items = tasks.filter((t) => t.col === id); return `<section class="card kcol" data-col="${id}" aria-label="${label}"><div class="kcol-head"><h2 class="h-s">${label}</h2><span class="count">${items.length}</span>
      <button class="icon-btn" data-act="add-task" data-id="${id}" aria-label="Ajouter une tâche dans ${label}">${icon('plus')}</button></div>
      ${items.map(card).join('')}${S.newTaskCol === id ? form(id) : `<button class="kadd" data-act="add-task" data-id="${id}">${icon('plus')}Ajouter une tâche</button>`}</section>`; };
  return topbar('Projets', `${all.length} tâche${all.length > 1 ? 's' : ''} · chaque tâche est reliée à un client`,
    `<select class="input" data-change="board-filter" aria-label="Filtrer par client"><option value="0">Tous les clients</option>${D().clients.filter((c) => all.some((t) => t.client_id === c.id)).map((c) => `<option value="${c.id}" ${S.boardFilter === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><button class="btn" data-act="add-task" data-id="todo">Nouvelle tâche</button>`)
    + `<div class="board">${COLS.map(column).join('')}</div>`;
}

const COMPANY_FIELDS = [['name', 'Raison sociale'], ['legal', 'Forme juridique'], ['siren', 'SIREN'], ['siret', 'SIRET du siège'], ['vat', 'TVA intracommunautaire'], ['naf', 'Code NAF'], ['seat', 'Siège'], ['rcs', 'Greffe (RCS)'], ['capital', 'Capital social'], ['created', 'Date de création'], ['manager', 'Dirigeant'], ['email', 'E-mail']];
const BILLING_FIELDS = [['delay', 'Délai de paiement'], ['deposit', 'Acompte par défaut'], ['minimum', 'Minimum de facturation'], ['vat_rate', 'Taux de TVA']];
// Google Agenda (API, lecture et écriture) : client OAuth, connexion, choix des agendas affichés.
function googleSection() {
  const g = D().google || {};
  let body;
  if (!g.configured) {
    body = `<p class="caption">Colle l'identifiant et le code secret du client OAuth créé dans Google Cloud. URI de redirection autorisée à déclarer :</p>
      <div class="list-row"><code class="label-m">${esc(g.redirect_uri || '')}</code><button type="button" class="icon-btn" data-act="copy-email" data-email="${esc(g.redirect_uri || '')}" aria-label="Copier l'URI">${icon('copy')}</button></div>
      <button class="btn" type="button" data-act="g-client">Renseigner le client OAuth</button>`;
  } else if (!g.connected) {
    body = `<p class="caption">Client OAuth enregistré. Connecte ton compte : Google affichera un avertissement « application non validée », c'est normal pour un outil personnel (Paramètres avancés › Accéder à Environnement Cete).</p>
      <div class="acts-row"><button class="btn" type="button" data-act="g-connect">Connecter Google Agenda</button><button class="btn ghost" type="button" data-act="g-client">Modifier le client OAuth</button></div>`;
  } else {
    body = `${(g.calendars || []).map((c) => `<div class="list-row"><span class="cal-legend" data-css="--c:${c.color}"></span><span class="stack"><span class="label-m">${esc(c.name)}</span><span class="caption">${c.primary ? 'Agenda principal · ' : ''}${c.writable ? 'Lecture et écriture' : 'Lecture seule'}</span></span>
        <button type="button" class="toggle" role="switch" aria-checked="${c.on ? 'true' : 'false'}" aria-label="Afficher ${esc(c.name)}" data-act="g-toggle" data-id="${esc(c.id)}"></button></div>`).join('') || empty('Aucun agenda.')}
      <div class="acts-row"><button class="btn secondary small" type="button" data-act="g-refresh">Actualiser la liste</button><button class="btn ghost small" type="button" data-act="g-client">Client OAuth</button><button class="btn danger small" type="button" data-act="g-disconnect">Déconnecter</button></div>`;
  }
  return `<section class="card" id="agendas"><div class="card-head"><h2 class="h-s">Google Agenda</h2><span class="aside">${g.connected ? 'Connecté · ' + esc(g.email) : g.configured ? 'Non connecté' : 'À configurer'}</span></div>${body}</section>`;
}
function googleClientModal() {
  const g = D().google || {};
  modal({ title: 'Client OAuth Google', values: { client_id: g.client_id || '' }, submit: 'Enregistrer',
    fields: [{ name: 'client_id', label: 'ID client', wide: true, required: true, placeholder: '…apps.googleusercontent.com' },
      { name: 'client_secret', label: g.configured ? 'Code secret du client (laisser vide pour garder l\'actuel)' : 'Code secret du client', type: 'password', wide: true }],
    note: 'Le code secret est chiffré sur le serveur et ne sera plus affiché.',
    onSubmit: async (v) => { const r = await api('google_client', v); S.data.google = r.google; render(); } });
}
async function googleAfterRedirect() {
  const m = /[?&]google=([^&]*)/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, '', '#/configuration');
  const msg = decodeURIComponent(m[1]);
  if (msg === 'ok') { toast('Google Agenda connecté.'); } else toast(msg, true);
}

function viewConfig() {
  const st = D().settings, co = st.company || {}, bi = st.billing || {};
  const fields = (group, defs, values) => defs.map(([k, label]) => `<label class="field"><span>${label}</span><input class="input" name="${group}.${k}" value="${esc(values[k] ?? '')}"></label>`).join('');
  const conn = (st.connections || []).map((c, i) => `<div class="list-row"><span class="avatar dark">${esc(c.name[0])}</span><span class="stack"><span class="label-m">${esc(c.name)}</span><span class="caption">${esc(c.detail)}</span></span>
    <span class="label-m">${c.on ? 'Connecté' : 'Désactivé'}</span><button type="button" class="toggle" role="switch" aria-checked="${c.on ? 'true' : 'false'}" aria-label="${esc(c.name)}" data-act="toggle-pref" data-group="connections" data-id="${i}"></button></div>`).join('');
  const notif = (st.notifications || []).map((n, i) => `<div class="pref"><span class="stack"><span class="label-m">${esc(n.name)}</span><span class="caption">${esc(n.detail)}</span></span>
    <button type="button" class="toggle" role="switch" aria-checked="${n.on ? 'true' : 'false'}" aria-label="${esc(n.name)}" data-act="toggle-pref" data-group="notifications" data-id="${i}"></button></div>`).join('');
  return `<form id="config-form">${topbar('Configuration', 'Entreprise, facturation, connexions et notifications', `<button class="btn ghost" type="button" data-act="config-cancel">Annuler</button><button class="btn" type="submit">Enregistrer</button>`)}</form>
    <div class="settings"><nav class="card subnav" aria-label="Sections">${[['entreprise', 'Entreprise'], ['facturation', 'Facturation'], ['agendas', 'Agendas'], ['messagerie', 'Messagerie'], ['connexions', 'Connexions'], ['notifications', 'Notifications'], ['compte', 'Compte et sécurité']].map(([id, l], i) => `<a href="#/configuration" data-act="scroll" data-id="${id}" class="${i ? '' : 'on'}">${l}</a>`).join('')}</nav>
    <div class="col grow">
      <section class="card" id="entreprise"><div class="card-head"><h2 class="h-s">Entreprise</h2></div><div class="form-grid">${fields('company', COMPANY_FIELDS, co)}</div></section>
      <section class="card" id="facturation"><div class="card-head"><h2 class="h-s">Facturation</h2></div><div class="form-grid">${fields('billing', BILLING_FIELDS, bi)}</div></section>
      ${googleSection()}
      ${MAIL.configSection()}
      <div class="row"><section class="card grow" id="connexions"><div class="card-head"><h2 class="h-s">Connexions</h2></div>${conn || empty('Aucune connexion déclarée.')}
          <p class="note">Repères déclaratifs. Seule la lecture de Tiime alimente l'application, via la tâche planifiée de Claude.</p></section>
        <section class="card grow" id="notifications"><div class="card-head"><h2 class="h-s">Notifications</h2></div>${notif || empty('Aucune préférence.')}
          <p class="note">Préférences enregistrées. L'envoi d'e-mails n'est pas encore branché.</p></section></div>
      <section class="card" id="compte"><div class="card-head"><h2 class="h-s">Compte et sécurité</h2><span class="aside">${esc(S.user.email)}</span></div>
        <form id="account-form" class="form-grid" novalidate>
          <label class="field"><span>Nom affiché</span><input class="input" name="name" value="${esc(S.user.name)}" autocomplete="name"></label>
          <label class="field"><span>Mot de passe actuel (pour en changer)</span><input class="input" type="password" name="current" autocomplete="current-password"></label>
          <label class="field"><span>Nouveau mot de passe (12 caractères minimum)</span><input class="input" type="password" name="password" autocomplete="new-password" minlength="12"></label>
          <label class="field"><span>Confirmation</span><input class="input" type="password" name="confirm" autocomplete="new-password"></label>
          <p class="error wide" role="alert"></p>
          <div class="wide topbar"><div class="actions"><button class="btn secondary" type="submit">Mettre à jour le compte</button><button class="btn secondary" type="button" data-act="export-json">Exporter les données</button><button class="btn secondary" type="button" data-act="import">Importer des données</button></div>
            <button class="btn danger" type="button" data-act="logout">Se déconnecter</button></div></form></section>
    </div></div>`;
}

// ---------- Espace personnel ----------
// Documents chiffrés sur le serveur (copie du dossier Dropbox « Espace_Personnel »). Aperçus floutés par défaut,
// numéros masqués : chacun est demandé au serveur seulement au clic (œil ou copie), puis remasqué en quittant la page.
const docUrl = (id, dl = false) => `api/index.php?r=doc_file&id=${id}${dl ? '&dl=1' : ''}`;
const fileSize = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(b / 1e3))} Ko`);
function docCats() {
  const docs = D().documents || [], list = (D().doc_categories || []).map((c) => ({ ...c }));
  for (const d of docs) if (!list.some((c) => c.name === (d.category || 'Divers'))) list.push({ id: null, name: d.category || 'Divers' });
  return list;
}
function viewPerso() {
  const docs = D().documents || [], nums = D().doc_numbers || [];
  const cats = docCats();
  const numRow = (n) => {
    const shown = Object.prototype.hasOwnProperty.call(S.docRevealed, n.id);
    return `<div class="list-row cred doc-num"><button class="stack" data-act="edit-docnum" data-id="${n.id}" title="Modifier"><span class="caption">${esc(n.label)}</span>
        <span class="cred-pass">${!n.has_value ? '<span class="muted">À renseigner</span>' : `<span class="secret ${shown ? '' : 'masked'}">${shown ? esc(S.docRevealed[n.id]) : '•••• •••• ••••'}</span>`}</span></button>
      ${!n.has_value ? '' : `<span class="cred-tools"><button class="icon-btn" data-act="docnum-reveal" data-id="${n.id}" aria-pressed="${shown}" aria-label="${shown ? 'Masquer' : 'Afficher'} : ${esc(n.label)}" title="${shown ? 'Masquer' : 'Afficher'}">${icon(shown ? 'eye-off' : 'eye')}</button>
        <button class="icon-btn" data-act="docnum-copy" data-id="${n.id}" aria-label="Copier : ${esc(n.label)}" title="Copier">${icon('copy')}</button></span>`}</div>`;
  };
  const card = (d) => {
    const img = d.mime.startsWith('image/') && d.mime !== 'image/heic';
    return `<article class="card doc">
      <button class="doc-thumb ${S.showDocs ? '' : 'blur'}" data-act="doc-view" data-id="${d.id}" aria-label="Voir ${esc(d.name)}">${img ? `<img src="${docUrl(d.id)}&v=${encodeURIComponent(d.updated_at || '')}" alt="" loading="lazy">` : `<span class="doc-icon">${icon('file')}<b>${esc(d.mime === 'application/pdf' ? 'PDF' : d.mime)}</b></span>`}</button>
      <div class="doc-head"><span class="stack"><span class="label-m">${esc(d.name)}</span><span class="caption">${esc(d.filename)} · ${fileSize(d.size)}</span></span>
        <span class="cred-tools"><button class="icon-btn" data-act="doc-view" data-id="${d.id}" aria-label="Voir ${esc(d.name)}" title="Voir">${icon('eye')}</button>
          <a class="icon-btn" href="${docUrl(d.id, true)}" download aria-label="Télécharger ${esc(d.name)}" title="Télécharger">${icon('download')}</a>
          <button class="icon-btn" data-act="edit-doc" data-id="${d.id}" aria-label="Modifier ${esc(d.name)}" title="Modifier">${icon('pen')}</button></span></div>
      ${nums.filter((n) => n.document_id === d.id).map(numRow).join('')}
      <button class="kadd more" data-act="new-docnum" data-id="${d.id}">${icon('plus')}Ajouter un numéro</button></article>`;
  };
  const section = (c, i) => {
    const list = docs.filter((d) => (d.category || 'Divers') === c.name);
    const tools = c.id ? `<span class="cred-tools">
        <button class="icon-btn" data-act="doccat-move" data-id="${c.id}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Monter ${esc(c.name)}" title="Monter">${icon('up')}</button>
        <button class="icon-btn" data-act="doccat-move" data-id="${c.id}" data-dir="1" ${i === cats.length - 1 ? 'disabled' : ''} aria-label="Descendre ${esc(c.name)}" title="Descendre">${icon('down')}</button>
        <button class="icon-btn" data-act="edit-doccat" data-id="${c.id}" aria-label="Modifier la catégorie ${esc(c.name)}" title="Renommer ou supprimer">${icon('pen')}</button></span>` : '';
    return `<section class="doc-cat" id="doccat-${i}" data-cat="${i}"><div class="doc-cat-head"><h2 class="h-s">${esc(c.name)} <span class="caption">${list.length}</span></h2>${tools}</div>
      <div class="doc-grid">${list.map(card).join('')}<button class="doc-add" data-act="new-doc" data-cat="${esc(c.name)}">${icon('plus')}<span>Ajouter un document</span><span class="caption">PDF, PNG, JPEG, WebP ou HEIC</span></button></div></section>`;
  };
  const nav = cats.length ? `<nav class="doc-nav" aria-label="Catégories">${cats.map((c, i) => `<button data-act="doccat-jump" data-id="${i}">${esc(c.name)}</button>`).join('')}
      <button class="doc-nav-new" data-act="new-doccat">${icon('plus')}Catégorie</button></nav>` : '';
  return topbar('Espace personnel', 'Documents chiffrés sur le serveur',
    `<button class="btn secondary" data-act="docs-toggle" aria-pressed="${!S.showDocs}">${icon(S.showDocs ? 'eye-off' : 'eye')}${S.showDocs ? 'Masquer les aperçus' : 'Afficher les aperçus'}</button>
     <button class="btn" data-act="new-doc">${icon('plus')}Ajouter un document</button>`)
    + nav
    + (cats.length ? cats.map(section).join('')
      : `<section class="card">${empty('Aucune catégorie pour le moment.')}<button class="kadd more" data-act="new-doccat">${icon('plus')}Créer une catégorie</button></section>`);
}
function docJump(i) {
  const sec = document.getElementById(`doccat-${i}`);
  if (!sec) return;
  const nav = $('.doc-nav');
  window.scrollTo({ top: sec.getBoundingClientRect().top + window.scrollY - (nav ? nav.offsetHeight + 16 : 16), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
/** Menu des catégories : surligne la catégorie visible pendant le défilement. */
function persoAfter(app) {
  const nav = $('.doc-nav', app);
  if (!nav) return;
  const btns = [...nav.querySelectorAll('[data-act="doccat-jump"]')];
  const secs = [...app.querySelectorAll('.doc-cat')];
  const update = () => {
    if (route() !== 'perso') { window.removeEventListener('scroll', update); return; }
    const y = nav.getBoundingClientRect().bottom + 40;
    let cur = 0;
    secs.forEach((s, i) => { if (s.getBoundingClientRect().top <= y) cur = i; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = secs.length - 1;
    btns.forEach((b, i) => b.setAttribute('aria-current', i === cur ? 'true' : 'false'));
    nav.classList.toggle('stuck', nav.getBoundingClientRect().top <= 1);
  };
  window.removeEventListener('scroll', S.persoScroll || (() => {}));
  S.persoScroll = update;
  window.addEventListener('scroll', update, { passive: true });
  update();
}
async function apiUpload(route, fd) {
  let res;
  try { res = await fetch(`api/index.php?r=${route}`, { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF': S.csrf || '' }, body: fd }); } catch { throw new Error('Connexion au serveur impossible.'); }
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && S.user) { S.user = null; boot(); }
  if (!res.ok) throw new Error(json.error || (res.status === 413 ? 'Fichier trop volumineux pour le serveur.' : 'Erreur inattendue.'));
  return json;
}
const DOC_ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp,image/heic,.heic';
function docModal(d, category) {
  const catOptions = docCats().map((c) => [c.name, c.name]);
  modal({ title: d ? d.name : 'Nouveau document', submit: d ? 'Enregistrer' : 'Ajouter',
    values: d ? { name: d.name, category: d.category || 'Divers' } : { category: category || catOptions[0]?.[0] || '' },
    fields: [
      { name: 'file', label: d ? 'Remplacer le fichier (facultatif)' : 'Fichier', type: 'file', accept: DOC_ACCEPT, required: !d, wide: true },
      { name: 'name', label: 'Nom', wide: true, placeholder: d ? '' : 'Repris du nom du fichier si vide' },
      { name: 'category', label: 'Catégorie', type: 'select', options: [...catOptions, ['__new', '+ Nouvelle catégorie…']], required: true },
      { name: 'new_category', label: 'Nom de la nouvelle catégorie', placeholder: 'Logement, Impôts…' }],
    note: 'Le fichier est chiffré sur le serveur (20 Mo maximum).',
    onSubmit: async (v) => {
      const cat = v.category === '__new' ? (v.new_category || '').trim() : v.category;
      if (!cat) throw new Error('Donne un nom à la nouvelle catégorie.');
      const file = v.file instanceof File && v.file.size ? v.file : null;
      if (file && file.size > 20e6) throw new Error('Fichier trop volumineux (20 Mo maximum).');
      if (!d && !file) throw new Error('Choisis un fichier.');
      const fd = new FormData();
      if (file) {
        fd.append('file', file);
        if (d) fd.append('id', d.id); else { fd.append('name', v.name || ''); fd.append('category', cat); }
        await apiUpload('doc_upload', fd);
      }
      if (d) await api('doc_save', { id: d.id, name: v.name || d.name, category: cat });
      toast(d ? 'Document mis à jour.' : 'Document ajouté.');
      await reload();
    },
    onDelete: d && (async () => { await api('doc_delete', { id: d.id }); await reload(); }) });
  const root = $('#modal-root'), sel = $('select[name=category]', root), extra = $('input[name=new_category]', root)?.closest('.field');
  const sync = () => { extra.hidden = sel.value !== '__new'; if (!extra.hidden) $('input', extra).focus(); };
  sel.addEventListener('change', sync); extra.hidden = true;
  const fileIn = $('input[type=file]', root), nameIn = $('input[name=name]', root);
  fileIn.addEventListener('change', () => { const f = fileIn.files[0]; if (f && !nameIn.value.trim()) nameIn.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim(); });
}
function docCatModal(c) {
  const count = c ? (D().documents || []).filter((d) => (d.category || 'Divers') === c.name).length : 0;
  modal({ title: c ? 'Catégorie' : 'Nouvelle catégorie', submit: c ? 'Enregistrer' : 'Créer', values: c ? { name: c.name } : {},
    fields: [{ name: 'name', label: 'Nom', required: true, wide: true, placeholder: 'Logement, Impôts, Véhicule…' }],
    note: c ? (count ? `Supprimer n'est possible qu'une fois vide (${count} document${count > 1 ? 's' : ''} dedans).` : 'Catégorie vide : elle peut être supprimée.') : 'Elle s\'ajoute à la fin de la page et au menu.',
    onSubmit: async (v) => { await api('doc_category', { id: c?.id, name: v.name }); await reload(); },
    onDelete: c && (async () => { await api('doc_category_delete', { id: c.id }); await reload(); }) });
}
function docViewer(d) {
  if (!d.mime.startsWith('image/') || d.mime === 'image/heic') { window.open(docUrl(d.id), '_blank', 'noopener'); return; }
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-back"><div class="card modal doc-viewer" role="dialog" aria-modal="true" aria-label="${esc(d.name)}">
    <div class="card-head"><h2 class="h-m">${esc(d.name)}</h2><span class="cred-tools"><a class="btn secondary small" href="${docUrl(d.id, true)}" download>${icon('download')}Télécharger</a><button class="btn ghost small" data-close>Fermer</button></span></div>
    <img src="${docUrl(d.id)}" alt="${esc(d.name)}"></div></div>`;
  const close = () => { root.innerHTML = ''; };
  $('[data-close]', root).onclick = close;
  $('.modal-back', root).addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-back')) close(); });
  document.addEventListener('keydown', function esc_(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc_); } });
  $('[data-close]', root).focus();
}
function docNumModal(n, docId) {
  modal({ title: n ? n.label : 'Nouveau numéro', values: n ? { label: n.label } : {}, submit: n ? 'Enregistrer' : 'Ajouter',
    fields: [{ name: 'label', label: 'Libellé', wide: true, required: true, placeholder: 'N° de carte, N° de sécurité sociale, IBAN…' },
      { name: 'value', label: n?.has_value ? 'Numéro (laisser vide pour garder l\'actuel)' : 'Numéro', type: 'password', wide: true }],
    note: 'Le numéro est chiffré sur le serveur et ne s\'affiche qu\'à la demande.',
    onSubmit: async (v) => { await api('doc_number', { ...v, id: n?.id, document_id: n?.document_id ?? docId }); delete S.docRevealed[n?.id]; await reload(); },
    onDelete: n && (async () => { await api('doc_number_delete', { id: n.id }); await reload(); }) });
}
async function docReveal(id) { const r = await api('doc_reveal', { id }); return r.value; }

// ---------- Rendu ----------
const VIEWS = { dashboard: viewDashboard, comptabilite: viewCompta, clients: viewClients, projets: viewProjets, calendrier: () => CAL.view(), propositions: () => PROPS.view(), cms: () => SITE.view(), mail: () => MAIL.view(), perso: viewPerso, configuration: viewConfig };
function render() {
  const app = $('#app');
  const focusKey = document.activeElement?.dataset?.change;
  app.innerHTML = shell(VIEWS[route()]());
  applyDynamicStyles(app);
  document.title = route() === 'dashboard' ? 'Dashboard' : `${NAV.find((n) => n[0] === route())[1]} — Dashboard`;
  if (route() === 'calendrier') CAL.after(app);
  if (route() === 'dashboard') CAL.todayAfter(app);
  if (route() === 'perso') persoAfter(app);
  if (route() === 'propositions') PROPS.after(app);
  if (route() === 'cms') SITE.after(app);
  if (route() === 'mail') MAIL.after(app);
  MAIL.tick();
  if (S.newTaskCol) $('.knew input[name=title]')?.focus();
  else if (focusKey) $(`[data-change="${focusKey}"]`)?.focus();
}

// ---------- Infobulles ----------
// Au survol (ou au clavier) de n'importe quelle icône de l'application, son action s'affiche.
// Le texte vient du title / aria-label de l'icône ; le title est mis de côté pour éviter la bulle native en double.
const TIP_SCOPE = '#app, #modal-root, .mctx';
const TIP_ICONS = '.icon-btn, .mtog, .mstar, .check, .mx, [data-fmt], .mmsg-fold, .toggle';
let tipEl = null, tipFor = null, tipT = null;
const tipTarget = (node) => {
  const el = node?.closest?.('button, a, [role="checkbox"]');
  if (!el || !el.closest(TIP_SCOPE)) return null;
  const label = el.dataset.tip || el.getAttribute('title') || el.getAttribute('aria-label');
  if (!label) return null;
  return el.matches(TIP_ICONS) || !el.innerText.trim() ? el : null; // icône seule (texte absent ou masqué)
};
function tipShow(el) {
  if (el.hasAttribute('title')) { el.dataset.tip = el.getAttribute('title'); el.removeAttribute('title'); }
  const label = el.dataset.tip || el.getAttribute('aria-label');
  if (!label || !el.isConnected) return;
  if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.setAttribute('role', 'tooltip'); document.body.appendChild(tipEl); }
  tipEl.textContent = label;
  tipEl.classList.remove('on', 'below');
  const r = el.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  const below = r.top - h - 8 < 4;
  tipEl.classList.toggle('below', below);
  tipEl.style.left = `${Math.round(Math.max(6, Math.min(window.innerWidth - w - 6, r.left + r.width / 2 - w / 2)))}px`;
  tipEl.style.top = `${Math.round(below ? r.bottom + 8 : r.top - h - 8)}px`;
  requestAnimationFrame(() => tipEl?.classList.add('on'));
}
function tipHide() { clearTimeout(tipT); tipFor = null; tipEl?.classList.remove('on'); }
document.addEventListener('mouseover', (e) => {
  const el = tipTarget(e.target);
  if (el === tipFor) return;
  tipHide();
  if (!el) return;
  tipFor = el;
  if (el.hasAttribute('title')) { el.dataset.tip = el.getAttribute('title'); el.removeAttribute('title'); }
  tipT = setTimeout(() => { if (tipFor === el) tipShow(el); }, 350);
});
document.addEventListener('focusin', (e) => { const el = tipTarget(e.target); if (el && el.matches(':focus-visible')) { tipFor = el; tipShow(el); } });
document.addEventListener('focusout', tipHide);
document.addEventListener('mousedown', tipHide, true);
document.addEventListener('scroll', tipHide, true);
window.addEventListener('hashchange', tipHide);

// ---------- Fenêtres de saisie ----------
function modal({ title, fields, values = {}, submit = 'Enregistrer', onSubmit, onDelete, note }) {
  const root = $('#modal-root');
  const control = (f) => {
    const v = values[f.name] ?? f.value ?? '';
    if (f.type === 'checkbox') return `<span class="check"><input type="checkbox" name="${f.name}" ${v === true || v === 'on' || v === 1 ? 'checked' : ''}></span>`;
    if (f.type === 'file') return `<input class="input" name="${f.name}" type="file" ${f.accept ? `accept="${esc(f.accept)}"` : ''} ${f.required ? 'required' : ''}>`;
    if (f.type === 'textarea') return `<textarea class="input" name="${f.name}" rows="${f.rows || 5}" placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea>`;
    if (f.type === 'select') return `<select class="input" name="${f.name}" ${f.required ? 'required' : ''}>${f.placeholder ? `<option value="">${f.placeholder}</option>` : ''}${f.options.map(([val, lab]) => `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
    return `<input class="input" name="${f.name}" type="${f.type || 'text'}" value="${esc(v)}" ${f.required ? 'required' : ''} ${f.step ? `step="${f.step}"` : ''} placeholder="${esc(f.placeholder || '')}">`;
  };
  root.innerHTML = `<div class="modal-back"><form class="card modal" role="dialog" aria-modal="true" aria-label="${esc(title)}" novalidate><h2 class="h-m">${esc(title)}</h2>
    <div class="form-grid">${fields.map((f) => f.type === 'checkbox'
      ? `<label class="checkline ${f.wide ? 'wide' : ''}"><input type="checkbox" name="${f.name}" ${[true, 'on', 1].includes(values[f.name] ?? f.value) ? 'checked' : ''}><span>${esc(f.label)}</span></label>`
      : `<label class="field ${f.wide ? 'wide' : ''}"><span>${esc(f.label)}</span>${control(f)}</label>`).join('')}</div>
    ${note ? `<p class="caption">${esc(note)}</p>` : ''}<p class="error" role="alert"></p>
    <div class="acts">${onDelete ? '<button type="button" class="btn danger small left" data-del>Supprimer</button>' : ''}<button type="button" class="btn ghost" data-close>Annuler</button><button class="btn" type="submit">${esc(submit)}</button></div></form></div>`;
  const form = $('form', root), close = () => { root.innerHTML = ''; };
  const back = $('.modal-back', root);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  $('[data-close]', root).onclick = close;
  form.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  const fail = (e) => { $('.error', form).textContent = e.message; };
  if (onDelete) {
    let armed = false;
    $('[data-del]', root).onclick = async (e) => {
      if (!armed) { armed = true; e.target.textContent = 'Confirmer la suppression'; return; }
      try { await onDelete(); close(); } catch (err) { fail(err); }
    };
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const out = Object.fromEntries(new FormData(form));
    try { await onSubmit(out); close(); } catch (err) { fail(err); }
  };
  ($('input, select', form))?.focus();
}
const clientOptions = () => D().clients.map((c) => [c.id, c.name]);

function invoiceModal(inv, clientId) {
  if (!D().clients.length) return toast('Crée d\'abord un client : une facture est toujours reliée à un client.', true);
  modal({ title: inv ? 'Facture' : 'Nouvelle facture', values: inv || { client_id: clientId || '', status: 'a_facturer', date: '' },
    note: 'Aide-mémoire relié au client : la facture officielle reste émise dans Tiime.',
    fields: [{ name: 'client_id', label: 'Client', type: 'select', options: clientOptions(), placeholder: 'Choisir un client', required: true, wide: true },
      { name: 'label', label: 'Objet', wide: true, placeholder: 'Site vitrine, solde après acompte' }, { name: 'amount_ht', label: 'Montant HT (€)', type: 'number', step: '0.01', required: true },
      { name: 'status', label: 'Statut', type: 'select', options: Object.entries(INV_STATUS).map(([k, v]) => [k, v[0]]) }, { name: 'number', label: 'Numéro (Tiime)' }, { name: 'date', label: 'Date', type: 'date' }],
    onSubmit: (v) => save('invoices', { ...v, id: inv?.id }), onDelete: inv && (async () => { await api('delete', { entity: 'invoices', id: inv.id }); await reload(); }) });
}
function clientModal(c) {
  modal({ title: c ? 'Modifier le client' : 'Nouveau client', values: c || { status: 'actif', tone: 'forest' },
    fields: [{ name: 'name', label: 'Nom', required: true, wide: true }, { name: 'contact', label: 'Contact facturation' }, { name: 'email', label: 'E-mail', type: 'email' },
      { name: 'status', label: 'Statut', type: 'select', options: Object.entries(CLIENT_STATUS).map(([k, v]) => [k, v[0]]) },
      { name: 'tone', label: 'Couleur de la pastille', type: 'select', options: [['forest', 'Bleu'], ['taupe', 'Violet'], ['light', 'Clair'], ['dark', 'Charcoal']] },
      { name: 'initials', label: 'Initiales', placeholder: 'Automatiques' }],
    note: c ? 'Supprimer un client supprime aussi ses factures et ses tâches. CA et encours viennent de Tiime.' : 'CA et encours seront renseignés par la lecture de Tiime.',
    onSubmit: async (v) => { const r = await api('save', { entity: 'clients', row: { ...v, id: c?.id } }); S.clientId = Number(r.row.id); await reload(); },
    onDelete: c && (async () => { await api('delete', { entity: 'clients', id: c.id }); S.clientId = null; await reload(); }) });
}
function taskModal(t) {
  modal({ title: 'Tâche', values: { ...t, amount: t.amount ?? '', notes: t.notes ?? '' },
    fields: [{ name: 'title', label: 'Titre', required: true, wide: true }, { name: 'client_id', label: 'Client (obligatoire)', type: 'select', options: clientOptions(), required: true },
      { name: 'col', label: 'Colonne', type: 'select', options: COLS }, { name: 'tag', label: 'Étiquette', type: 'select', options: [['', 'Aucune'], ...Object.keys(TAGS).map((x) => [x, x])] },
      { name: 'due_date', label: 'Échéance ou date', type: 'date' }, { name: 'amount', label: 'Montant HT (€), vide = à chiffrer', type: 'number', step: '0.01' },
      { name: 'notes', label: 'Notes', type: 'textarea', wide: true, placeholder: 'Brief, liens, points à valider…' }],
    onSubmit: (v) => save('tasks', { ...v, id: t.id }), onDelete: async () => { await api('delete', { entity: 'tasks', id: t.id }); await reload(); } });
}
function simpleModal(entity, title, fields, row, defaults = {}) {
  modal({ title, values: row || defaults, fields, onSubmit: (v) => save(entity, { ...v, id: row?.id }),
    onDelete: row && (async () => { await api('delete', { entity, id: row.id }); await reload(); }) });
}
const TX_FIELDS = [{ name: 'label', label: 'Libellé', required: true, wide: true }, { name: 'category', label: 'Catégorie', wide: true }, { name: 'date', label: 'Date', type: 'date', required: true }, { name: 'amount', label: 'Montant TTC (négatif = sortie)', type: 'number', step: '0.01', required: true }];
const SUB_FIELDS = [{ name: 'name', label: 'Libellé', required: true }, { name: 'amount', label: 'Montant mensuel (€)', type: 'number', step: '0.01', required: true }, { name: 'usage_label', label: 'Précision (loyer, abonnement, assurance…)', wide: true }];
const OPT_FIELDS = [{ name: 'title', label: 'Action', required: true, wide: true }, { name: 'detail', label: 'Détail', wide: true }, { name: 'gain', label: 'Enjeu', placeholder: '700 à 1 000 €' }, { name: 'position', label: 'Rang', type: 'number', step: '1' }];

// ---------- Import et export ----------
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
function exportCsv() {
  const rows = [['Type', 'Date', 'Numéro', 'Client ou libellé', 'Objet ou catégorie', 'Montant', 'Statut']];
  D().invoices.forEach((i) => rows.push(['Facture', i.date || '', i.number, clientById(i.client_id)?.name || '', i.label, String(i.amount_ht).replace('.', ','), INV_STATUS[i.status]?.[0] || i.status]));
  D().transactions.forEach((t) => rows.push(['Transaction', t.date, '', t.label, t.category, String(t.amount).replace('.', ','), '']));
  download(`cete-comptabilite-${isoToday()}.csv`, '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}
function exportJson() {
  const name = (id) => clientById(id)?.name || '';
  const d = D();
  const out = { clients: d.clients.map(({ id, ...c }) => c), invoices: d.invoices.map(({ id, client_id, ...i }) => ({ client: name(client_id), ...i })), tasks: d.tasks.map(({ id, client_id, ...t }) => ({ client: name(client_id), ...t })),
    transactions: d.transactions.map(({ id, ...t }) => t), subscriptions: d.subscriptions.map(({ id, ...x }) => x), optimisations: d.optimisations.map(({ id, ...o }) => o),
    settings: { company: d.settings.company, billing: d.settings.billing, connections: d.settings.connections, notifications: d.settings.notifications }, snapshot: d.settings.snapshot };
  download(`cete-donnees-${isoToday()}.json`, JSON.stringify(out, null, 1), 'application/json');
}
function pickFile(accept) {
  return new Promise((resolve) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => resolve(i.files[0] || null); i.click(); });
}
async function importFile() {
  const file = await pickFile('.json,.csv,application/json,text/csv');
  if (!file) return;
  const text = await file.text();
  if (/\.json$/i.test(file.name)) {
    const data = JSON.parse(text);
    await api('import', data);
    await reload();
    return toast('Données importées. Le contenu précédent des listes fournies a été remplacé.');
  }
  // CSV clients : nom ; contact ; e-mail (une ligne par client, en-tête facultatif)
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.split(/[;,]/).map((c) => c.trim().replace(/^"|"$/g, ''))).filter((l) => l[0]);
  if (/^(nom|name|client)$/i.test(lines[0]?.[0] || '')) lines.shift();
  const known = new Set(D().clients.map((c) => c.name.toLowerCase()));
  let n = 0;
  for (const [name, contact = '', email = ''] of lines) {
    if (known.has(name.toLowerCase())) continue;
    await api('save', { entity: 'clients', row: { name, contact, email } }); n++;
  }
  await reload();
  toast(`${n} client${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''}${lines.length - n ? `, ${lines.length - n} déjà présent${lines.length - n > 1 ? 's' : ''}` : ''}.`);
}
async function pickLogo(id) {
  const file = await pickFile('image/png,image/jpeg,image/webp,image/svg+xml');
  if (!file) return;
  if (file.size > 280000) return toast('Logo trop lourd : 280 Ko maximum.', true);
  const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  await save('clients', { id, logo: dataUrl });
}

// ---------- Extension Chrome « Dashboard — Tiime » ----------
// L'extension (tools/tiime-extension) lit Tiime dans un onglet de fond et renvoie la lecture ici ; la page l'enregistre avec la session.
const TIIME = {
  ext: () => !!document.documentElement.dataset.ceteTiime,
  read: () => new Promise((resolve) => {
    const id = Math.random().toString(36).slice(2);
    const timer = setTimeout(() => { window.removeEventListener('cete:tiime-result', on); resolve({ error: 'Tiime ne répond pas (délai dépassé). Réessaie dans un instant.' }); }, 120000);
    function on(e) {
      let r; try { r = JSON.parse(e.detail); } catch { return; }
      if (r.id !== id) return;
      clearTimeout(timer); window.removeEventListener('cete:tiime-result', on); resolve(r);
    }
    window.addEventListener('cete:tiime-result', on);
    window.dispatchEvent(new CustomEvent('cete:tiime-request', { detail: id }));
  }),
};

// ---------- Actions ----------
const byId = (list, id) => D()[list].find((x) => x.id === Number(id));
const ACTIONS = {
  logout: async () => { await api('logout', {}); MAIL.clearStore(); S.user = null; S.data = null; boot(); },
  forgot: () => { $('#login-sub').textContent = 'Le mot de passe se change dans Configuration une fois connecté. S\'il est perdu, il faut réinitialiser le compte depuis l\'hébergement (voir README).'; },
  sync: async () => {
    if (!TIIME.ext()) { await api('sync_request', {}); await reload(); toast('Demande enregistrée. Claude relit Tiime au prochain passage de la tâche planifiée, puis les chiffres se mettent à jour ici.'); return; }
    if (S.tiimeBusy) return;
    S.tiimeBusy = true; render();
    try {
      const r = await TIIME.read();
      if (r.error) { toast(r.error, true); return; }
      const res = await api('sync', r.payload);
      const st = res.stats || {};
      const extra = st.tasks_created ? ` · ${st.tasks_created} tâche${st.tasks_created > 1 ? 's' : ''} créée${st.tasks_created > 1 ? 's' : ''} dans Projets` : '';
      toast(`Données Tiime à jour : ${st.invoices || 0} factures, ${st.drafts || 0} brouillon${(st.drafts || 0) > 1 ? 's' : ''}${extra}.`);
    } catch (e) { toast(e.message || 'La lecture de Tiime a échoué.', true); }
    finally { S.tiimeBusy = false; await reload(); }
  },
  'new-invoice': (id) => invoiceModal(null, Number(id) || null),
  'edit-invoice': (id) => invoiceModal(byId('invoices', id)),
  'toggle-opt': (id) => { const o = byId('optimisations', id); return save('optimisations', { id: o.id, done: o.done ? 0 : 1 }); },
  'toggle-task': (id) => { const t = byId('tasks', id); return save('tasks', { id: t.id, col: t.col === 'done' ? 'doing' : 'done' }); },
  'open-client': (id) => { S.clientId = Number(id); },
  'select-client': (id) => { S.clientId = Number(id); S.revealed = {}; render(); },
  'new-client': () => clientModal(null),
  'edit-client': (id) => clientModal(byId('clients', id)),
  logo: (id) => pickLogo(Number(id)),
  'toggle-ca': () => { S.showCA = !S.showCA; render(); },
  import: importFile,
  export: exportCsv,
  'export-json': exportJson,
  'tx-filter': (id) => { S.txFilter = id; S.limits.tx = 12; render(); },
  'new-cred': (id) => credModal(null, Number(id)),
  'edit-cred': (id) => credModal(byId('credentials', id), null),
  reveal: async (id) => { id = Number(id); if (Object.prototype.hasOwnProperty.call(S.revealed, id)) delete S.revealed[id]; else await revealPass(id); render(); },
  'copy-pass': async (id) => { id = Number(id); const had = Object.prototype.hasOwnProperty.call(S.revealed, id); const p = await revealPass(id); if (!had) delete S.revealed[id]; await navigator.clipboard.writeText(p); toast('Mot de passe copié.'); },
  'docs-toggle': () => { S.showDocs = !S.showDocs; render(); },
  'doc-view': (id) => docViewer((D().documents || []).find((d) => d.id === Number(id))),
  'new-docnum': (id) => docNumModal(null, Number(id)),
  'new-doc': (id, el) => docModal(null, el?.dataset.cat),
  'edit-doc': (id) => docModal((D().documents || []).find((d) => d.id === Number(id))),
  'new-doccat': () => docCatModal(null),
  'edit-doccat': (id) => docCatModal((D().doc_categories || []).find((c) => c.id === Number(id))),
  'doccat-move': async (id, el) => { await api('doc_category_move', { id: Number(id), dir: Number(el.dataset.dir) }); await reload(); },
  'doccat-jump': (id) => docJump(id),
  'edit-docnum': (id) => docNumModal((D().doc_numbers || []).find((n) => n.id === Number(id))),
  'docnum-reveal': async (id) => { id = Number(id); if (Object.prototype.hasOwnProperty.call(S.docRevealed, id)) delete S.docRevealed[id]; else S.docRevealed[id] = await docReveal(id); render(); },
  'docnum-copy': async (id) => { await navigator.clipboard.writeText(await docReveal(Number(id))); toast('Numéro copié.'); },
  'g-client': () => googleClientModal(),
  'g-connect': async () => { const r = await api('google_auth', {}); location.href = r.url; },
  'g-toggle': async (id, el) => { const r = await api('google_toggle', { id, on: el.getAttribute('aria-checked') !== 'true' }); S.data.google = r.google; CAL.reset(); render(); },
  'g-refresh': async () => { const r = await api('google_refresh', {}); S.data.google = r.google; CAL.reset(); render(); toast('Liste des agendas actualisée.'); },
  'g-disconnect': async (id, el) => { if (el.dataset.armed !== '1') { el.dataset.armed = '1'; el.textContent = 'Confirmer la déconnexion'; return; } const r = await api('google_disconnect', {}); S.data.google = r.google; CAL.reset(); render(); },
  'copy-email': async (id, el) => { await navigator.clipboard.writeText(el.dataset.email); toast('Adresse copiée.'); },
  'edit-links': (id) => linksModal(clientById(Number(id))),
  'edit-billing': (id) => billingModal(clientById(Number(id))),
  'new-contact': (id) => contactModal(null, Number(id)),
  'edit-contact': (id) => contactModal((D().contacts || []).find((x) => x.id === Number(id))),
  more: (id, el) => { S.limits[id] += Number(el.dataset.step); render(); },
  'new-tx': () => simpleModal('transactions', 'Nouvelle transaction', TX_FIELDS, null, { date: isoToday() }),
  'edit-tx': (id) => simpleModal('transactions', 'Transaction', TX_FIELDS, byId('transactions', id)),
  'new-sub': () => simpleModal('subscriptions', 'Nouvelle charge mensuelle', SUB_FIELDS, null, { active: 1 }),
  'edit-sub': (id) => simpleModal('subscriptions', 'Charge mensuelle', SUB_FIELDS, byId('subscriptions', id)),
  'toggle-sub': (id) => { const x = byId('subscriptions', id); return save('subscriptions', { id: x.id, active: x.active ? 0 : 1 }); },
  'new-opt': () => simpleModal('optimisations', 'Nouvelle action', OPT_FIELDS, null, { position: D().optimisations.length + 1 }),
  'add-task': (id) => { if (!D().clients.length) return toast('Crée d\'abord un client : chaque tâche est reliée à un client.', true); S.newTaskCol = id; render(); },
  'cancel-task': () => { S.newTaskCol = null; render(); },
  'edit-task': (id) => taskModal(byId('tasks', id)),
  'toggle-pref': async (id, el) => { const list = D().settings[el.dataset.group]; list[Number(id)].on = !list[Number(id)].on; await api('settings', { k: el.dataset.group, v: list }); render(); },
  'config-cancel': () => reload(),
  scroll: (id, el) => { $$('.subnav a').forEach((a) => a.classList.toggle('on', a === el)); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = ACTIONS[el.dataset.act] || CAL.actions[el.dataset.act] || PROPS.actions[el.dataset.act] || SITE.actions[el.dataset.act] || MAIL.actions[el.dataset.act];
  if (!act) return;
  if (el.dataset.act === 'scroll') e.preventDefault();
  guard(act)(el.dataset.id, el);
});
document.addEventListener('click', (e) => { const m = e.target.closest('a[data-mail]'); if (m) navigator.clipboard.writeText(m.dataset.mail).then(() => toast('Adresse copiée : colle-la avec ⌘V dans « À ».'), () => {}); }, true);
document.addEventListener('click', (e) => { const a = e.target.closest('a[data-web]'); if (a && e.altKey) { e.preventDefault(); window.open(a.dataset.web, '_blank', 'noopener'); } }, true);
document.addEventListener('input', (e) => { if (e.target.matches('[data-search-input]')) filterClients(e.target.value); });
document.addEventListener('change', guard(async (e) => {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  if (el.dataset.change === 'board-filter') { S.boardFilter = Number(el.value); render(); }
  if (el.dataset.change === 'client-contact') { await save('clients', { id: Number(el.dataset.id), contact: el.value }); toast('Contact enregistré.'); }
}));
document.addEventListener('submit', guard(async (e) => {
  const form = e.target;
  if (form.closest('#modal-root')) return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(form));
  const err = $('.error', form);
  const show = (m) => { if (err) err.textContent = m; else toast(m, true); };
  try {
    if (form.id === 'login-form') {
      const r = await api('login', { email: v.email, password: v.password, remember: !!v.remember });
      S.user = r.user; S.csrf = r.csrf; S.showCA = false; S.data = await api('data'); render();
    } else if (form.id === 'setup-form') {
      if (!form.reportValidity()) return;
      await api('setup', v);
      toast('Installation terminée. Connecte-toi avec ton nouveau compte.');
      boot();
    } else if (form.dataset.form === 'new-task') {
      if (!v.client_id) return show('Choisis un client : une tâche ne peut pas être créée sans client.');
      if (!v.title.trim()) return show('Indique un titre.');
      const col = form.dataset.col;
      await api('save', { entity: 'tasks', row: { title: v.title, client_id: v.client_id, col, tag: col === 'doing' ? 'En cours' : 'Normale', position: D().tasks.length + 1 } });
      S.newTaskCol = null; await reload();
    } else if (form.id === 'config-form') {
      const st = { company: {}, billing: {} };
      $$('.settings input[name*="."]').forEach((i) => { const [g, k] = i.name.split('.'); st[g][k] = i.value.trim(); });
      await api('settings', { k: 'company', v: st.company });
      await api('settings', { k: 'billing', v: st.billing });
      await reload(); toast('Configuration enregistrée.');
    } else if (form.id === 'account-form') {
      if (v.password && v.password !== v.confirm) return show('La confirmation ne correspond pas au nouveau mot de passe.');
      await api('account', { name: v.name, current: v.current, password: v.password });
      S.user.name = v.name.trim() || S.user.name; render(); toast('Compte mis à jour.');
    }
  } catch (ex) { show(ex.message); }
}));

// Glisser-déposer du kanban
let dragId = null;
document.addEventListener('dragstart', (e) => { const c = e.target.closest?.('.kcard'); if (!c) return; dragId = Number(c.dataset.id); c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragId)); });
document.addEventListener('dragend', () => { dragId = null; $$('.dragging, .over').forEach((x) => x.classList.remove('dragging', 'over')); });
document.addEventListener('dragover', (e) => { const col = e.target.closest?.('.kcol'); if (!col || !dragId) return; e.preventDefault(); $$('.kcol.over').forEach((x) => x !== col && x.classList.remove('over')); col.classList.add('over'); });
document.addEventListener('drop', guard(async (e) => {
  const col = e.target.closest?.('.kcol');
  if (!col || !dragId) return;
  e.preventDefault();
  const id = dragId, target = col.dataset.col;
  const before = e.target.closest('.kcard');
  const ids = $$('.kcard', col).map((c) => Number(c.dataset.id)).filter((x) => x !== id);
  const at = before ? ids.indexOf(Number(before.dataset.id)) : -1;
  if (at >= 0) ids.splice(at, 0, id); else ids.push(id);
  await api('reorder', { items: ids.map((x, i) => ({ id: x, col: target, position: i + 1 })) });
  await reload();
}));

// Point d'entrée de la lecture Tiime (appelé par la tâche planifiée depuis la session connectée).
window.ceteSync = async (payload) => { const r = await api('sync', payload); await reload(); return r; };
// La lecture arrive de l'onglet Tiime par window.name (rien ne transite par l'adresse de la page).
window.ceteSyncFromName = async () => { if (!window.name.startsWith('CETE:')) return { error: 'aucune lecture en attente' }; const p = JSON.parse(window.name.slice(5)); window.name = ''; return window.ceteSync(p); };
window.ceteSyncRequested = () => D()?.settings.sync_request?.requestedAt || null;

const CAL = window.CeteCalendar;
CAL.init({ S, api, esc, icon, empty, topbar, render, route, modal, toast, isoToday, applyDynamicStyles, D: () => D(), MONTHS, MONTHS_SHORT });
const PROPS = window.CeteProposals;
PROPS.init({ S, api, apiUpload, esc, icon, empty, topbar, render, modal, toast, guard, badge, isoToday, D: () => D() });
const SITE = window.CeteSite;
SITE.init({ S, api, apiUpload, esc, icon, empty, topbar, render, modal, toast, guard, D: () => D(), reload });
const MAIL = window.CeteMail;
MAIL.init({ S, api, apiUpload, esc, icon, empty, topbar, render, route, modal, toast, guard, applyDynamicStyles, avatar, badge, clientById, D: () => D(), reload,
  refresh: async () => { S.data = await api('data'); } });

window.addEventListener('hashchange', () => { if (S.user && S.data) { S.newTaskCol = null; S.revealed = {}; S.docRevealed = {}; S.showDocs = true; render(); window.scrollTo(0, 0); } });

async function boot() {
  const app = $('#app');
  try {
    const st = await api('status');
    S.user = st.user; S.csrf = st.csrf;
    if (!st.installed) { app.innerHTML = viewSetup(); return; }
    if (!st.user) { app.innerHTML = viewLogin(); window.ceteBackground?.($('.login-photo canvas'), 1); return; }
    S.data = await api('data');
    render();
    googleAfterRedirect();
  } catch (e) { app.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
}
boot();
})();
