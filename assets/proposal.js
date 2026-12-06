/* Environnement Cete — page publique d'une proposition : positions calculées (CSSOM, compatible CSP) et section active du menu. */
(() => {
  'use strict';
  document.querySelectorAll('[data-css]').forEach((el) => {
    el.dataset.css.split(';').forEach((d) => { const i = d.indexOf(':'); if (i > 0) el.style.setProperty(d.slice(0, i).trim(), d.slice(i + 1).trim()); });
  });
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
