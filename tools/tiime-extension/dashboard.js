// Pont entre la page dashboard.cete.studio et la lecture Tiime (service worker).
// La page déclenche « cete:tiime-request » ; la lecture revient par « cete:tiime-result » (JSON en texte).
document.documentElement.dataset.ceteTiime = chrome.runtime.getManifest().version;

window.addEventListener('cete:tiime-request', (e) => {
  const id = String(e.detail || '');
  const reply = (r) => window.dispatchEvent(new CustomEvent('cete:tiime-result', { detail: JSON.stringify({ id, ...r }) }));
  try {
    chrome.runtime.sendMessage({ type: 'cete-tiime-read' }, (r) => {
      if (chrome.runtime.lastError) return reply({ error: "L'extension Tiime ne répond pas : recharge la page." });
      reply(r || { error: 'Lecture de Tiime vide.' });
    });
  } catch {
    reply({ error: "L'extension Tiime a été mise à jour : recharge la page." });
  }
});
