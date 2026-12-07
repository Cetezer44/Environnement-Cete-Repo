// Lecture de Tiime (lecture seule) dans un onglet de fond, refermé à la fin.
const COMPANY = 74007;
const HOME = `https://apps.tiime.fr/companies/${COMPANY}/home`;
const INVOICES = `https://apps.tiime.fr/companies/${COMPANY}/invoice/invoices?page=1`;
const TRANSACTIONS = `https://apps.tiime.fr/companies/${COMPANY}/account/transactions?page=1&hide_refused=false`;
const LOGIN = 'Tiime demande une connexion : connecte-toi à Tiime dans Chrome, puis relance la mise à jour.';

let running = null;

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== 'cete-tiime-read') return;
  if (!running) running = readTiime(sender.tab).finally(() => { running = null; });
  running.then((payload) => sendResponse({ payload }), (e) => sendResponse({ error: e.message || String(e) }));
  return true; // réponse asynchrone
});

async function readTiime(fromTab) {
  const tab = await chrome.tabs.create({ url: HOME, active: false, ...(fromTab ? { windowId: fromTab.windowId, index: fromTab.index + 1 } : {}) });
  try {
    await loaded(tab.id, 'apps.tiime.fr');
    const home = await run(tab.id, readHome);
    if (home.error) throw new Error(home.error);
    await chrome.tabs.update(tab.id, { url: INVOICES });
    await loaded(tab.id, 'apps.tiime.fr');
    const inv = await run(tab.id, readInvoices);
    if (inv.error) throw new Error(inv.error);
    await chrome.tabs.update(tab.id, { url: TRANSACTIONS });
    await loaded(tab.id, 'apps.tiime.fr');
    const tx = await run(tab.id, readTransactions);
    if (tx.error) throw new Error(tx.error);
    // transactions_mode « merge » : seule la période lue (100 dernières opérations) est remplacée en base.
    return { asOf: new Date().toISOString(), year: new Date().getFullYear(), ...home, invoices: inv.invoices, drafts: inv.drafts, transactions: tx.transactions, transactions_mode: 'merge' };
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}

// Attend la fin du chargement ; une redirection hors de Tiime = écran de connexion.
function loaded(tabId, host) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { chrome.tabs.onUpdated.removeListener(on); reject(new Error('Tiime met trop de temps à répondre.')); }, 45000);
    function on(id, info, t) {
      if (id !== tabId || info.status !== 'complete') return;
      clearTimeout(timer); chrome.tabs.onUpdated.removeListener(on);
      if (!t.url || new URL(t.url).hostname !== host) reject(new Error(LOGIN)); else resolve();
    }
    chrome.tabs.onUpdated.addListener(on);
  });
}

async function run(tabId, func) {
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId }, func });
    return res?.result || { error: 'Lecture de Tiime vide.' };
  } catch (e) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (t?.url && !t.url.startsWith('https://apps.tiime.fr/')) throw new Error(LOGIN);
    throw e;
  }
}

// ----- Fonctions exécutées dans la page Tiime (autonomes : pas de variable extérieure) -----

async function readHome() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const num = (s) => parseFloat(s.replace(/[^\d,\-−]/g, '').replace('−', '-').replace(',', '.'));
  const AMOUNT = /-?−?\s?\d[\d\s  ]*,\d{2}\s*€/;
  const amount = (tag, after) => {
    const el = document.querySelector(tag);
    if (!el) return null;
    let t = el.innerText;
    if (after && t.includes(after)) t = t.slice(t.indexOf(after) + after.length);
    const m = t.match(AMOUNT);
    return m ? num(m[0]) : null;
  };
  for (let i = 0; i < 60; i++) {
    if (location.pathname.includes('/login') || location.hostname !== 'apps.tiime.fr') return { error: 'Tiime demande une connexion : connecte-toi à Tiime dans Chrome, puis relance la mise à jour.' };
    if (amount('app-bank-accounts-balance-indicator') !== null && amount('app-owed-by-clients-indicator') !== null) break;
    await sleep(500);
  }
  await sleep(800); // laisse le temps aux indicateurs secondaires (TVA)
  const out = {};
  const treso = amount('app-bank-accounts-balance-indicator');
  const due = amount('app-owed-by-clients-indicator');
  const tva = amount('app-vat-detail-indicator', 'Estimation');
  if (treso === null && due === null) return { error: "Accueil Tiime illisible (solde et créances introuvables) : la présentation de Tiime a peut-être changé." };
  if (treso !== null) out.treso = treso;
  if (due !== null) out.dueTTC = due;
  if (tva !== null) out.tvaEst = tva;
  const vatText = document.querySelector('app-vat-detail-indicator')?.innerText.replace(/\s+/g, ' ') || '';
  const d = vatText.match(/Dont\s+(.+?€)\s+à payer avant le\s+(\d{2})\/(\d{2})\/\d{4}/);
  if (d) out.tvaDetail = `Dont ${d[1]} à payer avant le ${d[2]}/${d[3]}`;
  return out;
}

async function readInvoices() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let last = -1, stable = 0;
  for (let i = 0; i < 60; i++) {
    const n = document.querySelectorAll('tds-body-row').length;
    if (n > 0 && n === last) { if (++stable >= 3) break; } else stable = 0;
    last = n;
    await sleep(500);
  }
  const MO = { 'janv.': 0, 'févr.': 1, 'mars': 2, 'avr.': 3, 'mai': 4, 'juin': 5, 'juil.': 6, 'août': 7, 'sept.': 8, 'oct.': 9, 'nov.': 10, 'déc.': 11 };
  const num = (s) => parseFloat(s.replace(/[^\d,\-−]/g, '').replace('−', '-').replace(',', '.'));
  const MAP = { 'JOAKIM BIRCH JOAKIM': 'Joakim Birch', 'FOLLI ELSA': 'Elsa Folli', 'MARSEA BASTIA': 'Marsea Bastia', 'THE LAZY DOG': 'The Lazy Dog' };
  const tc = (n) => MAP[n] || ((n === n.toUpperCase() && /\s/.test(n)) ? n.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : n);
  const p2 = (v) => String(v).padStart(2, '0');
  const clean = (l) => l.replace(/\s*Facture issue du devis n°\s*\d+.*$/i, '').trim().slice(0, 120);
  const rows = [...document.querySelectorAll('tds-body-row')].map((r) => {
    const k = r.children;
    const parts = [...k[3].querySelectorAll('span')].filter((e) => e.children.length === 0 && e.innerText.trim()).map((e) => e.innerText.trim());
    return { d: k[0].innerText.trim(), n: k[2].innerText.trim().replace(/\s+/g, ' '), cl: parts[0] || '', lab: parts.slice(1).join(' '), a: k[4].innerText.trim(), s: k[5].innerText.trim() };
  });
  let year = new Date().getFullYear(), prevM = null;
  const invoices = [], drafts = [];
  for (const r of rows) {
    const m = r.d.match(/^(\d+)\s+(\S+)/);
    if (!m || !(m[2] in MO)) continue;
    const [type, no] = r.n.split(' ');
    if (r.s === 'Brouillon') {
      const q = r.lab.match(/devis n°\s*(\d+)/i);
      drafts.push({ client: tc(r.cl), label: clean(r.lab), amount_ht: num(r.a), quote: q ? q[1] : '' });
      continue;
    }
    const mo = MO[m[2]];
    if (prevM !== null && mo > prevM) year--;
    prevM = mo;
    if (!no) continue;
    invoices.push({ number: no, client: tc(r.cl), label: (type === 'Facture' ? '' : type + ' · ') + clean(r.lab), date: year + '-' + p2(mo + 1) + '-' + p2(+m[1]), amount_ht: num(r.a), status: type === 'Avoir' || r.s === 'Annulée' ? 'annulee' : /^Payée?$/.test(r.s) ? 'payee' : 'envoyee' });
  }
  // Même contrôle que la tâche planifiée : une page incomplète n'est jamais envoyée.
  if (rows.length < 100 || invoices.length < 80) return { error: `Liste des factures Tiime incomplète (${rows.length} lignes, ${invoices.length} factures lues) : rien n'a été envoyé.` };
  return { invoices, drafts };
}

async function readTransactions() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let last = -1, stable = 0;
  for (let i = 0; i < 60; i++) {
    const n = document.querySelectorAll('tds-body-row').length;
    if (n > 0 && n === last) { if (++stable >= 3) break; } else stable = 0;
    last = n;
    await sleep(500);
  }
  const MO = { 'janv.': 0, 'févr.': 1, 'mars': 2, 'avr.': 3, 'mai': 4, 'juin': 5, 'juil.': 6, 'août': 7, 'sept.': 8, 'oct.': 9, 'nov.': 10, 'déc.': 11 };
  const num = (s) => parseFloat(s.replace(/[^\d,\-−+]/g, '').replace('−', '-').replace(',', '.'));
  const p2 = (v) => String(v).padStart(2, '0');
  const txt = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim();
  let year = new Date().getFullYear(), prevM = null;
  const transactions = [];
  const rows = document.querySelectorAll('tds-body-row');
  for (const r of rows) {
    const k = r.children;
    const m = txt(k[1]).match(/^(\d+)\s+(\S+)/);
    if (!m || !(m[2] in MO)) continue;
    const mo = MO[m[2]];
    if (prevM !== null && mo > prevM) year--; // liste de la plus récente à la plus ancienne
    prevM = mo;
    const amount = num(txt(k[4]));
    if (!Number.isFinite(amount)) continue;
    transactions.push({ date: year + '-' + p2(mo + 1) + '-' + p2(+m[1]), label: txt(k[3]).slice(0, 190), category: txt(k[5]).slice(0, 190), amount });
  }
  if (rows.length < 20 || transactions.length < rows.length * 0.9) return { error: `Liste des transactions Tiime incomplète (${rows.length} lignes, ${transactions.length} lues) : rien n'a été envoyé.` };
  return { transactions };
}
