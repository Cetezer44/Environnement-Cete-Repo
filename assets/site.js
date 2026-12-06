// Environnement Cete — page « CMS » : contenu de la page d'accueil de cete.studio.
// Slider : projets (nom, prestations, année, lien, image de fond), ordre par glisser-déposer, visible ou masqué.
// Contact & réseaux : titre et coordonnées de la modale contact, liens du pied de page.
// cete.studio lit ces données via api/public.php (lecture seule) ; une modification est en ligne en moins d'une minute.
'use strict';

window.CeteSite = (() => {
  let ctx; // { S, api, apiUpload, esc, icon, empty, topbar, render, modal, toast, guard, D, reload }
  const E = { tab: 'slider', sel: null, draft: null, dirty: false, dragId: null };
  const SITE = 'https://cete.studio';
  const GRIP = '<svg class="ic" viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 5h.01M12.5 5h.01M7.5 10h.01M12.5 10h.01M7.5 15h.01M12.5 15h.01"/></svg>';
  const ARROW = '<svg viewBox="0 0 11 11" aria-hidden="true"><path d="M.5 10.5l10-10M5.5.5h5v5"/></svg>';

  const slides = () => ctx.D().site_slides || [];
  const settings = () => ctx.D().site || {};
  const esc = (s) => ctx.esc(s);
  const draft = () => {
    if (!E.draft) { const s = settings(); E.draft = { contact_title: s.contact_title || 'Contact', email: s.email || '', phone: s.phone || '', copyright: s.copyright || '', socials: (s.socials || []).map((x) => ({ ...x })) }; }
    return E.draft;
  };

  // ---------- Slider ----------
  function row(r) {
    const meta = [r.services.join(' · '), r.year].filter(Boolean).join(' — ');
    return `<div class="list-row cms-row ${r.visible ? '' : 'is-off'} ${E.sel === r.id ? 'is-sel' : ''}" draggable="true" data-id="${r.id}">
      <span class="cms-grip" title="Glisser pour réordonner">${GRIP}</span>
      <button class="cms-pick" data-act="cms-select" data-id="${r.id}" aria-label="Aperçu de ${esc(r.name)}">
        ${r.image ? `<img class="cms-thumb" src="${esc(r.image)}" alt="" loading="lazy">` : '<span class="cms-thumb cms-noimg">Pas d\'image</span>'}
        <span class="stack"><span class="label-m">${esc(r.name)}</span><span class="caption">${esc(meta || '—')}</span></span>
      </button>
      <button class="toggle" role="switch" aria-checked="${r.visible ? 'true' : 'false'}" aria-label="Afficher ${esc(r.name)} sur le site" title="${r.visible ? 'Visible sur le site' : 'Masqué'}" data-act="cms-visible" data-id="${r.id}"></button>
      <button class="icon-btn" data-act="cms-edit" data-id="${r.id}" aria-label="Modifier ${esc(r.name)}" title="Modifier">${ctx.icon('pen')}</button>
    </div>`;
  }
  function preview() {
    const list = slides();
    const r = list.find((x) => x.id === E.sel) || list.find((x) => x.visible) || list[0];
    if (!r) return ctx.empty('Ajoute un premier projet pour voir l\'aperçu.');
    const s = settings();
    const services = r.services.map((x, i) => (i ? '<i></i>' : '') + `<span>${esc(x)}</span>`).join('');
    return `<div class="cms-preview">${r.image ? `<img src="${esc(r.image)}" alt="">` : ''}
      <span class="cms-p-logo">cete</span><span class="cms-p-claim">STUDIO DE DESIGN DIGITAL</span><span class="cms-p-contact">${esc((s.contact_title || 'Contact').toUpperCase())}</span>
      <span class="cms-p-band"><b>${esc(r.name)}</b><span class="cms-p-serv">${services}</span><em>${esc(r.year)}</em>${ARROW}</span>
      <span class="cms-p-foot"><span>${esc(s.copyright || '')}</span><span>${(s.socials || []).map((x) => esc(x.label)).join('&nbsp;&nbsp;&nbsp;')}</span></span></div>
      <p class="caption">${r.visible ? 'Visible sur cete.studio' : 'Masqué : ce projet n\'apparaît pas sur le site'}${r.url ? ` · lien : <a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>` : ' · aucun lien'}</p>`;
  }
  function viewSlider() {
    const list = slides();
    const nVis = list.filter((x) => x.visible).length;
    return `<div class="row cms-wrap"><section class="card grow cms-list-card" aria-label="Projets du slider">
        <div class="cms-head"><h2 class="h-m">Projets du slider</h2><span class="caption">${nVis} visible${nVis > 1 ? 's' : ''} sur ${list.length} · glisse pour réordonner, le slider défile dans cet ordre en boucle</span></div>
        <div class="cms-list">${list.map(row).join('') || ctx.empty('Aucun projet pour l\'instant.')}</div>
        <button class="kadd" data-act="cms-add">${ctx.icon('plus')}<span>Ajouter un projet</span></button>
      </section>
      <aside class="card cms-side" aria-label="Aperçu"><p class="overline">Aperçu</p>${preview()}</aside></div>`;
  }

  // ---------- Contact & réseaux ----------
  function viewContact() {
    const d = draft();
    const f = (key, label, type = 'text', ph = '') => `<label class="field"><span>${label}</span><input class="input" type="${type}" value="${esc(d[key])}" placeholder="${esc(ph)}" data-cms-field="${key}"></label>`;
    const social = (s, i) => `<div class="cms-social"><input class="input" value="${esc(s.label)}" placeholder="Instagram" aria-label="Nom du réseau ${i + 1}" data-cms-social="${i}" data-k="label">
      <input class="input" value="${esc(s.url)}" placeholder="https://…" aria-label="Lien du réseau ${i + 1}" data-cms-social="${i}" data-k="url">
      <button class="icon-btn" data-act="cms-social-up" data-id="${i}" aria-label="Monter" title="Monter" ${i ? '' : 'disabled'}>${ctx.icon('up')}</button>
      <button class="icon-btn" data-act="cms-social-del" data-id="${i}" aria-label="Retirer ${esc(s.label || 'ce réseau')}" title="Retirer">${ctx.icon('trash')}</button></div>`;
    return `<div class="row cms-wrap"><section class="card grow" aria-label="Modale contact">
        <div class="cms-head"><h2 class="h-m">Modale contact</h2><span class="caption">Bloc noir qui s'ouvre au clic sur « contact »</span></div>
        <div class="form-grid">${f('contact_title', 'Titre', 'text', 'Contact')}${f('copyright', 'Mention du pied de page', 'text', '© 2026')}
          ${f('email', 'E-mail', 'email', 'cetestudio.pro@gmail.com')}${f('phone', 'Téléphone', 'tel', '06 58 02 66 87')}</div>
      </section>
      <section class="card grow" aria-label="Réseaux sociaux">
        <div class="cms-head"><h2 class="h-m">Réseaux sociaux</h2><span class="caption">Liens en bas à droite de la page, dans cet ordre</span></div>
        <div class="cms-socials">${d.socials.map(social).join('') || ctx.empty('Aucun réseau.')}</div>
        ${d.socials.length < 8 ? `<button class="kadd" data-act="cms-social-add">${ctx.icon('plus')}<span>Ajouter un réseau</span></button>` : ''}
      </section></div>
      <div class="cms-savebar"><span class="caption">${E.dirty ? 'Modifications non enregistrées' : 'À jour'}</span>
        <button class="btn ghost small" data-act="cms-reset" ${E.dirty ? '' : 'disabled'}>Annuler</button>
        <button class="btn small" data-act="cms-save" ${E.dirty ? '' : 'disabled'}>Enregistrer</button></div>`;
  }

  function view() {
    const tabs = [['slider', 'Slider'], ['contact', 'Contact & réseaux']];
    const seg = `<div class="seg" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${E.tab === k}" data-act="cms-tab" data-id="${k}">${l}</button>`).join('')}</div>`;
    return `${ctx.topbar('CMS', 'Contenu de la page d\'accueil de cete.studio', `${seg}<a class="btn secondary small" href="${SITE}" target="_blank" rel="noopener">${ctx.icon('globe')}Voir le site</a>`)}
      ${E.tab === 'contact' ? viewContact() : viewSlider()}`;
  }

  // ---------- Fenêtre projet ----------
  async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    const bmp = await createImageBitmap(file).catch(() => null);
    if (!bmp || (bmp.width <= 2400 && file.size < 2.5e6)) return file;
    const k = Math.min(1, 2400 / bmp.width);
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.86));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  }
  function slideModal(r) {
    ctx.modal({
      title: r ? `Modifier ${r.name}` : 'Nouveau projet',
      values: r ? { ...r, services: r.services.join(', '), visible: r.visible ? 1 : 0 } : { visible: 1, year: String(new Date().getFullYear()) },
      fields: [
        { name: 'name', label: 'Nom (affiché dans la liste et la bande blanche)', required: true, wide: true },
        { name: 'services', label: 'Prestations (séparées par des virgules)', wide: true, placeholder: 'Branding, Webdesign, Développement Webflow' },
        { name: 'year', label: 'Année', placeholder: '2026' },
        { name: 'url', label: 'Lien du site client (nouvel onglet)', type: 'url', placeholder: 'https://…' },
        { name: 'image', label: r?.image ? 'Remplacer l\'image de fond' : 'Image de fond (paysage, 2400 px conseillés)', type: 'file', accept: 'image/jpeg,image/png,image/webp', wide: true, required: !r },
        { name: 'visible', label: 'Visible sur le site', type: 'checkbox', wide: true },
      ],
      note: 'L\'image est réduite à 2400 px de large avant l\'envoi. Elle doit rester lisible sous le texte blanc.',
      submit: r ? 'Enregistrer' : 'Ajouter',
      onSubmit: async (v) => {
        const res = await ctx.api('site_slide_save', { id: r?.id, name: v.name, services: v.services, year: v.year, url: v.url, visible: v.visible === 'on' });
        if (v.image instanceof File && v.image.size) {
          const fd = new FormData();
          fd.append('id', res.slide.id);
          fd.append('file', await shrink(v.image));
          await ctx.apiUpload('site_upload', fd);
        }
        E.sel = res.slide.id;
        await ctx.reload();
        ctx.toast(r ? 'Projet enregistré : en ligne sur cete.studio d\'ici une minute.' : 'Projet ajouté au slider.');
      },
      onDelete: r && (async () => { await ctx.api('site_slide_delete', { id: r.id }); if (E.sel === r.id) E.sel = null; await ctx.reload(); }),
    });
  }

  // ---------- Actions ----------
  const byId = (id) => slides().find((x) => x.id === Number(id));
  const rerender = () => ctx.render();
  const actions = {
    'cms-tab': (id) => { E.tab = id; rerender(); },
    'cms-select': (id) => { E.sel = Number(id); rerender(); },
    'cms-add': () => slideModal(null),
    'cms-edit': (id) => slideModal(byId(id)),
    'cms-visible': async (id) => {
      const r = byId(id);
      await ctx.api('site_slide_save', { ...r, services: r.services, visible: !r.visible });
      await ctx.reload();
    },
    'cms-social-add': () => { draft().socials.push({ label: '', url: '' }); E.dirty = true; rerender(); document.querySelector('.cms-social:last-child input')?.focus(); },
    'cms-social-del': (id) => { draft().socials.splice(Number(id), 1); E.dirty = true; rerender(); },
    'cms-social-up': (id) => { const s = draft().socials, i = Number(id); if (i > 0) { [s[i - 1], s[i]] = [s[i], s[i - 1]]; E.dirty = true; rerender(); } },
    'cms-reset': () => { E.draft = null; E.dirty = false; rerender(); },
    'cms-save': async () => {
      await ctx.api('site_settings', draft());
      E.draft = null; E.dirty = false;
      await ctx.reload();
      ctx.toast('Contact et réseaux enregistrés : en ligne sur cete.studio d\'ici une minute.');
    },
  };
  function ctx_guard(fn) { return (...a) => ctx.guard(fn)(...a); }

  // Saisie : le brouillon suit les champs sans redessiner la page (le focus reste en place).
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.cmsField) { draft()[el.dataset.cmsField] = el.value; }
    else if (el.dataset.cmsSocial !== undefined) { draft().socials[Number(el.dataset.cmsSocial)][el.dataset.k] = el.value; }
    else return;
    if (!E.dirty) { E.dirty = true; document.querySelectorAll('.cms-savebar button').forEach((b) => { b.disabled = false; }); const c = document.querySelector('.cms-savebar .caption'); if (c) c.textContent = 'Modifications non enregistrées'; }
  });
  window.addEventListener('beforeunload', (e) => { if (E.dirty) { e.preventDefault(); e.returnValue = ''; } });

  // Glisser-déposer : la liste se réordonne à vue, l'ordre est enregistré au lâcher.
  function after(root) {
    const list = root.querySelector('.cms-list');
    if (!list) return;
    list.addEventListener('dragstart', (e) => {
      const r = e.target.closest('.cms-row'); if (!r) return;
      E.dragId = r.dataset.id; r.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.dataset.id);
    });
    list.addEventListener('dragover', (e) => {
      if (!E.dragId) return;
      e.preventDefault();
      const dragged = list.querySelector('.cms-row.dragging');
      const over = e.target.closest('.cms-row');
      if (!dragged || !over || over === dragged) return;
      const box = over.getBoundingClientRect();
      list.insertBefore(dragged, e.clientY > box.top + box.height / 2 ? over.nextSibling : over);
    });
    list.addEventListener('drop', (e) => { if (E.dragId) e.preventDefault(); });
    list.addEventListener('dragend', ctx_guard(async () => {
      list.querySelector('.cms-row.dragging')?.classList.remove('dragging');
      if (!E.dragId) return;
      E.dragId = null;
      const ids = [...list.querySelectorAll('.cms-row')].map((r) => Number(r.dataset.id));
      if (ids.join() === slides().map((x) => x.id).join()) return;
      await ctx.api('site_reorder', { ids });
      await ctx.reload();
      ctx.toast('Ordre du slider enregistré.');
    }));
  }

  return { init: (c) => { ctx = c; }, view, after, actions };
})();
