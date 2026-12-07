// Environnement Cete — page Calendrier : Google Agenda (API, lecture et écriture).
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
  const gcals = () => (ctx.D().google?.connected ? ctx.D().google.calendars : []) || [];
  const allCals = () => gcals().filter((c) => c.on).map((c) => ({ ...c, id: 'g:' + c.id }));
  const writable = () => gcals().filter((c) => c.writable);
  const calOf = (e) => allCals().find((c) => c.id === e.cal) || { name: '', color: '#93b4f5' };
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
      ${timed.map(({ e, col, n }) => `<button class="cal-ev ${e._e - e._s < 45 ? 'short' : ''} ${e.editable && e.start.slice(0, 10) === e.end.slice(0, 10) ? 'drag' : ''}" data-act="cal-event" data-id="${esc(e.id)}"
          data-css="top:${e._s / 60 * H}px;height:${Math.max(e._e - e._s, 20) / 60 * H - 2}px;left:calc(${col / n * 100}% + 2px);width:calc(${100 / n}% - 4px);--c:${color(e)}">
          <b>${esc(e.title)}</b><span>${e.start.slice(0, 10) === day ? hhmm(e.start) : ''}${e.start.slice(0, 10) === day && e.end.slice(0, 10) === day ? ' – ' + hhmm(e.end) : ''}${e.location ? ' · ' + esc(e.location) : ''}</span>${e.editable && e.start.slice(0, 10) === e.end.slice(0, 10) ? '<i class="cal-resize" aria-hidden="true"></i>' : ''}</button>`).join('')}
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
    const cals = allCals();
    const create = writable().length ? `<button class="btn" data-act="cal-new">Nouvel événement</button>` : `<a class="btn" href="${createUrl()}" target="_blank" rel="noopener noreferrer">Nouvel événement</a>`;
    if (!ctx.D().google?.connected) {
      return topbar('Calendrier', 'Synchronisé avec Google Agenda', '') + `<section class="card cal-empty"><h2 class="h-s">Connecte ton Google Agenda</h2>
        <p class="caption">Configuration › Agendas › « Connecter Google Agenda » : tes agendas s'affichent ici et tu peux créer, modifier, déplacer ou supprimer des événements.</p>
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
      const m = Math.floor(y / H * 4) * 15;
      if (writable().length) eventModal(null, { day: col.dataset.day, minute: m });
      else window.open(createUrl(col.dataset.day, m), '_blank', 'noopener');
    });
    dragSetup(sc);
  }

  function detail(id) {
    const { esc, icon } = ctx;
    const e = [...(events() || []), ...(T.list || [])].find((x) => x.id === id);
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
      ${e.meet ? `<p><a class="btn secondary small" href="${esc(e.meet)}" target="_blank" rel="noopener noreferrer">Rejoindre la visio Google Meet</a></p>` : ''}
      ${e.organizer ? `<p class="caption">Organisé par ${esc(e.organizer)}</p>` : ''}
      ${(e.attendees || []).length ? `<div class="cal-guests"><span class="overline">${e.attendees.length} participant${e.attendees.length > 1 ? 's' : ''}</span>${e.attendees.map((a) => { const [t, c] = { accepted: ['Accepté', 'ok'], declined: ['Refusé', 'no'], tentative: ['Peut-être', ''] }[a.status] || ['En attente', 'wait']; return `<span class="cal-guest"><span>${esc(a.name || a.email)}${a.self ? ' (toi)' : ''}${a.organizer ? ' · organisateur' : ''}</span><span class="badge ${c}">${t}</span></span>`; }).join('')}</div>` : ''}
      <div class="acts">${e.editable ? '<button type="button" class="btn secondary left" data-edit>Modifier</button>' : ''}<button type="button" class="btn ghost" data-close>Fermer</button><a class="btn" href="${esc(e.url || dayUrl(e.start.slice(0, 10)))}" target="_blank" rel="noopener noreferrer">Ouvrir dans Google Agenda</a></div></div></div>`;
    ctx.applyDynamicStyles(root);
    const close = () => { root.innerHTML = ''; };
    root.querySelector('[data-close]').onclick = close;
    const ed = root.querySelector('[data-edit]'); if (ed) ed.onclick = () => { close(); eventModal(e); };
    root.querySelector('.modal-back').addEventListener('mousedown', (ev) => { if (ev.target.classList.contains('modal-back')) close(); });
    root.querySelector('.modal').addEventListener('keydown', (ev) => { if (ev.key === 'Escape') close(); });
    root.querySelector('[data-close]').focus();
  }
  // ---------- Création / modification (Google Agenda) ----------
  const pad = (n) => String(n).padStart(2, '0');
  const toTime = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
  function eventModal(e, slot) {
    const cals = writable();
    if (!cals.length) return;
    let v;
    if (e) {
      v = { title: e.title, gcal: e.gcal, allDay: e.allDay, location: e.location, description: e.description, notify: true,
        attendees: (e.attendees || []).filter((a) => !a.self).map((a) => a.email).join(', '),
        sd: e.start.slice(0, 10), st: e.allDay ? '09:00' : e.start.slice(11, 16), ed: e.allDay ? add(e.end, -1) : e.end.slice(0, 10), et: e.allDay ? '10:00' : e.end.slice(11, 16) };
    } else {
      const day = slot?.day || (st.date || ctx.isoToday());
      const m = slot?.minute ?? Math.min(23 * 60, (new Date().getHours() + 1) * 60);
      const em = slot?.endMinute ?? m + 60;
      v = { title: '', gcal: (cals.find((c) => c.primary) || cals[0]).id, allDay: false, location: '', description: '', attendees: '', meet: false, notify: true, sd: day, st: toTime(m), ed: em >= 1440 ? add(day, 1) : day, et: toTime(em % 1440) };
    }
    ctx.modal({ title: e ? 'Modifier l\'événement' : 'Nouvel événement', values: v, submit: e ? 'Enregistrer' : 'Créer',
      fields: [{ name: 'title', label: 'Titre', wide: true, required: true, placeholder: 'Rendez-vous, point client…' },
        { name: 'gcal', label: 'Agenda', type: 'select', wide: true, options: cals.map((c) => [c.id, c.name]) },
        { name: 'sd', label: 'Début', type: 'date', required: true }, { name: 'st', label: 'Heure', type: 'time', step: 300 },
        { name: 'ed', label: 'Fin', type: 'date', required: true }, { name: 'et', label: 'Heure', type: 'time', step: 300 },
        { name: 'allDay', label: 'Journée entière', type: 'checkbox', wide: true },
        { name: 'attendees', label: 'Invités (e-mails séparés par des virgules)', wide: true, placeholder: 'prenom@client.fr, …' },
        ...(e?.meet ? [] : [{ name: 'meet', label: 'Ajouter une visio Google Meet', type: 'checkbox' }]),
        { name: 'notify', label: e ? 'Prévenir les invités par e-mail' : 'Envoyer les invitations par e-mail', type: 'checkbox' },
        { name: 'location', label: 'Lieu', wide: true }, { name: 'description', label: 'Description', type: 'textarea', rows: 3, wide: true }],
      note: [e?.meet ? `Visio Google Meet : ${e.meet}` : '', e?.recurring ? 'Événement récurrent : seule cette occurrence est modifiée.' : ''].filter(Boolean).join(' · '),
      onSubmit: async (f) => {
        const allDay = f.allDay === 'on';
        const body = { gid: e?.gid, fromCal: e?.gcal, gcal: f.gcal, title: f.title, location: f.location, description: f.description, allDay,
          attendees: f.attendees, prevAttendees: e?.attendees || [], meet: f.meet === 'on', notify: f.notify === 'on',
          start: allDay ? f.sd : `${f.sd}T${f.st}`, end: allDay ? add(f.ed, 1) : `${f.ed}T${f.et}` };
        if (body.end <= body.start && !(allDay && body.end > body.start)) throw new Error('La fin doit être après le début.');
        const r = await ctx.api('event_save', body);
        await refreshNow(`${e ? 'Événement modifié' : 'Événement créé'}${r.notified ? (e ? ', invités prévenus' : ', invitations envoyées') : ''}${body.meet && r.meet ? ', visio Meet ajoutée' : ''}.`);
      },
      onDelete: e && (async () => {
        const guests = (e.attendees || []).some((a) => !a.self);
        await ctx.api('event_delete', { gcal: e.gcal, gid: e.gid, notify: guests });
        await refreshNow(guests ? 'Événement supprimé, invités prévenus.' : 'Événement supprimé.');
      }) });
  }
  async function refreshNow(msg) {
    st.cache = {}; T.day = null;
    if (ctx.route() === 'dashboard') { ctx.render(); if (msg) ctx.toast(msg); return; }
    await load(); if (msg) ctx.toast(msg);
  }

  // Cliquer-glisser sur une zone vide : sélectionne un créneau (au quart d'heure) puis ouvre « Nouvel événement ».
  function selectSlot(pe, col) {
    const top = col.getBoundingClientRect().top;
    const at = (y) => Math.max(0, Math.min(1440, Math.round((y - top) / H * 4) * 15));
    const a = Math.min(1425, Math.floor((pe.clientY - top) / H * 4) * 15);
    let b = a + 15, moved = false;
    const ghost = document.createElement('div');
    ghost.className = 'cal-select';
    const paint = () => { const s0 = Math.min(a, b), s1 = Math.max(a, b);
      ghost.style.top = s0 / 60 * H + 'px'; ghost.style.height = (s1 - s0) / 60 * H + 'px'; const lab = (m) => `${Math.floor(m / 60) % 24} h${m % 60 ? ' ' + pad(m % 60) : ''}`; ghost.textContent = `${lab(s0)} – ${lab(s1)}`; };
    const onMove = (me) => {
      if (!moved && Math.abs(me.clientY - pe.clientY) < 6) return;
      if (!moved) { moved = true; col.appendChild(ghost); document.body.classList.add('cal-selecting'); }
      const m = at(me.clientY);
      b = m === a ? a + 15 : (m > a ? Math.max(m, a + 15) : m);
      paint();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('cal-selecting');
      if (!moved) return; // simple clic : rien (double-clic = créneau d'une heure)
      suppressClick = true; setTimeout(() => { suppressClick = false; }, 0);
      const s0 = Math.min(a, b), s1 = Math.max(a, b);
      eventModal(null, { day: col.dataset.day, minute: s0, endMinute: s1 });
      const mr = document.getElementById('modal-root');
      const obs = new MutationObserver(() => { if (!mr.querySelector('.modal')) { ghost.remove(); obs.disconnect(); } }); obs.observe(mr, { childList: true });
    };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp);
    pe.preventDefault();
  }

  // Glisser pour déplacer (au quart d'heure, d'un jour à l'autre) ; poignée du bas pour changer la fin.
  let suppressClick = false;
  function dragSetup(sc) {
    sc.addEventListener('pointerdown', (pe) => {
      if (pe.button !== 0) return;
      const col = pe.target.closest('.cal-col');
      if (col && !pe.target.closest('.cal-ev') && writable().length) { selectSlot(pe, col); return; }
      const el = pe.target.closest('.cal-ev.drag');
      if (!el) return;
      const ev = (events() || []).find((x) => x.id === el.dataset.id);
      if (!ev) return;
      const resize = pe.target.classList.contains('cal-resize');
      const cols = [...sc.querySelectorAll('.cal-col')];
      const x0 = pe.clientX, y0 = pe.clientY;
      const top0 = el.offsetTop, h0 = el.offsetHeight;
      let moved = false, dMin = 0, dDay = 0;
      const onMove = (me) => {
        const dy = me.clientY - y0;
        if (!moved && Math.abs(dy) < 4 && Math.abs(me.clientX - x0) < 4) return;
        if (!moved) { moved = true; el.classList.add('dragging'); el.setPointerCapture(pe.pointerId); }
        dMin = Math.round(dy / H * 4) * 15;
        if (resize) { el.style.height = Math.max(H / 4, h0 + dMin / 60 * H) + 'px'; return; }
        el.style.top = (top0 + dMin / 60 * H) + 'px';
        const ci = cols.findIndex((c) => { const r = c.getBoundingClientRect(); return me.clientX >= r.left && me.clientX < r.right; });
        const c0 = cols.indexOf(el.parentElement);
        if (ci >= 0) { dDay = ci - c0; el.style.transform = `translateX(${cols[ci].getBoundingClientRect().left - cols[c0].getBoundingClientRect().left}px)`; }
      };
      const onUp = async () => {
        window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp);
        if (moved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); } // le clic qui suit un glisser n'ouvre pas le détail
        if (!moved || (!dMin && !dDay)) { if (moved) ctx.render(); return; }
        const shift = (t, dm, dd) => { const m = mins(t) + dm; const day = add(t.slice(0, 10), dd + Math.floor(m / 1440)); return `${day}T${toTime(((m % 1440) + 1440) % 1440)}`; };
        let start = ev.start, end = ev.end;
        if (resize) { end = shift(ev.end, dMin, 0); if (end <= start) end = shift(start, 15, 0); }
        else { start = shift(ev.start, dMin, dDay); end = shift(ev.end, dMin, dDay); }
        Object.assign(ev, { start, end }); ctx.render();
        const guests = (ev.attendees || []).some((a) => !a.self);
        try { await ctx.api('event_save', { gid: ev.gid, gcal: ev.gcal, allDay: false, start, end, moveOnly: 1, notify: guests }); await refreshNow(guests ? 'Horaire modifié, invités prévenus.' : ''); }
        catch (err) { ctx.toast(err.message, true); await refreshNow(); }
      };
      window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp);
    });
    sc.addEventListener('click', (ce) => { if (suppressClick) { ce.stopPropagation(); ce.preventDefault(); } }, true);
  }

  // ---------- Dashboard : la journée en cours sur une colonne ----------
  const TH = 44; // hauteur d'une heure dans la colonne du Dashboard (px)
  const T = { day: null, list: null, loading: false, error: '' };
  async function loadToday(day) {
    T.day = day; T.loading = true;
    try {
      const r = await ctx.api('calendar', { from: day, to: add(day, 1) });
      if (T.day !== day) return;
      T.list = r.events; T.error = r.errors?.length ? `Lecture impossible : ${r.errors.join(', ')}.` : '';
    } catch (e) { T.error = e.message; T.list = T.list || []; }
    T.loading = false;
    const box = document.getElementById('dash-cal');
    if (box && ctx.route() === 'dashboard') { box.innerHTML = todayBody(); ctx.applyDynamicStyles(box); todayAfter(box); }
  }
  function todayBody() {
    const { esc, icon } = ctx;
    const day = ctx.isoToday(), next = add(day, 1);
    if (!ctx.D().google?.connected) {
      return `<div class="dcal-head"><div class="stack"><p class="overline">Aujourd'hui</p><h2 class="h-s">${esc(longDay(day))}</h2></div></div>
        <p class="empty">Connecte Google Agenda pour voir ta journée ici.</p><div class="dcal-foot"><button class="btn secondary small" data-act="cal-setup">Connecter Google Agenda</button></div>`;
    }
    const evs = T.list || [];
    const all = evs.filter((e) => e.allDay && e.start < next && e.end > day);
    const timed = layout(evs.filter((e) => !e.allDay && e.start.slice(0, 10) <= day && e.end.slice(0, 10) >= day)
      .map((e) => ({ ...e, _s: e.start.slice(0, 10) < day ? 0 : mins(e.start), _e: e.end.slice(0, 10) > day ? 1440 : mins(e.end) }))
      .filter((e) => e._e > e._s || e.start === e.end));
    const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
    // Plage affichée : 8 h – 20 h, élargie aux événements de la journée.
    const h0 = Math.min(8, ...timed.map(({ e }) => Math.floor(e._s / 60))), h1 = Math.max(20, ...timed.map(({ e }) => Math.ceil(e._e / 60)));
    // Positions en multiples de --th (hauteur d'une heure), calculée par todayAfter selon la hauteur de la fenêtre.
    const top = (m) => `calc(var(--th) * ${(m / 60 - h0).toFixed(4)})`;
    const upcoming = timed.map(({ e }) => e).filter((e) => e._e > nowMin).length;
    const create = writable().length ? `<button class="icon-btn" data-act="cal-new" aria-label="Nouvel événement" title="Nouvel événement">${icon('plus')}</button>` : '';
    const hours = Array.from({ length: h1 - h0 + 1 }, (_, i) => `<span class="dcal-hour" data-css="top:calc(var(--th) * ${i})"><span>${h0 + i} h</span></span>`).join('');
    const blocks = timed.map(({ e, col, n }) => `<button class="cal-ev dcal-ev ${e._e - e._s < 45 ? 'short' : ''} ${e._e <= nowMin ? 'past' : ''}" data-act="cal-event" data-id="${esc(e.id)}"
        data-css="top:${top(e._s)};height:calc(var(--th) * ${(Math.max(e._e - e._s, 20) / 60).toFixed(4)} - 2px);left:calc(${col / n * 100}% + 2px);width:calc(${100 / n}% - 4px);--c:${color(e)}">
        <b>${esc(e.title)}</b><span>${e.start.slice(0, 10) === day ? hhmm(e.start) : ''}${e.end.slice(0, 10) === day ? ' – ' + hhmm(e.end) : ''}${e.location ? ' · ' + esc(e.location) : ''}</span></button>`).join('');
    const count = timed.length + all.length;
    return `<div class="dcal-head"><div class="stack"><p class="overline">Aujourd'hui</p><h2 class="h-s">${esc(longDay(day))}</h2>
        <p class="caption">${T.list ? (count ? `${count} événement${count > 1 ? 's' : ''}${upcoming ? ` · ${upcoming} à venir` : ''}` : 'Journée libre') : 'Chargement…'}${T.error ? ' · ' + esc(T.error) : ''}</p></div>
        <span class="cred-tools">${create}<a class="icon-btn" href="#/calendrier" aria-label="Ouvrir le calendrier" title="Ouvrir le calendrier">${icon('arrow-out')}</a></span></div>
      ${all.length ? `<div class="dcal-all">${all.map((e) => chip(e)).join('')}</div>` : ''}
      <div class="dcal-scroll" tabindex="0" aria-label="Agenda du jour"><div class="dcal-body" data-span="${h1 - h0}" data-css="--th:${TH}px;height:calc(var(--th) * ${h1 - h0} + 12px)">${hours}
        <div class="dcal-col">${blocks}${nowMin / 60 >= h0 && nowMin / 60 <= h1 ? `<i class="cal-now" data-css="top:${top(nowMin)}"></i>` : ''}</div></div></div>`;
  }
  function todayPanel() {
    const day = ctx.isoToday();
    if (ctx.D().google?.connected && (T.day !== day || (!T.list && !T.loading))) loadToday(day);
    return `<aside class="card dcal" id="dash-cal" aria-label="Agenda du jour">${todayBody()}</aside>`;
  }
  // Après rendu : la colonne se cale sur l'heure en cours (une heure avant).
  // Après rendu : la colonne occupe la hauteur de la fenêtre et les heures s'y répartissent (28 px minimum par heure, sinon défilement calé sur l'heure en cours).
  function todayAfter(root) {
    const panel = (root.id === 'dash-cal' ? root : root.querySelector('#dash-cal'));
    if (!panel) return;
    panel.style.setProperty('--dcal-top', `${Math.max(24, Math.round(panel.getBoundingClientRect().top + window.scrollY))}px`);
    const sc = panel.querySelector('.dcal-scroll'), body = panel.querySelector('.dcal-body');
    if (!sc || !body) return;
    const th = Math.max(28, (sc.clientHeight - 20) / Number(body.dataset.span || 12));
    body.style.setProperty('--th', `${th}px`);
    const now = panel.querySelector('.dcal-col .cal-now');
    if (now && sc.scrollHeight > sc.clientHeight + 1) sc.scrollTop = Math.max(0, now.offsetTop - th);
  }
  let resizeT;
  window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { const p = document.getElementById('dash-cal'); if (p && ctx?.route() === 'dashboard') todayAfter(p); }, 80); });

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
    'cal-new': () => eventModal(null, { day: ctx.route() === 'dashboard' ? ctx.isoToday() : st.date || ctx.isoToday(), minute: undefined }),
    'cal-setup': () => { location.hash = '#/configuration'; setTimeout(() => document.getElementById('agendas')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); },
  };

  // Raccourcis clavier sur la page : ← → T, J/3/S/M.
  document.addEventListener('keydown', (e) => {
    if (!ctx || ctx.route() !== 'calendrier' || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.querySelector('#modal-root .modal')) return;
    const k = e.key.toLowerCase();
    if (k === 'arrowleft') move(-1); else if (k === 'arrowright') move(1); else if (k === 't') actions['cal-today']();
    else if (k in { j: 1, 3: 1, s: 1, m: 1 }) actions['cal-view']({ j: 'day', 3: '3days', s: 'week', m: 'month' }[k]);
    else if (k === 'n' && writable().length) { e.preventDefault(); actions['cal-new'](); }
  });

  return { init: (c) => { ctx = c; }, view, after, actions, todayPanel, todayAfter, reset: () => { st.cache = {}; T.day = null; T.list = null; } };
})();
