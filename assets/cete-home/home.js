(() => {
  'use strict';

  /* ---------------- Données ---------------- */
  const PROJECTS = [
    { name: 'Naostage', services: ['Webdesign', 'Développement Webflow'], year: '2026', url: 'https://www.naostage.com/', img: 'https://dashboard.cete.studio/assets/cete-home/img/naostage.jpg' },
    { name: 'Marsea',   services: ['Développement Webflow'],               year: '2026', url: 'https://www.centremarsea.com/', img: 'https://dashboard.cete.studio/assets/cete-home/img/marsea.jpg' },
    { name: 'AMCA',     services: ['Branding', 'Webdesign', 'Développement Webflow'], year: '2025', url: 'https://www.amcaparis.com/', img: 'https://dashboard.cete.studio/assets/cete-home/img/amca.jpg' },
    { name: 'Joakim',   services: ['Branding', 'Webdesign', 'Développement Webflow'], year: '2026', url: 'https://latabledejoakim.fr/', img: 'https://dashboard.cete.studio/assets/cete-home/img/joakim.jpg' },
  ];
  const AUTOPLAY = 6000;      // passage auto toutes les 6 s
  const SCROLL_LOCK = 1100;   // anti-rafale molette / trackpad
  const N = PROJECTS.length;
  const mod = (n) => ((n % N) + N) % N;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const body = document.body;
  body.classList.add('cv2-is-loading');
  const $ = (id) => document.getElementById(id);

  /* ---------------- Utilitaires texte ---------------- */
  // Découpe un texte en lettres masquées (loader / claim)
  function split(el) {
    const txt = el.textContent;
    el.textContent = '';
    el.setAttribute('aria-label', txt);
    const wrap = document.createElement('span');
    wrap.className = 'cv2-split';
    wrap.setAttribute('aria-hidden', 'true');
    [...txt].forEach((c, i) => {
      const s = document.createElement('span');
      s.className = 'cv2-ch' + (c === ' ' ? ' cv2-sp' : '');
      s.style.setProperty('--i', i);
      s.textContent = c === ' ' ? ' ' : c;
      wrap.appendChild(s);
    });
    el.appendChild(wrap);
    return wrap;
  }

  // Hover : chaque lettre monte puis revient par le bas
  function roll(el) {
    const txt = el.textContent.trim();
    el.textContent = '';
    el.setAttribute('aria-label', txt);
    [...txt].forEach((c, i) => {
      const l = document.createElement('span');
      l.className = 'cv2-l' + (c === ' ' ? ' cv2-sp' : '');
      l.style.setProperty('--i', i);
      l.setAttribute('aria-hidden', 'true');
      const ch = c === ' ' ? ' ' : c;
      l.innerHTML = `<span>${ch}</span><span>${ch}</span>`;
      el.appendChild(l);
    });
  }
  document.querySelectorAll('.cv2-roll').forEach(roll);

  /* ---------------- Slider : images ---------------- */
  const stage = $('stage');
  const slides = PROJECTS.map((p) => {
    const s = document.createElement('div');
    s.className = 'cv2-slide';
    s.innerHTML = `<div class="cv2-drift" style="position:absolute;inset:0"><img src="${p.img}" alt="" decoding="async"></div>`;
    stage.appendChild(s);
    return s;
  });

  /* ---------------- Slider : liste + bande ---------------- */
  const list = $('list');
  const band = $('band');
  const bandInnerFirst = $('bandInner');
  const rows = new Map(); // index absolu -> élément
  const RANGE = 5;

  const rowY = (d) => (d === 0 ? 0 : Math.sign(d) * (45 + 35 * (Math.abs(d) - 1)));
  const rowOpacity = (d) => (d === 0 ? 0 : Math.max(0, 1 - Math.abs(d) * 0.2));

  function placeRow(el, d) {
    el.style.transform = `translate3d(0, ${rowY(d)}px, 0)`;
    el.style.opacity = rowOpacity(d);
  }

  function renderList(cur, dir) {
    for (let abs = cur - RANGE; abs <= cur + RANGE; abs++) {
      if (!rows.has(abs)) {
        const el = document.createElement('div');
        el.className = 'cv2-row cv2-no-anim';
        el.textContent = PROJECTS[mod(abs)].name;
        el.dataset.abs = abs;
        // les nouvelles lignes naissent un cran plus loin, invisibles
        placeRow(el, abs - cur + (dir || 0));
        el.style.opacity = 0;
        list.appendChild(el);
        rows.set(abs, el);
        el.getBoundingClientRect();
        el.classList.remove('cv2-no-anim');
      }
    }
    rows.forEach((el, abs) => {
      const d = abs - cur;
      placeRow(el, d);
      if (Math.abs(d) > RANGE) {
        rows.delete(abs);
        setTimeout(() => el.remove(), 950);
      }
    });
  }

  list.addEventListener('click', (e) => {
    const row = e.target.closest('.cv2-row');
    if (!row) return;
    go(parseInt(row.dataset.abs, 10) - current, true);
  });

  function bandHTML(p) {
    const services = p.services
      .map((s, i) => (i ? '<span class="cv2-dot"></span>' : '') + `<span>${s}</span>`)
      .join('');
    return `<span class="cv2-band-cols cv2-up">
      <span class="cv2-band-name">${p.name}</span>
      <span class="cv2-band-services">${services}</span>
      <span class="cv2-band-year">${p.year}</span>
    </span>`;
  }

  let bandInner = bandInnerFirst;
  function setBand(p, dir, instant) {
    band.href = p.url;
    band.setAttribute('aria-label', `${p.name} — voir le site (nouvel onglet)`);
    if (instant) { bandInner.innerHTML = bandHTML(p); return; }
    const next = document.createElement('span');
    next.className = 'cv2-band-inner ' + (dir >= 0 ? 'cv2-enter' : 'cv2-exit');
    next.innerHTML = bandHTML(p);
    band.insertBefore(next, band.firstChild);
    const old = bandInner;
    next.getBoundingClientRect();
    next.classList.remove('cv2-enter', 'cv2-exit');
    old.classList.add(dir >= 0 ? 'cv2-exit' : 'cv2-enter');
    setTimeout(() => old.remove(), 850);
    bandInner = next;
  }

  /* ---------------- Slider : logique ---------------- */
  let current = 0;        // index absolu (boucle infinie)
  let busy = false;
  let timer = null;
  let started = false;
  let frozen = false;

  function showSlide(idx, first) {
    const s = slides[mod(idx)];
    slides.forEach((x) => {
      if (x === s) return;
      if (x.classList.contains('cv2-is-active')) {
        x.classList.remove('cv2-is-active', 'cv2-is-entering');
        x.classList.add('cv2-is-leaving');
        setTimeout(() => x.classList.remove('cv2-is-leaving'), 1500);
      }
    });
    s.classList.remove('cv2-is-leaving', 'cv2-is-entering', 'cv2-is-active');
    void s.offsetWidth; // relance les animations
    s.classList.add('cv2-is-active');
    if (!first) s.classList.add('cv2-is-entering');
  }

  function go(step, user) {
    if (!started || frozen || busy || step === 0) return;
    busy = true;
    const dir = Math.sign(step);
    current += step;
    showSlide(current);
    renderList(current, dir);
    setBand(PROJECTS[mod(current)], dir);
    setTimeout(() => { busy = false; }, 900);
    if (user) restartAuto();
  }

  function restartAuto() {
    clearInterval(timer);
    if (frozen) return;
    timer = setInterval(() => go(1), AUTOPLAY);
  }

  // Molette / trackpad
  let lastWheel = 0;
  window.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (Math.abs(e.deltaY) < 8) return;
    const now = Date.now();
    if (now - lastWheel < SCROLL_LOCK) { lastWheel = now; return; }
    lastWheel = now;
    go(e.deltaY > 0 ? 1 : -1, true);
  }, { passive: false });

  // Tactile
  let ty = null;
  window.addEventListener('touchstart', (e) => { ty = e.touches[0].clientY; }, { passive: true });
  window.addEventListener('touchend', (e) => {
    if (ty === null) return;
    const dy = ty - e.changedTouches[0].clientY;
    if (Math.abs(dy) > 40) go(dy > 0 ? 1 : -1, true);
    ty = null;
  });

  // Clavier
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeContact();
    if (['ArrowDown', 'ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(1, true); }
    if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); go(-1, true); }
  });

  // Pause quand l'onglet est caché
  document.addEventListener('visibilitychange', () => {
    if (!started) return;
    if (document.hidden) clearInterval(timer); else restartAuto();
  });

  /* ---------------- Contact ---------------- */
  const panel = $('contactPanel');
  const openBtn = $('openContact');

  function openContact() {
    if (!started || frozen) return;
    frozen = true;
    clearInterval(timer);
    stage.classList.add('cv2-is-frozen');
    body.classList.add('cv2-is-contact');
    panel.setAttribute('aria-hidden', 'false');
    updateCursorMode();
  }
  function closeContact() {
    if (!frozen) return;
    frozen = false;
    stage.classList.remove('cv2-is-frozen');
    body.classList.remove('cv2-is-contact');
    panel.setAttribute('aria-hidden', 'true');
    restartAuto();
    updateCursorMode();
  }
  openBtn.addEventListener('click', (e) => { e.stopPropagation(); openContact(); });
  document.addEventListener('click', (e) => {
    if (frozen && !panel.contains(e.target)) closeContact();
  });

  /* ---------------- Curseur ---------------- */
  const cursor = $('cursor');
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  let mx = innerWidth / 2, my = innerHeight / 2, cx = mx, cy = my;
  let lastTarget = null;

  function updateCursorMode() {
    const outside = frozen && lastTarget && !panel.contains(lastTarget);
    cursor.classList.toggle('cv2-is-close', !!outside);
  }

  if (fine) {
    body.classList.add('cv2-has-cursor');
    window.addEventListener('mousemove', (e) => {
      mx = e.clientX; my = e.clientY;
      lastTarget = e.target;
      cursor.classList.add('cv2-on');
      updateCursorMode();
    });
    document.addEventListener('mouseleave', () => cursor.classList.remove('cv2-on'));
    (function loop() {
      cx += (mx - cx) * 0.35;
      cy += (my - cy) * 0.35;
      cursor.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      requestAnimationFrame(loop);
    })();
  }

  /* ---------------- Loader ---------------- */
  const logo = $('logo');
  const claimSmallEl = $('claimSmall');
  const claimEl = $('claim');
  const claimSmall = split(claimSmallEl);
  const claim = split(claimEl);
  const logoSplit = (() => {
    // masque pour l'apparition du logo (montée depuis le bas)
    const svg = logo.querySelector('svg');
    const m = document.createElement('span');
    m.className = 'cv2-split';
    m.style.display = 'block';
    const inner = document.createElement('span');
    inner.className = 'cv2-ch';
    inner.style.setProperty('--i', 0);
    inner.style.display = 'block';
    inner.style.transitionDuration = '1s';
    inner.appendChild(svg);
    m.appendChild(inner);
    logo.appendChild(m);
    return m;
  })();

  const setLogoX = (x, dur) => {
    logo.style.transition = dur ? `transform ${dur}ms var(--ease-io), color .6s var(--ease-io)` : 'none';
    logo.style.transform = `translate3d(${x}px, 0, 0)`;
  };

  function layoutLoader() {
    const vw = innerWidth;
    const pad = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pad')) || 40;
    const groupW = Math.min(626, vw - 2 * pad);
    const groupL = (vw - groupW) / 2;
    return {
      center: vw / 2 - 27.5 - pad,            // étape 1 : logo centré
      group: groupL + Math.min(55, groupW * 0.09) - pad, // étape 2 : logo dans le groupe
      claimLeft: groupL + groupW - claimSmallEl.offsetWidth,
    };
  }

  async function intro() {
    // préchargement de la 1re image
    const first = new Image();
    first.src = PROJECTS[0].img;
    const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
    await Promise.race([Promise.all([fontsReady, first.decode().catch(() => {})]), wait(2500)]);

    // rendu initial du slider (caché sous le fond du loader)
    showSlide(0, true);
    renderList(0, 0);
    setBand(PROJECTS[0], 1, true);

    if (reduced) {
      body.classList.add('cv2-is-dark', 'cv2-is-revealed');
      claim.classList.add('cv2-in');
      claimSmallEl.remove();
      start();
      return;
    }

    let L = layoutLoader();
    setLogoX(L.center, 0);
    claimSmallEl.style.left = L.claimLeft + 'px';

    // Étape 1 — "cete" apparaît au centre
    await wait(250);
    logoSplit.classList.add('cv2-in');
    await wait(1000);

    // Étape 2 — le logo glisse, le claim se révèle lettre à lettre
    L = layoutLoader();
    setLogoX(L.group, 1000);
    await wait(450);
    claimSmall.classList.add('cv2-in');
    await wait(1250);

    // Étape 3 — passage au fond noir
    body.classList.add('cv2-is-dark');
    await wait(900);

    // Étape 4 — le petit claim sort par le haut, le logo rejoint sa place, le grand claim entre
    claimSmall.classList.remove('cv2-in');
    claimSmall.classList.add('cv2-out');
    setLogoX(0, 1100);
    await wait(350);
    claim.classList.add('cv2-in');
    await wait(1000);

    // Étape 5 — fondu du fond noir vers le slider
    body.classList.add('cv2-is-revealed');
    showSlide(0); // relance l'entrée "focus pull" de la 1re image
    setTimeout(() => claimSmallEl.remove(), 1000);
    await wait(900);
    logo.style.transition = '';
    logo.style.transform = '';
    start();
  }

  function start() {
    started = true;
    body.classList.remove('cv2-is-loading');
    restartAuto();
  }

  window.addEventListener('resize', () => {
    if (!started && !reduced) {
      const L = layoutLoader();
      claimSmallEl.style.left = L.claimLeft + 'px';
    }
  });

  intro();
})();
