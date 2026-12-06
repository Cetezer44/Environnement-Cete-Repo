/* Environnement Cete — page publique d'une proposition : positions calculées (CSSOM, compatible CSP) et section active du menu. */
(() => {
  'use strict';
  document.querySelectorAll('[data-css]').forEach((el) => {
    el.dataset.css.split(';').forEach((d) => { const i = d.indexOf(':'); if (i > 0) el.style.setProperty(d.slice(0, i).trim(), d.slice(i + 1).trim()); });
  });
  // Apparition au défilement : les éléments entrent par petits groupes décalés (70 ms), une seule fois.
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const themed = [...document.querySelectorAll('[data-theme]')];
  if (themed.length) document.documentElement.classList.add('fx');
  const RV = ['.hero-main > *', '.sec-head', '.intro', '.block-title', '.block-text .item', '.stats', '.arbo-text > *', '.root', '.card',
    '#referencement .rt', '.panel', '.quote', '.cgv', '.contact-card > *', '.foot'];
  const rv = themed.length && !reduce && 'IntersectionObserver' in window ? [...document.querySelectorAll(RV.join(','))] : [];
  if (rv.length) {
    const io = new IntersectionObserver((entries) => {
      entries.filter((e) => e.isIntersecting).sort((x, y) => x.boundingClientRect.top - y.boundingClientRect.top || x.boundingClientRect.left - y.boundingClientRect.left)
        .forEach((e, i) => { e.target.style.setProperty('--d', Math.min(i, 6) * 70 + 'ms'); e.target.classList.add('in'); io.unobserve(e.target); });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    rv.forEach((el) => { el.dataset.rv = ''; io.observe(el); });
  }
  // Fond : la page passe au noir quand une section sombre occupe le milieu de l'écran, et revient au blanc ensuite.
  if (themed.length) {
    const theme = () => {
      const mid = window.innerHeight / 2;
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4; // tout en bas : la dernière section (pied de page) l'emporte
      const cur = end ? themed[themed.length - 1] : themed.find((s) => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; });
      if (cur) document.documentElement.classList.toggle('is-dark', cur.dataset.theme === 'dark');
    };
    window.addEventListener('scroll', theme, { passive: true });
    window.addEventListener('resize', theme);
    theme();
  }
  // Bandeau image : l'image glisse plus lentement que la page (±15 % de la hauteur du bandeau). Désactivé si l'animation est réduite.
  const par = [...document.querySelectorAll('[data-parallax]')];
  if (par.length && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let ticking = false;
    const move = () => {
      ticking = false;
      const vh = window.innerHeight;
      par.forEach((img) => {
        const r = img.parentElement.getBoundingClientRect();
        if (r.bottom < -100 || r.top > vh + 100) return;
        const p = (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2); // -1 (en haut) → 1 (en bas)
        img.style.setProperty('--py', (-p * r.height * 0.15).toFixed(1) + 'px');
      });
    };
    const req = () => { if (!ticking) { ticking = true; requestAnimationFrame(move); } };
    window.addEventListener('scroll', req, { passive: true });
    window.addEventListener('resize', req);
    move();
  }
  const links = [...document.querySelectorAll('.topnav .links a')];
  const secs = links.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if (!secs.length) return;
  const update = () => {
    const y = window.innerHeight * 0.35;
    let cur = -1;
    secs.forEach((s, i) => { if (s.getBoundingClientRect().top <= y) cur = i; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = secs.length - 1;
    links.forEach((a, i) => a.classList.toggle('on', i === cur));
    const on = links[cur], bar = on?.parentElement; // sur mobile, le menu défile horizontalement : la section active reste visible
    if (on && bar.scrollWidth > bar.clientWidth) {
      if (on.offsetLeft < bar.scrollLeft) bar.scrollLeft = on.offsetLeft;
      else if (on.offsetLeft + on.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = on.offsetLeft + on.offsetWidth - bar.clientWidth;
    }
  };
  window.addEventListener('scroll', update, { passive: true });
  update();
})();
