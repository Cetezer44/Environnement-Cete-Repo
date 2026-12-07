// Environnement Cete — page « Propositions prospects » : pages de présentation d'un projet (identité visuelle, Webflow, Shopify, SEO),
// sur le modèle des pages « projets clients » du site Cété Studio. Chaque proposition se publie sur /p/<adresse>, avec un mot de passe facultatif.
// Le contenu est édité ici (enregistrement automatique) et rendu côté serveur par p.php.
'use strict';

window.CeteProposals = (() => {
  let ctx; // { S, api, apiUpload, esc, icon, empty, topbar, render, modal, toast, D, isoToday, badge }
  const E = { id: 0, p: null, dirty: false, saving: false, timer: null, error: '', revealed: null };

  // ---------- Modèles de contenu (repris des pages « projets clients » de cete.studio) ----------
  const SERVICES = [['identite', 'Identité visuelle'], ['webflow', 'Site Webflow'], ['shopify', 'Site Shopify'], ['seo', 'Référencement (SEO)']];
  const FIGMA = (what) => ({ title: '🖌️ Création des maquettes sur Figma', text: `**Cété Studio** s'engage à définir l'univers graphique ${what} (typographies, couleurs, iconographie, bibliothèque de composants) puis à créer toutes les maquettes en version Desktop et Smartphone sur Figma.\n\nFigma est un logiciel de création graphique et de prototypage permettant au client de naviguer à travers les maquettes comme sur le futur site développé. Figma facilite aussi l'échange entre le client et le designer grâce à son système de commentaires pour les retours et modifications.` });
  const BLOCKS = {
    identite: { title: "Création de l'identité visuelle", items: [
      { title: '🖌️ Charte graphique', text: "Le processus de création de la charte graphique se fait en plusieurs étapes :\n\n- Briefing créatif\n- Recherche graphique et colorimétrique\n- Création du logotype et de ses déclinaisons\n- Création des éléments graphiques annexes\n- Rédaction de la charte graphique et export des fichiers HD" },
      { title: '📱 Kit réseaux sociaux', text: "Création de visuels de base pour les photos de profil, les photos de couverture et 3 modèles de posts pour Instagram, Facebook et LinkedIn. La prestation sera devisée dans le cadre d'un accompagnement plus poussé des réseaux sociaux." },
      { title: '🔖 Supports de communication imprimés', text: "Possibilité d'inclure au devis la création de supports de communication imprimés comme des dépliants, des cartes de visite, des flyers…" }] },
    webflow: { title: 'Création du site internet sur Webflow', items: [
      FIGMA('du site'),
      { title: '⚙️ Développement Webflow', text: "Le site sera développé sur Webflow, responsive et animé. Les pages et les collections (actualités, réalisations…) seront administrables : **Cété Studio** s'engage à configurer le CMS pour que le contenu puisse être mis à jour en toute autonomie. Une formation à l'éditeur Webflow est prévue avant la mise en ligne." },
      { title: "💡 Qu'est-ce que Webflow ?", text: "Webflow est une plateforme de création de sites internet professionnels. Pour le client, elle offre un éditeur de contenu simple et visuel : textes, images et articles se modifient directement sur la page, sans risque de casser la mise en page. L'hébergement, le certificat SSL, la sécurité et les mises à jour de la plateforme sont inclus dans l'abonnement.\n\nL'abonnement Webflow (hébergement) et le nom de domaine restent **à la charge du client** et sont détaillés sur le devis." }] },
    shopify: { title: 'Création du site e-commerce sur Shopify', items: [
      FIGMA('de la boutique'),
      { title: '⚙️ Développement Shopify', text: "La boutique sera développée sur Shopify avec un thème sur-mesure, responsive et animé, dont les sections de la page d'accueil seront administrables. **Cété Studio** s'engage à configurer la boutique (produits, collections, taxes, livraison) et à connecter les outils nécessaires : moyens de paiement, transporteurs, e-mailing, avis clients et mesure d'audience. Une formation à l'administration Shopify est prévue avant la mise en ligne." },
      { title: "💡 Qu'est-ce que Shopify ?", text: "Shopify est une plateforme e-commerce tout-en-un qui permet de créer, gérer et développer une boutique en ligne sans avoir à gérer l'infrastructure technique. Elle centralise le catalogue produits, les commandes, les paiements, les stocks, la livraison et les outils marketing. L'hébergement, la sécurité et les mises à jour sont inclus dans l'abonnement.\n\nL'abonnement Shopify, le nom de domaine et les éventuelles applications tierces restent **à la charge du client** et sont détaillés sur le devis." }] },
    abonnements: { title: 'Abonnements et outils', items: [
      { title: 'ℹ️ Estimation des abonnements à la charge du client', text: '- Hébergement : à partir de … €/mois\n- Nom de domaine : … €/an\n- Applications et outils tiers : selon les besoins' }] },
  };
  const TREES = {
    webflow: "G1 → Page d'accueil\nG2 → À propos\nG3 → Prestations\n  G4 → Détail d'une prestation\nG5 → Réalisations\n  G6 → Détail d'une réalisation\nG7 → Blog\n  G8 → Article\nG9 → Contact\nG10 → Mentions légales\nG11 → Page 404",
    shopify: "G1 → Page d'accueil\nG2 → Collection (liste de produits, filtres & tri)\n  G3 → Fiche produit\nG4 → Recherche & résultats de recherche\nG5 → Tunnel de vente (panier & checkout)\nG6 → Compte client\nG7 → Qui sommes-nous\nG8 → Contact\nG9 → FAQ, livraison & retours\nG10 → Mentions légales & CGV\nG11 → Blog (liste des articles & article)\nG12 → Page 404",
  };
  const SEO_TEXT = "**Cété Studio** s'engage à livrer le site internet avec un balisage sémantique respecté et optimisé (balises de titrage H1 à H6, balises title et meta-descriptions), un maillage interne soigné et des données structurées. Toutes les images ainsi que les liens seront renseignés avec leurs balises « alt » et « title ». Les contrastes de couleurs seront assez visibles pour une accessibilité optimisée.\n\n- Les temps de chargement seront optimisés (Core Web Vitals) et des tests seront effectués sur la plateforme [Google PageSpeed Insights](https://pagespeed.web.dev/?hl=fr).\n- Il est fortement conseillé de publier régulièrement des articles au contenu qualitatif pour accroître le référencement naturel du site.\n- Cété Studio ne peut garantir des positions spécifiques dans les classements des moteurs de recherche.";

  const pct = (s, d) => { const m = /([\d.,]+)/.exec(String(s || '')); return m ? Number(m[1].replace(',', '.')) : d; };
  function template(name, services) {
    const has = (k) => services.includes(k);
    const site = has('shopify') ? 'shopify' : has('webflow') ? 'webflow' : '';
    const what = [has('identite') && "de l'identité visuelle", site === 'webflow' && 'du site internet sur Webflow', site === 'shopify' && 'du site e-commerce sur Shopify'].filter(Boolean);
    const subtitle = what.length ? `Création ${what.join(' et ')} avec Cété Studio` : 'Proposition d\'accompagnement avec Cété Studio';
    const tags = [...new Set([has('identite') && 'Identité visuelle', site && 'Web Design', has('webflow') && 'Webflow', has('shopify') && 'Shopify', has('shopify') && 'E-commerce', has('seo') && 'SEO'].filter(Boolean))];
    const phases = [];
    const push = (label, weeks) => { const start = phases.reduce((n, p) => Math.max(n, p.start + p.weeks), 1); phases.push({ label, start, weeks }); };
    if (has('identite')) push('Identité visuelle', 3);
    if (site) { push('Maquettes web', 3); push(site === 'shopify' ? 'Développement Shopify' : 'Développement Webflow', site === 'shopify' ? 5 : 4); push('Recette, formation & mise en ligne', 1); }
    if (!phases.length) push('Lancement du projet', 2);
    const lines = [];
    if (has('identite')) lines.push({ label: "Création de l'identité visuelle", detail: 'Logotype et déclinaisons, palette, typographies, charte graphique et exports HD', qty: 1, price: '' });
    if (site) {
      lines.push({ label: 'Webdesign', detail: 'Maquettes Figma Desktop et Smartphone', qty: 1, price: '' });
      lines.push({ label: site === 'shopify' ? 'Développement de la boutique Shopify' : 'Développement Webflow et intégration du CMS', detail: '', qty: 1, price: '' });
    }
    if (has('seo')) lines.push({ label: 'Référencement naturel', detail: 'Balisage, métadonnées, données structurées, optimisation des performances', qty: 1, price: '' });
    if (site) lines.push({ label: 'Formation et mise en ligne', detail: '', qty: 1, price: '' });
    const bi = ctx.D().settings.billing || {};
    return {
      year: String(new Date().getFullYear()), subtitle, tags,
      sections: { projet: true, arbo: !!site, seo: has('seo') || !!site, planning: true, devis: true },
      intro: `🚀 Ce document décrit le projet ${what.length ? 'de création ' + what.join(' et ') : 'd\'accompagnement'} de **${name}**. Le contenu et les documents seront mis à jour suivant les décisions prises par Cété Studio et le client.`,
      blocks: ['identite', 'webflow', 'shopify'].filter(has).map((k) => structuredClone(BLOCKS[k])),
      arbo: { intro: `Voici une proposition d'arborescence pour le site internet de **${name}**. Elle sera amenée à évoluer au long du projet. Tout gabarit supplémentaire devra être devisé.`,
        tree: site ? TREES[site] : '', note: "⚠ **G4** veut dire **Gabarit 4**. Un gabarit est un modèle de page réutilisable à l'infini, avec la même mise en page : toutes les pages d'un même gabarit auront la même architecture et le même design, mais pas le même contenu." },
      seo: { title: 'Référencement', text: SEO_TEXT },
      planning: { intro: "Vous trouverez ci-dessous le rétroplanning du projet. Celui-ci est donné à titre indicatif et **Cété Studio** s'engage à le respecter dans le cadre où il n'y a aucun retard de validation côté client. Il est effectif à la date de signature du devis.", start: '', phases },
      devis: { intro: "Vous trouverez ci-dessous la proposition tarifaire correspondant à votre projet. Si des modifications importantes doivent être apportées au périmètre initial, elles feront l'objet d'un devis complémentaire.",
        number: '', date: ctx.isoToday(), title: subtitle.replace(/ avec Cété Studio$/, ''), lines, vat: pct(bi.vat_rate, 20), deposit: pct(bi.deposit, 30), validity: '1 mois', pdf_url: '', note: '' },
      cgv: { url: '', text: '' },
      contact: { text: '' },
    };
  }

  // ---------- Outils ----------
  const esc = (s) => ctx.esc(s);
  const list = () => ctx.D().proposals || [];
  const byId = (id) => list().find((p) => p.id === Number(id));
  const subId = () => Number((location.hash.replace(/^#\/?/, '').split('/')[1] || '').split('?')[0]) || 0;
  const pubUrl = (p) => `${location.origin}/p/${p.slug}`;
  const imgUrl = (p, k) => `/p/${p.slug}/${k}?v=${p.img_v}`;
  const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  function set(obj, path, value) {
    const keys = path.split('.');
    let o = obj;
    keys.slice(0, -1).forEach((k, i) => { if (o[k] == null || typeof o[k] !== 'object') o[k] = /^\d+$/.test(keys[i + 1]) ? [] : {}; o = o[k]; });
    o[keys[keys.length - 1]] = value;
  }
  const num = (v) => { const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const eur = (n) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n).replace(/[  ]/g, ' ');
  const dLabel = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const SVC = Object.fromEntries(SERVICES);

  // Champs liés au brouillon en mémoire : data-pf="chemin" (content.devis.vat, name…)
  const val = (path) => get(E.p, path) ?? '';
  const inp = (path, label, o = {}) => `<label class="field ${o.wide ? 'wide' : ''}"><span>${esc(label)}</span><input class="input" data-pf="${path}" ${o.type ? `type="${o.type}"` : ''} ${o.step ? `step="${o.step}"` : ''} value="${esc(val(path))}" placeholder="${esc(o.ph || '')}"></label>`;
  const area = (path, label, o = {}) => `<label class="field ${o.wide === false ? '' : 'wide'}"><span>${esc(label)}</span><textarea class="input" data-pf="${path}" rows="${o.rows || 5}" placeholder="${esc(o.ph || '')}">${esc(val(path))}</textarea></label>`;
  const HINT = '<p class="caption pf-hint">Mise en forme : **gras**, *italique*, [texte](https://lien), « - » en début de ligne pour une liste, ligne vide pour un nouveau paragraphe.</p>';
  const tools = (kind, i, n, j) => `<span class="cred-tools">
    <button type="button" class="icon-btn" data-act="pf-move" data-id="${kind}" data-i="${i}" ${j != null ? `data-j="${j}"` : ''} data-dir="-1" ${(j ?? i) === 0 ? 'disabled' : ''} aria-label="Monter" title="Monter">${ctx.icon('up')}</button>
    <button type="button" class="icon-btn" data-act="pf-move" data-id="${kind}" data-i="${i}" ${j != null ? `data-j="${j}"` : ''} data-dir="1" ${(j ?? i) === n - 1 ? 'disabled' : ''} aria-label="Descendre" title="Descendre">${ctx.icon('down')}</button>
    <button type="button" class="icon-btn" data-act="pf-remove" data-id="${kind}" data-i="${i}" ${j != null ? `data-j="${j}"` : ''} aria-label="Supprimer" title="Supprimer">${ctx.icon('trash')}</button></span>`;
  const secToggle = (key) => { const on = get(E.p, `content.sections.${key}`) !== false; return `<button type="button" class="toggle" role="switch" aria-checked="${on}" data-act="pf-section" data-id="${key}" aria-label="Afficher cette section sur la page" title="${on ? 'Section affichée' : 'Section masquée'}"></button>`; };
  const card = (id, title, body, key) => `<section class="card pf-card ${key && get(E.p, `content.sections.${key}`) === false ? 'is-off' : ''}" id="pf-${id}"><div class="card-head"><h2 class="h-s">${title}</h2>${key ? `<span class="hero-tools"><span class="aside">${get(E.p, `content.sections.${key}`) === false ? 'Masquée' : 'Affichée'}</span>${secToggle(key)}</span>` : ''}</div><div class="pf-body">${body}</div></section>`;

  // ---------- Liste ----------
  function viewList() {
    const all = list();
    const pub = all.filter((p) => p.status === 'published').length;
    const item = (p) => {
      const c = p.content || {};
      return `<article class="card pf-item"><a class="pf-thumb ${p.cover ? '' : 'empty'}" href="#/propositions/${p.id}" aria-label="Modifier ${esc(p.name)}">${p.cover ? `<img src="${esc(imgUrl(p, 'cover'))}" alt="" loading="lazy">` : ''}
          ${p.logo ? `<span class="pf-logo"><img src="${esc(imgUrl(p, 'logo'))}" alt=""></span>` : ''}<span class="pf-status">${p.status === 'published' ? ctx.badge('En ligne', 'info') : ctx.badge('Brouillon')}${p.has_password ? `<span class="badge">${ctx.icon('lock')}</span>` : ''}</span></a>
        <div class="pf-meta"><a href="#/propositions/${p.id}" class="stack"><span class="label-m">${esc(p.name)}</span><span class="caption">${esc(c.subtitle || '')}</span></a>
          <div class="pf-tags">${p.services.map((s) => `<span class="badge">${esc(SVC[s] || s)}</span>`).join('')}</div>
          <div class="pf-foot"><span class="caption">${p.status === 'published' ? (p.views ? `Vue ${p.views} fois · dernière le ${dLabel(p.last_view)}` : 'Pas encore consultée') : `Modifiée le ${dLabel(p.updated_at)}`}</span>
            <span class="cred-tools">${p.status === 'published' ? `<button class="icon-btn" data-act="pf-copy-link" data-id="${p.id}" title="Copier le lien" aria-label="Copier le lien de ${esc(p.name)}">${ctx.icon('copy')}</button>` : ''}
              <a class="icon-btn" href="/p/${esc(p.slug)}" target="_blank" rel="noopener" title="${p.status === 'published' ? 'Ouvrir la page' : 'Aperçu'}" aria-label="Ouvrir la page de ${esc(p.name)}">${ctx.icon('arrow-out')}</a></span></div></div></article>`;
    };
    return ctx.topbar('Propales', `${all.length} proposition${all.length > 1 ? 's' : ''} · ${pub} en ligne`,
      `<button class="btn secondary" data-act="pf-settings">Coordonnées et CGV</button><button class="btn" data-act="pf-new">Nouvelle proposition</button>`)
      + `<div class="pf-grid">${all.map(item).join('')}<button class="pf-add" data-act="pf-new">${ctx.icon('plus')}<span class="label-m">Nouvelle proposition</span><span class="caption">Identité visuelle, site Webflow ou Shopify, référencement</span></button></div>`;
  }

  // ---------- Éditeur ----------
  function load(id) {
    if (E.id === id && E.p) return true;
    const p = byId(id);
    if (!p) return false;
    E.id = id; E.p = structuredClone({ ...p, content: Array.isArray(p.content) ? {} : p.content }); E.dirty = false; E.error = ''; E.revealed = null;
    E.pass = ''; E.protect = !!p.has_password;
    return true;
  }
  function statusLabel() {
    if (E.error) return `<span class="pf-save err" title="${esc(E.error)}">Non enregistré</span>`;
    return `<span class="pf-save">${E.saving ? 'Enregistrement…' : E.dirty ? 'Modifications en cours' : 'Enregistré'}</span>`;
  }

  function viewEditor() {
    const p = E.p, c = p.content;
    const live = byId(p.id);
    const sections = [['partage', 'Publication'], ['entete', 'En-tête'], ['projet', 'Le projet'], ['arbo', 'Arborescence'], ['seo', 'Référencement'], ['planning', 'Rétroplanning'], ['devis', 'Devis et CGV'], ['contact', 'Contact']];
    const clients = ctx.D().clients;

    const share = card('partage', 'Publication', `
      <div class="pf-url"><span class="stack"><span class="caption">Adresse de la page</span><a class="label-m" href="/p/${esc(live.slug)}" target="_blank" rel="noopener">${esc(pubUrl(live))}</a></span>
        <span class="cred-tools"><button type="button" class="icon-btn" data-act="pf-copy-link" data-id="${p.id}" title="Copier le lien" aria-label="Copier le lien">${ctx.icon('copy')}</button></span></div>
      <div class="form-grid">${inp('slug', 'Fin de l\'adresse (/p/…)', { ph: 'nom-du-prospect-ab12' })}
        <div class="field"><span>Statut</span><div class="pf-status-line">${live.status === 'published' ? ctx.badge('En ligne', 'info') : ctx.badge('Brouillon')}<span class="caption">${live.status === 'published' ? (live.views ? `Vue ${live.views} fois, dernière le ${dLabel(live.last_view)}` : 'Pas encore consultée') : 'Visible seulement depuis l\'outil (aperçu)'}</span></div></div></div>
      <div class="pref"><span class="stack"><span class="label-m">Protéger par un mot de passe</span><span class="caption">Le client saisit le mot de passe une fois ; il reste valable 30 jours sur son appareil.</span></span>
        <button type="button" class="toggle" role="switch" aria-checked="${E.protect}" data-act="pf-protect" aria-label="Protéger par un mot de passe"></button></div>
      ${E.protect ? `<div class="form-grid"><label class="field"><span>${live.has_password ? 'Nouveau mot de passe (vide = inchangé)' : 'Mot de passe'}</span><input class="input" data-pass value="${esc(E.pass)}" autocomplete="off" placeholder="${live.has_password ? '••••••••' : 'Au moins 4 caractères'}"></label>
        <div class="field"><span>Mot de passe actuel</span><div class="list-row cred"><span class="stack"><span class="cred-pass">${live.has_password ? `<span class="secret ${E.revealed != null ? '' : 'masked'}">${E.revealed != null ? esc(E.revealed) : '••••••••'}</span>` : '<span class="muted">Aucun</span>'}</span></span>
          ${live.has_password ? `<span class="cred-tools"><button type="button" class="icon-btn" data-act="pf-reveal" title="${E.revealed != null ? 'Masquer' : 'Afficher'}" aria-label="Afficher le mot de passe">${ctx.icon(E.revealed != null ? 'eye-off' : 'eye')}</button><button type="button" class="icon-btn" data-act="pf-copy-pass" title="Copier" aria-label="Copier le mot de passe">${ctx.icon('copy')}</button></span>` : ''}</div></div></div>` : ''}
      <div class="acts-row">${live.status === 'published' ? `<button type="button" class="btn small" data-act="pf-copy-message">${ctx.icon('mail')}Copier le message pour le client</button><button type="button" class="btn secondary small" data-act="pf-publish" data-id="0">Dépublier</button>` : `<button type="button" class="btn small" data-act="pf-publish" data-id="1">Publier la page</button>`}
        <button type="button" class="btn ghost small" data-act="pf-duplicate">Dupliquer</button><button type="button" class="btn danger small" data-act="pf-delete">Supprimer</button></div>`);

    const imgField = (k, label, help, wide) => `<div class="field pf-img${wide ? ' wide' : ''}"><span>${label}</span><div class="pf-img-box pf-${k}-box">${live[k] ? `<img src="${esc(imgUrl(live, k))}" alt="">` : `<span class="caption">${help}</span>`}</div>
      <div class="acts-row"><button type="button" class="btn secondary small" data-act="pf-image" data-id="${k}">${live[k] ? 'Remplacer' : 'Choisir une image'}</button>${live[k] ? `<button type="button" class="btn ghost small" data-act="pf-image-remove" data-id="${k}">Retirer</button>` : ''}</div>
      ${k === 'logo' ? `<div class="pf-logo-switch">${secToggle('logo')}<span class="caption">${get(E.p, 'content.sections.logo') === false ? 'Logo masqué sur la page' : 'Logo affiché sur la page'}${live.logo ? '' : ' (aucun logo envoyé)'}</span></div>` : ''}</div>`;
    const head = card('entete', 'En-tête', `<div class="form-grid">
        ${inp('name', 'Nom du prospect (titre de la page)', { ph: 'Tissus du Renard' })}${inp('content.year', 'Année', { ph: '2027' })}
        ${inp('content.subtitle', 'Sous-titre', { wide: true, ph: 'Création du site internet sur Webflow avec Cété Studio' })}
        <label class="field wide"><span>Étiquettes (séparées par des virgules)</span><input class="input" data-pf="content.tags" data-list value="${esc((c.tags || []).join(', '))}" placeholder="Web Design, Webflow"></label>
        <label class="field"><span>Relier à un client (facultatif)</span><select class="input" data-pf="client_id" data-num><option value="">Aucun, prospect</option>${clients.map((x) => `<option value="${x.id}" ${x.id === p.client_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <div class="field"><span>Prestations</span><div class="pf-chips">${SERVICES.map(([k, l]) => `<button type="button" class="badge ${p.services.includes(k) ? 'light' : ''}" aria-pressed="${p.services.includes(k)}" data-act="pf-service" data-id="${k}">${l}</button>`).join('')}</div></div>
        ${imgField('cover', 'Image de couverture', 'Format paysage, 2400 px de large conseillés')}${imgField('logo', 'Logo du prospect', 'PNG ou SVG sur fond transparent')}
        ${imgField('banner', 'Bandeau image', 'Pleine largeur entre l\'arborescence et le référencement, avec un effet parallaxe. Format paysage, 2400 px de large conseillés', true)}</div>`);

    const blocks = (c.blocks || []);
    const projet = card('projet', 'Le projet plus en détails', `${area('content.intro', 'Introduction', { rows: 3 })}
      ${blocks.map((b, i) => `<div class="pf-block"><div class="pf-row-head"><label class="field grow"><span>Bloc ${i + 1} · titre</span><input class="input" data-pf="content.blocks.${i}.title" value="${esc(b.title || '')}"></label>${tools('block', i, blocks.length)}</div>
        ${(b.items || []).map((it, j) => `<div class="pf-item-edit"><div class="pf-row-head"><label class="field grow"><span>Point ${j + 1}</span><input class="input" data-pf="content.blocks.${i}.items.${j}.title" value="${esc(it.title || '')}" placeholder="💡 Titre"></label>${tools('item', i, b.items.length, j)}</div>
          <textarea class="input" data-pf="content.blocks.${i}.items.${j}.text" rows="5" aria-label="Texte du point ${j + 1}">${esc(it.text || '')}</textarea></div>`).join('')}
        <button type="button" class="kadd" data-act="pf-add-item" data-id="${i}">${ctx.icon('plus')}Ajouter un point</button></div>`).join('')}
      <div class="acts-row"><button type="button" class="btn secondary small" data-act="pf-add-block">${ctx.icon('plus')}Bloc vide</button>
        <select class="input pf-insert" data-pf-insert aria-label="Ajouter un bloc modèle"><option value="">Ajouter un bloc modèle…</option><option value="identite">Identité visuelle</option><option value="webflow">Site Webflow</option><option value="shopify">Site Shopify</option><option value="abonnements">Abonnements à la charge du client</option></select></div>${HINT}`, 'projet');

    const arbo = card('arbo', 'Arborescence du site', `${area('content.arbo.intro', 'Introduction', { rows: 3 })}
      ${area('content.arbo.tree', 'Pages (une par ligne)', { rows: 12, ph: "G1 → Page d'accueil\n  G2 → Sous-page" })}
      <p class="caption">« G1 → Nom de la page ». Commencez la ligne par deux espaces ou « - » pour une sous-page.</p>${area('content.arbo.note', 'Note sous l\'arborescence', { rows: 3 })}`, 'arbo');

    const seo = card('seo', 'Référencement', `<div class="form-grid">${inp('content.seo.title', 'Titre de la section', { wide: true, ph: 'Référencement' })}</div>${area('content.seo.text', 'Texte', { rows: 9 })}${HINT}`, 'seo');

    const phases = c.planning?.phases || [];
    const planning = card('planning', 'Rétroplanning', `${area('content.planning.intro', 'Introduction', { rows: 3 })}
      <div class="form-grid">${inp('content.planning.start', 'Date de démarrage (facultative, affiche les dates)', { type: 'date' })}</div>
      <div class="pf-phases"><div class="pf-phase head" aria-hidden="true"><span class="caption">Étape</span><span class="caption">Semaine de début</span><span class="caption">Durée (sem.)</span><span></span></div>
      ${phases.map((ph, i) => `<div class="pf-phase"><input class="input" data-pf="content.planning.phases.${i}.label" value="${esc(ph.label || '')}" aria-label="Étape ${i + 1}">
        <input class="input" type="number" min="1" step="1" data-pf="content.planning.phases.${i}.start" data-num value="${esc(ph.start ?? 1)}" aria-label="Semaine de début">
        <input class="input" type="number" min="1" step="1" data-pf="content.planning.phases.${i}.weeks" data-num value="${esc(ph.weeks ?? 1)}" aria-label="Durée en semaines">${tools('phase', i, phases.length)}</div>`).join('')}</div>
      <button type="button" class="kadd" data-act="pf-add-phase">${ctx.icon('plus')}Ajouter une étape</button>`, 'planning');

    const lines = c.devis?.lines || [];
    const devis = card('devis', 'Devis et CGV', `${area('content.devis.intro', 'Introduction', { rows: 3 })}
      <div class="form-grid">${inp('content.devis.number', 'N° de devis (Tiime)', { ph: '478' })}${inp('content.devis.date', 'Date du devis', { type: 'date' })}${inp('content.devis.title', 'Intitulé', { wide: true })}</div>
      <div class="pf-lines"><div class="pf-line head" aria-hidden="true"><span class="caption">Désignation et détail</span><span class="caption">Qté</span><span class="caption">PU HT (€)</span><span></span></div>
      ${lines.map((l, i) => `<div class="pf-line"><div class="stack"><input class="input" data-pf="content.devis.lines.${i}.label" value="${esc(l.label || '')}" placeholder="Désignation" aria-label="Désignation ligne ${i + 1}">
          <textarea class="input" rows="2" data-pf="content.devis.lines.${i}.detail" placeholder="Détail (facultatif)" aria-label="Détail ligne ${i + 1}">${esc(l.detail || '')}</textarea></div>
        <input class="input" type="number" step="0.5" data-pf="content.devis.lines.${i}.qty" data-num value="${esc(l.qty ?? 1)}" aria-label="Quantité">
        <input class="input" type="number" step="0.01" data-pf="content.devis.lines.${i}.price" data-num value="${esc(l.price ?? '')}" placeholder="0" aria-label="Prix unitaire HT">${tools('line', i, lines.length)}</div>`).join('')}</div>
      <button type="button" class="kadd" data-act="pf-add-line">${ctx.icon('plus')}Ajouter une ligne</button>
      <div class="form-grid">${inp('content.devis.vat', 'TVA (%)', { type: 'number', step: '0.1' })}${inp('content.devis.deposit', 'Acompte à la signature (%)', { type: 'number', step: '1' })}
        ${inp('content.devis.validity', 'Validité', { ph: '1 mois' })}<div class="field"><span>Totaux</span><p class="pf-totals label-m num" data-pf-totals>${totals()}</p></div>
        ${inp('content.devis.pdf_url', 'Lien vers le devis PDF (Dropbox, Tiime…)', { wide: true, ph: 'https://www.dropbox.com/…' })}</div>
      ${area('content.devis.note', 'Note sous le devis (facultative)', { rows: 2 })}
      <div class="form-grid">${inp('content.cgv.url', 'CGV : lien propre à cette proposition (vide = lien commun)', { wide: true, ph: ctx.D().settings.proposals?.cgv_url || '' })}</div>
      ${area('content.cgv.text', 'CGV : texte complet affiché sur la page (facultatif)', { rows: 4, ph: 'Laisser vide pour n\'afficher que le lien' })}`, 'devis');

    const contact = card('contact', 'Contact', `${area('content.contact.text', 'Texte', { rows: 3, ph: "Si vous avez la moindre question sur votre projet, n'hésitez pas à nous contacter par mail ou directement réserver un créneau de rendez-vous. Vous pouvez aussi nous joindre par téléphone." })}
      <p class="caption">Mail, rendez-vous, téléphone et réseaux sont communs à toutes les propositions.</p><button type="button" class="btn secondary small" data-act="pf-settings">Modifier les coordonnées</button>`);

    return ctx.topbar(p.name || 'Proposition', `${live.status === 'published' ? 'En ligne' : 'Brouillon'}${live.has_password ? ' · protégée par mot de passe' : ''} · ${(c.subtitle || '').slice(0, 80)}`,
      `${statusLabel()}<a class="btn ghost" href="#/propositions">Toutes les propositions</a><button class="btn secondary" data-act="pf-preview">Aperçu</button>${live.status === 'published' ? '' : '<button class="btn" data-act="pf-publish" data-id="1">Publier</button>'}`)
      + `<div class="settings pf-editor"><nav class="card subnav" aria-label="Sections">${sections.map(([id, l], i) => `<a href="#/propositions/${p.id}" data-act="pf-scroll" data-id="pf-${id}" class="${i ? '' : 'on'}">${l}</a>`).join('')}</nav>
        <div class="col grow">${share}${head}${projet}${arbo}${seo}${planning}${devis}${contact}</div></div>`;
  }

  function totals() {
    const d = E.p?.content?.devis || {};
    const ht = (d.lines || []).reduce((s, l) => s + num(l.qty ?? 1) * num(l.price), 0);
    const ttc = ht * (1 + num(d.vat ?? 20) / 100);
    return `${eur(ht)} HT · ${eur(ttc)} TTC`;
  }

  // ---------- Enregistrement ----------
  function touch() {
    E.dirty = true;
    clearTimeout(E.timer);
    E.timer = setTimeout(() => flush(), 900);
    const s = document.querySelector('.pf-save');
    if (s) s.outerHTML = statusLabel();
  }
  async function flush() {
    clearTimeout(E.timer);
    if (!E.p || !E.dirty || E.saving) return;
    const p = E.p;
    if (!String(p.name || '').trim()) { E.error = 'Le nom du prospect est obligatoire.'; const s = document.querySelector('.pf-save'); if (s) s.outerHTML = statusLabel(); return; }
    E.saving = true; E.dirty = false;
    const body = { id: p.id, name: p.name, slug: p.slug, client_id: p.client_id || 0, services: p.services, content: p.content };
    try {
      const r = await ctx.api('prop_save', body);
      replace(r.proposal);
    } catch (e) { if (e.message !== E.error) ctx.toast(e.message, true); E.error = e.message; E.dirty = true; }
    E.saving = false;
    const s = document.querySelector('.pf-save');
    if (s) s.outerHTML = statusLabel();
    if (!E.dirty) E.error = '';
    const s2 = document.querySelector('.pf-save');
    if (s2) s2.outerHTML = statusLabel();
    if (E.dirty && !E.error) touch();
  }
  function replace(row) {
    const all = ctx.D().proposals;
    const i = all.findIndex((x) => x.id === row.id);
    if (i >= 0) all[i] = row; else all.unshift(row);
    if (E.p && E.p.id === row.id) { E.p.slug = row.slug; }
  }
  const rerender = () => { const y = window.scrollY; ctx.render(); window.scrollTo(0, y); };
  const structural = (fn) => { fn(E.p.content); touch(); rerender(); };

  // ---------- Images ----------
  function pickImage(accept) {
    return new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => res(i.files[0] || null); i.click(); });
  }
  // La couverture est réduite à 2400 px de large dans le navigateur (photos d'appareil trop lourdes sinon).
  async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    const bmp = await createImageBitmap(file).catch(() => null);
    if (!bmp || bmp.width <= 2400 && file.size < 2.5e6) return file;
    const k = Math.min(1, 2400 / bmp.width);
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.86));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  }
  async function upload(kind, remove = false) {
    await flush();
    const fd = new FormData();
    fd.append('id', E.p.id); fd.append('kind', kind);
    if (remove) fd.append('remove', '1');
    else {
      const f = await pickImage(kind === 'logo' ? 'image/png,image/svg+xml,image/webp,image/jpeg' : 'image/jpeg,image/png,image/webp');
      if (!f) return;
      const file = kind === 'logo' ? f : await shrink(f);
      if (file.size > 10e6) throw new Error('Image trop lourde (10 Mo maximum).');
      fd.append('file', file);
      ctx.toast('Envoi de l\'image…');
    }
    const r = await ctx.apiUpload('prop_upload', fd);
    replace(r.proposal);
    rerender();
  }

  // ---------- Fenêtres ----------
  function newModal(preset) {
    ctx.modal({ title: 'Nouvelle proposition', submit: 'Créer la page',
      fields: [{ name: 'name', label: 'Nom du prospect', required: true, wide: true, placeholder: 'Tissus du Renard' },
        ...SERVICES.map(([k, l]) => ({ name: 's_' + k, label: l, type: 'checkbox' })),
        { name: 'client_id', label: 'Relier à un client existant (facultatif)', type: 'select', options: ctx.D().clients.map((c) => [c.id, c.name]), placeholder: 'Aucun, nouveau prospect', wide: true }],
      values: preset && SVC[preset] ? { ['s_' + preset]: true } : { s_webflow: true, s_seo: true },
      note: 'Les sections sont pré-remplies selon les prestations cochées (textes des pages projets clients de cete.studio) : il reste à ajuster, chiffrer le devis et ajouter couverture et logo.',
      onSubmit: async (v) => {
        const services = SERVICES.map(([k]) => k).filter((k) => v['s_' + k]);
        const r = await ctx.api('prop_save', { name: v.name, client_id: Number(v.client_id) || 0, services, content: template(v.name.trim(), services) });
        replace(r.proposal);
        E.id = 0;
        location.hash = `#/propositions/${r.proposal.id}`;
      } });
  }
  function settingsModal() {
    const s = ctx.D().settings.proposals || {};
    const F = [['email', 'E-mail de contact', 'email'], ['phone', 'Téléphone'], ['meeting_url', 'Lien de prise de rendez-vous', 'url', true], ['website', 'Site Cété Studio'], ['linkedin', 'LinkedIn'], ['instagram', 'Instagram'], ['facebook', 'Facebook'],
      ['cgv_label', 'Titre des CGV', '', true], ['cgv_url', 'Lien des CGV (PDF)', 'url', true]];
    ctx.modal({ title: 'Coordonnées et CGV', values: s, fields: F.map(([name, label, type, wide]) => ({ name, label, type: type || 'text', wide: !!wide })),
      note: 'Affichés en bas de chaque proposition (contact, réseaux, CGV). Une proposition peut avoir son propre lien de CGV.',
      onSubmit: async (v) => { await ctx.api('settings', { k: 'proposals', v }); ctx.D().settings.proposals = v; ctx.toast('Coordonnées enregistrées.'); rerender(); } });
  }

  // ---------- Actions ----------
  const move = (arr, i, dir) => { const j = i + dir; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
  const path = { block: (c) => c.blocks, phase: (c) => c.planning.phases, line: (c) => c.devis.lines };
  const actions = {
    'pf-new': (id) => newModal(id),
    'pf-settings': () => settingsModal(),
    'pf-copy-link': async (id) => { const p = byId(id); await navigator.clipboard.writeText(pubUrl(p)); ctx.toast('Lien copié.'); },
    'pf-scroll': (id, el) => { document.querySelectorAll('.pf-editor .subnav a').forEach((a) => a.classList.toggle('on', a === el)); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
    'pf-section': (key) => structural((c) => { c.sections = c.sections || {}; c.sections[key] = c.sections[key] === false; }),
    'pf-service': (k) => { const s = E.p.services; E.p.services = s.includes(k) ? s.filter((x) => x !== k) : [...s, k]; touch(); rerender(); },
    'pf-add-block': () => structural((c) => { (c.blocks = c.blocks || []).push({ title: 'Nouveau bloc', items: [{ title: '', text: '' }] }); }),
    'pf-add-item': (i) => structural((c) => { (c.blocks[Number(i)].items = c.blocks[Number(i)].items || []).push({ title: '', text: '' }); }),
    'pf-add-phase': () => structural((c) => { c.planning = c.planning || {}; const ph = (c.planning.phases = c.planning.phases || []); const last = ph[ph.length - 1]; ph.push({ label: '', start: last ? num(last.start) + num(last.weeks) : 1, weeks: 1 }); }),
    'pf-add-line': () => structural((c) => { c.devis = c.devis || {}; (c.devis.lines = c.devis.lines || []).push({ label: '', detail: '', qty: 1, price: '' }); }),
    'pf-move': (kind, el) => structural((c) => { const i = Number(el.dataset.i), dir = Number(el.dataset.dir); if (kind === 'item') move(c.blocks[i].items, Number(el.dataset.j), dir); else move(path[kind](c), i, dir); }),
    'pf-remove': (kind, el) => {
      if (el.dataset.armed !== '1') { el.dataset.armed = '1'; el.classList.add('armed'); el.title = 'Cliquer encore pour supprimer'; setTimeout(() => { el.dataset.armed = ''; el.classList.remove('armed'); }, 2500); return; }
      structural((c) => { const i = Number(el.dataset.i); if (kind === 'item') c.blocks[i].items.splice(Number(el.dataset.j), 1); else path[kind](c).splice(i, 1); });
    },
    'pf-protect': async () => {
      const live = byId(E.p.id);
      if (E.protect && live.has_password) { const r = await ctx.api('prop_save', { id: E.p.id, protect: false }); replace(r.proposal); E.revealed = null; ctx.toast('Protection retirée : la page est accessible avec le lien seul.'); }
      E.protect = !E.protect; E.pass = ''; rerender();
    },
    'pf-reveal': async () => { E.revealed = E.revealed != null ? null : (await ctx.api('prop_reveal', { id: E.p.id })).value; rerender(); },
    'pf-copy-pass': async () => { await navigator.clipboard.writeText((await ctx.api('prop_reveal', { id: E.p.id })).value); ctx.toast('Mot de passe copié.'); },
    'pf-copy-message': async () => {
      const live = byId(E.p.id);
      const pass = live.has_password ? (await ctx.api('prop_reveal', { id: E.p.id })).value : '';
      const msg = `Bonjour,\n\nVous trouverez la présentation de votre projet, le devis et nos conditions générales de vente sur cette page :\n${pubUrl(live)}${pass ? `\nMot de passe : ${pass}` : ''}\n\nJe reste disponible pour en parler.\n\nBien à vous,\n${ctx.S.user.name}\nCété Studio`;
      await navigator.clipboard.writeText(msg);
      ctx.toast('Message copié, prêt à coller dans un e-mail.');
    },
    'pf-publish': async (on) => {
      await flush();
      if (E.protect && E.pass) await savePass();
      if (E.protect && !byId(E.p.id).has_password) throw new Error('Choisis un mot de passe ou désactive la protection avant de publier.');
      const r = await ctx.api('prop_publish', { id: E.p.id, on: on === '1' });
      replace(r.proposal); rerender();
      ctx.toast(on === '1' ? 'Page publiée. Le lien est prêt à être partagé.' : 'Page dépubliée : le lien ne fonctionne plus.');
    },
    'pf-preview': async () => { const w = window.open('', '_blank'); await flush(); const url = `/p/${byId(E.p.id).slug}`; if (w) w.location.href = url; else window.open(url, '_blank'); },
    'pf-image': (kind) => upload(kind),
    'pf-image-remove': (kind) => upload(kind, true),
    'pf-duplicate': async () => {
      await flush();
      ctx.modal({ title: 'Dupliquer la proposition', submit: 'Dupliquer', values: { name: '' }, fields: [{ name: 'name', label: 'Nom du nouveau prospect', required: true, wide: true }],
        note: 'Contenu, couverture et logo sont copiés. La copie est un brouillon, sans mot de passe.',
        onSubmit: async (v) => { const r = await ctx.api('prop_duplicate', { id: E.p.id, name: v.name }); replace(r.proposal); E.id = 0; location.hash = `#/propositions/${r.proposal.id}`; } });
    },
    'pf-delete': async (id, el) => {
      if (el.dataset.armed !== '1') { el.dataset.armed = '1'; el.textContent = 'Confirmer la suppression'; return; }
      clearTimeout(E.timer);
      await ctx.api('prop_delete', { id: E.p.id });
      ctx.D().proposals = list().filter((x) => x.id !== E.p.id);
      E.id = 0; E.p = null; E.dirty = false;
      location.hash = '#/propositions';
      ctx.toast('Proposition supprimée.');
    },
  };
  async function savePass() {
    const r = await ctx.api('prop_save', { id: E.p.id, protect: true, password: E.pass });
    replace(r.proposal); E.pass = ''; E.revealed = null;
    ctx.toast('Mot de passe enregistré.');
  }

  // Saisie : met à jour le brouillon sans redessiner (le curseur reste en place), puis enregistre automatiquement.
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.matches('[data-pass]')) { E.pass = el.value; return; }
    if (!el.matches('[data-pf]') || !E.p) return;
    let v = el.value;
    if (el.hasAttribute('data-list')) v = v.split(',').map((x) => x.trim()).filter(Boolean);
    else if (el.hasAttribute('data-num')) v = v === '' ? '' : Number(v);
    if (el.dataset.pf === 'client_id') v = Number(v) || null;
    set(E.p, el.dataset.pf, v);
    if (el.dataset.pf === 'name') { const h = document.querySelector('.topbar h1'); if (h) h.textContent = v || 'Proposition'; }
    const t = document.querySelector('[data-pf-totals]');
    if (t && el.dataset.pf.startsWith('content.devis')) t.textContent = totals();
    touch();
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-pass]') && E.pass.trim()) ctx.guard(savePass)().then(rerender);
    if (el.matches('[data-pf-insert]') && el.value) { const k = el.value; structural((c) => { (c.blocks = c.blocks || []).push(structuredClone(BLOCKS[k])); }); }
  });
  document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 's' && E.p && subId()) { e.preventDefault(); ctx.guard(flush)(); } });
  window.addEventListener('beforeunload', (e) => { if (E.dirty || E.saving) { flush(); e.preventDefault(); e.returnValue = ''; } });

  function view() {
    const id = subId();
    if (id && load(id)) return viewEditor();
    if (E.dirty) flush();
    E.id = 0; E.p = null;
    return viewList();
  }
  function after(root) {
    if (!E.p) return;
    const links = [...root.querySelectorAll('.pf-editor .subnav a')];
    const secs = links.map((a) => document.getElementById(a.dataset.id));
    const update = () => {
      if (!links[0]?.isConnected) { window.removeEventListener('scroll', update); return; }
      let cur = 0;
      secs.forEach((s, i) => { if (s && s.getBoundingClientRect().top <= 140) cur = i; });
      links.forEach((a, i) => a.classList.toggle('on', i === cur));
    };
    window.removeEventListener('scroll', E.onScroll || (() => {}));
    E.onScroll = update;
    window.addEventListener('scroll', update, { passive: true });
  }
  // Quitter l'éditeur (autre page, autre proposition) : enregistrement immédiat de ce qui reste.
  window.addEventListener('hashchange', () => { if (E.p && subId() !== E.id) { flush(); } }, true);

  return { init: (c) => { ctx = c; }, view, after, actions, title: () => (E.p ? E.p.name : null) };
})();
