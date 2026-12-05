// Environnement Cete — page Calendrier : agendas Google (adresse iCal secrète, lecture seule).
// Vues jour, 3 jours, semaine et mois. Les événements arrivent du serveur en heure de Paris.
'use strict';

window.CeteCalendar = (() => {
  const H = 48; // hauteur d'une heure (px)
  const DAYS_SHORT = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
  const VIEWS = [['day', 'Jour', 1], ['3days', '3 jours', 3], ['week', 'Semaine', 7], ['month', 'Mois', 0]];
  let ctx; // { S, api, esc, icon, empty, topbar, render, MONTHS, MONTHS_SHORT, isoToday, toast, D }
  const st = { view: 'week', date: null, cache: {}, loading: null, error: '', scroll: null };
  try { st.view = localStorage.getItem('cete.cal.view') || 'week'; } catch { /* stockage indisponible */ }

  // ---------- Dates (chaînes AAAA-MM-JJ, calculées à midi pour ignorer les changements d'heure) ----------
  const d0 = (iso) => new Date(`${iso}T12:00:00`);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const add = (s, n) => { const d = d0(s); d.setDate(d.getDate() + n); return iso(d); };
  const addMonths = (s, n) => { const d = d0(s); d.setDate(1); d.setMonth(d.getMonth() + n); return iso(d); };
  const dow = (s) => (d0(s).getDay() + 6) % 7; // 0 = lundi
  const monday = (s) => add(s, -dow(s));
  const mins = (t) => Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16));
  const hhmm = (t) => t.slice(11, 16).replace(':', ' h ').replace(/ h 00$/, ' h');

  function range() {
    const d = st.date;
    if (st.view === 'day') return [d, add(d, 1)];
    if (st.view === '3days') return [d, add(d, 3)];
    if (st.view === 'week') { const m = monday(d); return [m, add(m, 7)]; }
    const first = monday(d.slice(0, 8) + '01');
    return [first, add(first, 42)];
  }

  function title() {
    const { MONTHS } = ctx;
    const [a, b] = range();
    const last = add(b, -1);
    const da = d0(a), dl = d0(last);
    if (st.view === 'month') { const m = d0(st.date); return `${MONTHS[m.getMonth()]} ${m.getFullYear()}`; }
    if (st.view === 'day') return `${['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][da.getDay()]} ${da.getDate()} ${MONTHS[da.getMonth()]} ${da.getFullYear()}`;
    if (da.getMonth() === dl.getMonth()) return `${da.getDate()} – ${dl.getDate()} ${MONTHS[da.getMonth()]} ${da.getFullYear()}`;
    return `${da.getDate()} ${ctx.MONTHS_SHORT[da.getMonth()]} – ${dl.getDate()} ${ctx.MONTHS_SHORT[dl.getMonth()]} ${dl.getFullYear()}`;
  }

  // ---------- Données ----------
  async function load(fresh = false) {
    const [a, b] = range();
    const key = `${a}_${b}`;
    if (!fresh && (st.cache[key] || st.loading === key)) return;
    st.loading = key;
    try {
      const r = await ctx.api('calendar', { from: a, to: b, fresh });
      st.cache[key] = r.events;
      st.error = r.errors?.length ? `Lecture impossible : ${r.errors.join(', ')}.` : '';
    } catch (e) {
      st.error = e.message;
      st.cache[key] = st.cache[key] || [];
    } finally {
      if (st.loading === key) st.loading = null;
    }
    if (ctx.route() === 'calendrier') ctx.render();
  }
  const events = () => { const [a, b] = range(); return st.cache[`${a}_${b}`]; };
  const calOf = (e) => (ctx.D().calendars || []).find((c) => c.id === e.cal) || { name: '', color: '#8fa98b' };
  const color = (e) => calOf(e).color;

  // Lien de création dans Google Agenda, créneau d'une heure prérempli.
  function createUrl(day, minute) {
    if (day == null) return 'https://calendar.google.com/calendar/r/eventedit';
    const t = (m) => `${day.replace(/-/g, '')}T${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}00`;
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&ctz=Europe%2FParis&dates=${t(minute)}%2F${t(Math.min(minute + 60, 1439))}`;
  }
  const dayUrl = (s) => { const d = d0(s); return `https://calendar.google.com/calendar/r/day/${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };

  // ---------- Vue grille horaire (jour, 3 jours, semaine) ----------
  // Répartit en colonnes les événements qui se chevauchent.
  function layout(list) {
    const items = list.map((e) => ({ e, s: e._s, en: Math.max(e._e, e._s + 20) })).sort((x, y) => x.s - y.s || y.en - x.en);
    let cluster = [], clusterEnd = -1;
    const flush = () => { const n = Math.max(...cluster.map((i) => i.col)) + 1; cluster.forEach((i) => { i.n = n; }); cluster = []; };
    for (const it of items) {
      if (it.s >= clusterEnd && cluster.length) flush();
      const cols = [];
      cluster.forEach((o) => { if (o.en > it.s) cols[o.col] = true; });
      it.col = cols.findIndex((x) => !x); if (it.col < 0) it.col = cols.length;
      cluster.push(it); clusterEnd = Math.max(clusterEnd, it.en);
    }
    if (cluster.length) flush();
    return items;
  }

  function timeGrid(days) {
    const { esc } = ctx;
    const evs = events() || [];
    const today = ctx.isoToday();
    const perDay = days.map((day) => {
      const next = add(day, 1);
      const all = evs.filter((e) => e.allDay && e.start < next && e.end > day);
      const timed = evs.filter((e) => !e.allDay && e.start.slice(0, 10) <= day && (e.end.slice(0, 10) > day || (e.end.slice(0, 10) === day && e.end > e.start) || e.start === e.end && e.start.slice(0, 10) === day))
        .map((e) => ({ ...e, _s: e.start.slice(0, 10) < day ? 0 : mins(e.start), _e: e.end.slice(0, 10) > day ? 1440 : mins(e.end) }));
      return { day, all, timed: layout(timed) };
    });
    const head = perDay.map(({ day }) => { const d = d0(day); return `<button class="cal-dayhead ${day === today ? 'today' : ''}" data-act="cal-goto" data-id="${day}"><span class="overline">${DAYS_SHORT[dow(day)]}</span><b>${d.getDate()}</b></button>`; }).join('');
    const hasAll = perDay.some((p) => p.all.length);
    const allRow = hasAll ? `<div class="cal-allday"><span class="cal-gutter caption">Journée</span>${perDay.map(({ all }) => `<div class="cal-allcol">${all.map((e) => chip(e)).join('')}</div>`).join('')}</div>` : '';
    const hours = Array.from({ length: 24 }, (_, h) => `<span class="cal-hour" data-css="top:${h * H}px">${h ? `${h} h` : ''}</span>`).join('');
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const cols = perDay.map(({ day, timed }) => `<div class="cal-col ${day === today ? 'today' : ''}" data-day="${day}">
      ${timed.map(({ e, col, n }) => `<button class="cal-ev ${e._e - e._s < 45 ? 'short' : ''}" data-act="cal-event" data-id="${esc(e.id)}"
          data-css="top:${e._s / 60 * H}px;height:${Math.max(e._e - e._s, 20) / 60 * H - 2}px;left:calc(${col / n * 100}% + 2px);width:calc(${100 / n}% - 4px);--c:${color(e)}">
          <b>${esc(e.title)}</b><span>${e.start.slice(0, 10) === day ? hhmm(e.start) : ''}${e.start.slice(0, 10) === day && e.end.slice(0, 10) === day ? ' – ' + hhmm(e.end) : ''}${e.location ? ' · ' + esc(e.location) : ''}</span></button>`).join('')}
      ${day === today ? `<i class="cal-now" data-css="top:${nowMin / 60 * H}px"></i>` : ''}</div>`).join('');
    return `<div class="cal-time" data-cols="${days.length}">
      <div class="cal-head"><span class="cal-gutter"></span>${head}</div>${allRow}
      <div class="cal-scroll" tabindex="0" aria-label="Grille horaire"><div class="cal-body" data-css="height:${24 * H}px"><div class="cal-hours">${hours}</div>${cols}</div></div></div>`;
  }

  function chip(e, withTime = false) {
    const { esc } = ctx;
    return `<button class="cal-chip ${e.allDay ? 'all' : ''}" data-act="cal-event" data-id="${esc(e.id)}" data-css="--c:${color(e)}" title="${esc(e.title)}">${withTime && !e.allDay ? `<span class="t">${e.start.slice(11, 16)}</span>` : ''}${esc(e.title)}</button>`;
  }

  // ---------- Vue mois ----------
  function monthGrid() {
    const [a] = range();
    const evs = events() || [];
    const today = ctx.isoToday();
    const month = st.date.slice(0, 7);
    const cells = Array.from({ length: 42 }, (_, i) => {
      const day = add(a, i);
      const next = add(day, 1);
      const list = evs.filter((e) => (e.allDay ? e.start < next && e.end > day : e.start.slice(0, 10) === day || (e.start.slice(0, 10) < day && e.end.slice(0, 10) >= day && e.end > `${day}T00:00`)));
      const shown = list.slice(0, 3);
      return `<div class="cal-cell ${day.slice(0, 7) !== month ? 'out' : ''} ${day === today ? 'today' : ''}">
        <button class="cal-num" data-act="cal-goto" data-id="${day}" aria-label="Voir le ${d0(day).getDate()}">${d0(day).getDate()}</button>
        ${shown.map((e) => chip(e, true)).join('')}${list.length > 3 ? `<button class="cal-more" data-act="cal-goto" data-id="${day}">+ ${list.length - 3} autre${list.length - 3 > 1 ? 's' : ''}</button>` : ''}</div>`;
    }).join('');
    return `<div class="cal-month"><div class="cal-mhead">${DAYS_SHORT.map((d) => `<span class="overline">${d}</span>`).join('')}</div><div class="cal-mgrid">${cells}</div></div>`;
  }

  // ---------- Page ----------
  function view() {
    const { esc, icon, topbar } = ctx;
    st.date = st.date || ctx.isoToday();
    const cals = ctx.D().calendars || [];
    const create = `<a class="btn" href="${createUrl()}" target="_blank" rel="noopener noreferrer">Nouvel événement</a>`;
    if (!cals.length) {
      return topbar('Calendrier', 'Synchronisé avec Google Agenda', '') + `<section class="card cal-empty"><h2 class="h-s">Connecte ton Google Agenda</h2>
        <p class="caption">Dans Google Agenda : ⚙ Paramètres › ton agenda (à gauche) › « Intégrer l'agenda » › copie l'<b>Adresse secrète au format iCal</b>. Colle-la ensuite dans Configuration › Agendas. Tu peux ajouter plusieurs agendas.</p>
        <button class="btn" data-act="cal-setup">Ajouter un agenda</button></section>`;
    }
    const evs = events();
    if (!evs) load();
    const [a] = range();
    const body = st.view === 'month' ? monthGrid() : timeGrid(Array.from({ length: VIEWS.find((v) => v[0] === st.view)[2] }, (_, i) => add(a, i)));
    const legend = cals.map((c) => `<span class="cal-legend" data-css="--c:${c.color}">${esc(c.name)}</span>`).join('');
    return topbar('Calendrier', `Google Agenda · ${legend ? cals.length + ' agenda' + (cals.length > 1 ? 's' : '') : ''}${st.error ? ' · ' + esc(st.error) : ''}`, create)
      + `<section class="card cal">
        <div class="cal-bar">
          <div class="cal-nav"><button class="btn secondary small" data-act="cal-today">Aujourd'hui</button>
            <button class="icon-btn flip" data-act="cal-prev" aria-label="Période précédente">${icon('chevron')}</button><button class="icon-btn" data-act="cal-next" aria-label="Période suivante">${icon('chevron')}</button>
            <h2 class="h-s">${esc(title())}</h2>${!evs || st.loading ? '<span class="caption">Chargement…</span>' : ''}</div>
          <div class="cal-tools">${legend}<button class="icon-btn" data-act="cal-refresh" aria-label="Actualiser" title="Actualiser depuis Google Agenda">${icon('refresh')}</button>
            <div class="seg" role="tablist" aria-label="Vue">${VIEWS.map(([id, l]) => `<button role="tab" aria-selected="${st.view === id}" data-act="cal-view" data-id="${id}">${l}</button>`).join('')}</div></div>
        </div>${body}</section>`;
  }

  // Après rendu : position de défilement (8 h par défaut, ou là où on était).
  function after(root) {
    const sc = root.querySelector('.cal-scroll');
    if (!sc) return;
    if (st.scroll == null) { const now = new Date(); st.scroll = Math.max(0, Math.max(0, Math.min(8, now.getHours() - 1)) * H - 12); }
    sc.scrollTop = st.scroll;
    sc.addEventListener('scroll', () => { st.scroll = sc.scrollTop; }, { passive: true });
    sc.addEventListener('dblclick', (e) => {
      const col = e.target.closest('.cal-col');
      if (!col || e.target.closest('.cal-ev')) return;
      const y = e.clientY - col.getBoundingClientRect().top;
      window.open(createUrl(col.dataset.day, Math.floor(y / H * 2) * 30), '_blank', 'noopener');
    });
  }

  function detail(id) {
    const { esc, icon } = ctx;
    const e = (events() || []).find((x) => x.id === id);
    if (!e) return;
    const c = calOf(e);
    const when = e.allDay
      ? (add(e.start, 1) === e.end ? longDay(e.start) + ' · journée entière' : `${longDay(e.start)} → ${longDay(add(e.end, -1))}`)
      : (e.start.slice(0, 10) === e.end.slice(0, 10) ? `${longDay(e.start.slice(0, 10))} · ${hhmm(e.start)} – ${hhmm(e.end)}` : `${longDay(e.start.slice(0, 10))} ${hhmm(e.start)} → ${longDay(e.end.slice(0, 10))} ${hhmm(e.end)}`);
    const desc = esc(e.description).replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="modal-back"><div class="card modal cal-detail" role="dialog" aria-modal="true" aria-label="${esc(e.title)}">
      <div class="cal-dtitle"><i data-css="--c:${c.color}"></i><h2 class="h-m">${esc(e.title)}</h2></div>
      <p class="label-m">${esc(when)}</p>
      ${e.location ? `<p class="caption">${icon('globe')} <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.location)}" target="_blank" rel="noopener noreferrer">${esc(e.location)}</a></p>` : ''}
      ${e.description ? `<p class="cal-desc">${desc}</p>` : ''}
      <p class="caption">${esc(c.name)}</p>
      <div class="acts"><button type="button" class="btn ghost" data-close>Fermer</button><a class="btn" href="${esc(e.url || dayUrl(e.start.slice(0, 10)))}" target="_blank" rel="noopener noreferrer">Ouvrir dans Google Agenda</a></div></div></div>`;
    ctx.applyDynamicStyles(root);
    const close = () => { root.innerHTML = ''; };
    root.querySelector('[data-close]').onclick = close;
    root.querySelector('.modal-back').addEventListener('mousedown', (ev) => { if (ev.target.classList.contains('modal-back')) close(); });
    root.querySelector('.modal').addEventListener('keydown', (ev) => { if (ev.key === 'Escape') close(); });
    root.querySelector('[data-close]').focus();
  }
  const longDay = (s) => { const d = d0(s); return `${['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][d.getDay()]} ${d.getDate()} ${ctx.MONTHS[d.getMonth()]}`; };

  function move(dir) {
    if (st.view === 'month') st.date = addMonths(st.date, dir);
    else st.date = add(st.date, dir * VIEWS.find((v) => v[0] === st.view)[2]);
    ctx.render();
  }

  const actions = {
    'cal-view': (id) => {
      const [a, b] = range(), t = ctx.isoToday();
      if (st.view !== 'month') st.date = t >= a && t < b ? t : a;
      else if (!(t.slice(0, 7) === st.date.slice(0, 7))) st.date = st.date.slice(0, 8) + '01';
      else st.date = t;
      st.view = id; try { localStorage.setItem('cete.cal.view', id); } catch { /* */ } ctx.render(); },
    'cal-prev': () => move(-1),
    'cal-next': () => move(1),
    'cal-today': () => { st.date = ctx.isoToday(); st.scroll = null; ctx.render(); },
    'cal-goto': (id) => { st.date = id; if (st.view === 'month') st.view = 'day'; ctx.render(); },
    'cal-refresh': async () => { st.cache = {}; await load(true); ctx.toast('Agenda actualisé.'); },
    'cal-event': (id) => detail(id),
    'cal-setup': () => { location.hash = '#/configuration'; setTimeout(() => document.getElementById('agendas')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); },
  };

  // Raccourcis clavier sur la page : ← → T, J/3/S/M.
  document.addEventListener('keydown', (e) => {
    if (!ctx || ctx.route() !== 'calendrier' || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.querySelector('#modal-root .modal')) return;
    const k = e.key.toLowerCase();
    if (k === 'arrowleft') move(-1); else if (k === 'arrowright') move(1); else if (k === 't') actions['cal-today']();
    else if (k in { j: 1, 3: 1, s: 1, m: 1 }) actions['cal-view']({ j: 'day', 3: '3days', s: 'week', m: 'month' }[k]);
  });

  return { init: (c) => { ctx = c; }, view, after, actions, reset: () => { st.cache = {}; } };
})();
