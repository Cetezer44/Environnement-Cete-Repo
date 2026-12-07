# Extension Chrome « Dashboard Cété — Tiime »

Au clic sur « Mettre à jour les données Tiime » (Dashboard), l'extension ouvre Tiime dans un onglet de fond, lit l'accueil (solde, créances clients, TVA) les 100 dernières factures (montants HT) et les 100 dernières opérations bancaires, referme l'onglet et renvoie la lecture au Dashboard, qui l'enregistre avec la session en cours. Lecture seule : rien n'est modifié dans Tiime. Aucun identifiant n'est stocké : elle utilise la session Tiime déjà ouverte dans Chrome.

Installation : `chrome://extensions` › Mode développeur › « Charger l'extension non empaquetée » › ce dossier. Puis recharger dashboard.cete.studio.

Après une mise à jour de l'extension : bouton ↻ sur sa carte dans `chrome://extensions`, puis recharger le Dashboard.

Sans l'extension, le bouton garde l'ancien fonctionnement (demande traitée par la tâche planifiée).
