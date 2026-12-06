/* Environnement Cete — page publique d'une proposition : positions calculées (CSSOM, compatible CSP) et section active du menu. */
(() => {
  'use strict';
  document.querySelectorAll('[data-css]').forEach((el) => {
    el.dataset.css.split(';').forEach((d) => { const i = d.indexOf(':'); if (i > 0) el.style.setProperty(d.slice(0, i).trim(), d.slice(i + 1).trim()); });
  });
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
