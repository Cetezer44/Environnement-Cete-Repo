# Environnement Cete

Outil de gestion interne de Cété Studio : chiffre d'affaires, comptabilité, base clients, kanban projets, agenda, messagerie et configuration.
Interface issue des maquettes Figma « Environement Cete » (Be Vietnam Pro, interface sombre, effet verre).

Le dépôt ne contient que le code. Aucune donnée (clients, factures, chiffres) ni aucun identifiant n'y figure : tout est dans la base MySQL de l'hébergement.

## Technique

- **Front** : HTML, CSS et JavaScript sans dépendance ni étape de build (`index.html`, `assets/`).
- **API** : PHP 8.1+ et PDO (`api/index.php`, `api/lib.php`), réponses JSON.
- **Base** : MySQL (hébergement mutualisé OVH). Les tables sont créées à l'installation.
- **Sécurité** : mot de passe haché (`password_hash`), session en cookie `HttpOnly` / `Secure` / `SameSite=Lax`, jeton anti-CSRF sur chaque écriture, limitation des tentatives de connexion, en-têtes CSP, `.htaccess` qui bloque `.git`, `config.php` et les sources internes.

## Installation

1. Déployer le dépôt à la racine du site (multisite OVH, déploiement Git). Un webhook GitHub (événement push) relance ce déploiement à chaque mise à jour de la branche `main`.
2. Créer une base MySQL dans l'espace client OVH.
3. Ouvrir le site : l'écran d'installation demande le serveur (`xxxx.mysql.db`), le nom, l'utilisateur et le mot de passe de la base, puis crée le compte.
4. L'installation écrit `config.php` sur le serveur (ignoré par Git) et ne peut plus être relancée ensuite.

Mot de passe perdu : vider la table `users` (phpMyAdmin), supprimer `config.php` sur l'hébergement, puis refaire l'installation. Les données sont conservées.

## Données Tiime

L'hébergement ne lit pas Tiime lui-même. Une lecture est poussée depuis une session connectée :

```js
await window.ceteSync({
  asOf: "2026-12-04T13:45:00+01:00", year: 2026,
  months: { 2026: [/* 12 montants HT */], 2025: [/* 12 montants HT */] },
  treso: 0, dueTTC: 0, unpaidHT: 0, tvaEst: 0, urssaf: 0,
  clients: [["Nom du client", 0]],          // CA HT de l'année
  unpaid: [["Nom du client", 0]],           // encours HT
  invoices: [{ number: "432", client: "Nom", label: "", date: "2026-12-04", amount_ht: 0, status: "envoyee" }],
  transactions: [{ date: "2026-12-04", label: "", category: "", amount: 0 }]
});
```

Le bouton « Mettre à jour les données Tiime » passe par l'extension Chrome `tools/tiime-extension` quand elle est installée : lecture immédiate de Tiime dans un onglet de fond, puis enregistrement (voir son README). Sans l'extension, il enregistre une demande pour la tâche planifiée, lisible avec `window.ceteSyncRequested()`.
Statuts de facture : `brouillon`, `a_facturer`, `envoyee`, `payee`, `annulee`.

## Coffre d'accès

Chaque fiche client a une liste d'accès (nom du site, identifiant, mot de passe). Les mots de passe sont chiffrés en base (libsodium) avec une clé `vault_key` générée au premier usage et ajoutée à `config.php` sur le serveur. Ils ne figurent ni dans la liste des données, ni dans les exports : chacun se dévoile à la demande (icône œil) ou se copie.

**Sauvegarde :** sans `config.php`, les mots de passe enregistrés sont illisibles. Garder une copie de ce fichier en lieu sûr.

## Import et export

Configuration > Compte et sécurité : export JSON complet, import JSON (remplace les listes fournies).
Clients > Importer : CSV `nom;contact;e-mail`.

## Développement local

```sh
CETE_SQLITE=/tmp/cete.sqlite php -S 127.0.0.1:8765
```

## Ouvrir les dossiers Dropbox dans le Finder (Mac)

Le bouton Dropbox d'une fiche client envoie un lien `cete-finder://open/<chemin>` ; la petite app « Cete Finder » (sans fenêtre ni icône dans le Dock) ouvre le dossier correspondant dans `~/Library/CloudStorage/Dropbox` ou `~/Dropbox`. Installation, une fois, dans le Terminal :

    curl -fsSL https://dashboard.cete.studio/tools/cete-finder.sh | bash

⌥-clic sur le bouton ouvre la version web de Dropbox.

## Propositions prospects

Page « Propales » (propositions prospects) : pages de présentation d'un projet (identité visuelle, site Webflow, Shopify, référencement) sur le modèle des pages « projets clients » de cete.studio, aux couleurs de l'outil. À la création, les sections sont pré-remplies selon les prestations cochées : le projet (blocs et points), l'arborescence (gabarits), le référencement, le rétroplanning (étapes en semaines, dates si une date de démarrage est indiquée), le devis (lignes, TVA, acompte, lien PDF) et les CGV, puis le contact. Enregistrement automatique.

- Publication sur `https://dashboard.cete.studio/p/<adresse>` (réécriture `.htaccess` vers `p.php`, rendu côté serveur). Un brouillon n'est visible que connecté à l'outil (aperçu).
- Mot de passe facultatif, chiffré par le coffre (il peut être recopié dans le message au client). Une fois saisi, il reste valable 30 jours sur l'appareil du client (cookie signé). 10 essais par 15 minutes.
- Couverture et logo : `private/proposals/` (hors web), servis par `p.php` aux seuls visiteurs autorisés. La couverture est réduite à 2400 px dans le navigateur.
- Coordonnées, réseaux et lien des CGV communs : bouton « Coordonnées et CGV ».
- Texte : `**gras**`, `*italique*`, `[texte](https://lien)`, `- ` en début de ligne pour une liste.

## Calendrier (Google Agenda)

Page « Calendrier » : vues jour, 3 jours, semaine et mois (raccourcis ← → T, J 3 S M, N pour un nouvel événement). Connexion par l'API Google Calendar (projet Google Cloud « environnement-cete », client OAuth « Dashboard Cete », URI de redirection `https://dashboard.cete.studio/api/oauth.php`) : Configuration › Google Agenda. Le secret client et le jeton de rafraîchissement sont chiffrés par le coffre. Création, modification, suppression, glisser-déposer et redimensionnement dans la grille.

## CMS du site cete.studio

Page « CMS » : contenu de la page d'accueil de cete.studio, en ligne sur le site en moins d'une minute.

- **Slider** : projets (nom, prestations séparées par des virgules, année, lien du site client, image de fond), ordre par glisser-déposer (le slider défile dans cet ordre, en boucle), interrupteur visible / masqué, aperçu à droite. Les images sont réduites à 2400 px dans le navigateur et rangées dans `media/site/` (publiques, ignorées par Git). À la création de la table, les 4 projets de la maquette sont repris depuis `assets/cete-home/img/`.
- **Contact & réseaux** : titre, e-mail et téléphone de la modale contact, mention du pied de page, liens des réseaux (8 au plus, dans l'ordre affiché).
- **Flux public** : `api/public.php` (GET, lecture seule, sans session) renvoie les projets visibles, le contact et les réseaux. CORS limité à `https://cete.studio` et `https://www.cete.studio`, cache 60 s. Si le flux ne répond pas, la home garde son contenu de secours.

## Mail (Gmail en IMAP / SMTP)

Page « Mail » : la boîte Gmail de Cété Studio, lue en direct (rien n'est copié en base).

- **Connexion** : Configuration › Messagerie. Validation en deux étapes activée sur le compte Google, puis un [mot de passe d'application](https://myaccount.google.com/apppasswords) (16 lettres). Il est vérifié auprès de Gmail avant d'être enregistré, puis chiffré par le coffre. « Tester la connexion » vérifie la lecture (imap.gmail.com:993) et l'envoi (smtp.gmail.com:465, repli 587 STARTTLS) sans rien envoyer.
- **Lecture** : dossiers et libellés Gmail (non-lus), recherche avec la syntaxe Gmail (`from:`, `has:attachment`…), conversations complètes (messages envoyés compris, du plus récent au plus ancien), 50 messages par page. Ouvrir une conversation la marque comme lue.
- **Actions** : archiver, corbeille, spam, remettre en boîte de réception, déplacer vers un dossier, suppression définitive (depuis la corbeille), lu / non lu (aussi au survol de chaque ligne), suivi (étoile), libellés ; sélection multiple dans la liste. **Clic droit** sur un mail (ou sur la sélection) : répondre, répondre à tous, transférer, lu / non lu, suivre, archiver, déplacer vers, spam, supprimer, créer une tâche (navigation au clavier ↑ ↓ Échap).
- **Signature** : signature HTML Cété Studio (maquette Figma « Signature_mail ») dans `assets/mail/signature.html`, logo « cete » et « STUDIO DE DESIGN DIGITAL. » en images PNG ×3 rendues avec Be Vietnam Pro (identiques dans toutes les messageries) ; fluide (600 px au plus, blocs qui passent les uns sous les autres sur mobile, tableaux conditionnels pour Outlook), coordonnées en texte avec liens ; Be Vietnam Pro appelée depuis Google Fonts (Apple Mail l'affiche, Gmail et Outlook prennent Helvetica / Arial) ; fichiers dans `assets/mail/` (adresses absolues dashboard.cete.studio, lisibles par les destinataires). Ajoutée à la fin de chaque mail, entre le message et la citation ; case « Signature » dans la fenêtre de rédaction ; Configuration › Messagerie › Modifier : activer / désactiver, ou coller une signature HTML personnalisée (vide = signature Cété Studio).
- **Trame** : chaque nouveau message ou réponse commence par « Bonjour {Prénom}, » (titre en gras ; prénom tiré du nom affiché du destinataire, sinon des contacts de la base clients ; « Bonjour à tous, » s'il y a plusieurs destinataires ; « Bonjour, » sinon) et finit par « Bonne journée. » en italique ; la salutation suit le champ « À » tant qu'elle n'est pas retouchée.
- **Envoi** : mise en forme (gras, italique, titre ; collage en texte brut, HTML nettoyé par le serveur et version texte jointe), nouveau message, répondre, répondre à tous, transférer (pièces jointes d'origine comprises), pièces jointes (25 Mo au total), nom d'expéditeur et signature. Gmail range lui-même la copie dans « Envoyés ». Les réponses restent dans le fil (`In-Reply-To`, `References`).
- **Clients** : un mail est relié au client dont l'adresse (fiche ou contacts) ou le domaine (adresses du client, site internet, hors messageries grand public) apparaît dans l'expéditeur ou les destinataires. « Relier à un client » ajoute l'adresse aux contacts du client. « Tous les échanges » (depuis un mail relié) : tous les échanges avec un client. Depuis un mail : « Créer une tâche » (kanban, client prérempli). Fiche client : « Voir les mails » ; l'icône e-mail des contacts ouvre la rédaction dans l'outil.
- **Affichage sûr** : `api/mailview.php` sert le corps du message nettoyé (ni script, ni formulaire) dans un cadre isolé, avec sa propre politique de sécurité (exception dans `.htaccess`). Images distantes toujours affichées, relayées par le serveur (l’expéditeur ne voit ni l’adresse IP ni l’appareil). Les pièces jointes HTML ou SVG sont toujours téléchargées, jamais affichées.
- **Rapidité** : connexion à Gmail gardée ouverte d'une requête à l'autre (sockets persistantes PHP, 4 processus au plus pour rester loin de la limite de 15 connexions de Gmail, vérifiée avant chaque reprise) : la session IMAP (0,6 à 0,8 s) n'est plus rouverte à chaque clic ; durées des étapes dans l'en-tête `Server-Timing` ; à l'ouverture d'un mail, objet, expéditeur et aperçu s'affichent tout de suite, le corps suit ; une conversation déjà en cours de préparation n'est jamais redemandée ; premier affichage en une seule requête (dossiers, première page, non-lus), liste des dossiers gardée 10 minutes, compteurs en rafale, liste affichée sans attendre les aperçus (lire le texte est l'étape lente chez Gmail : 0,5 s au lieu de 3 à 5 s), aperçus lus ensuite par paquets de 12 et repris de la copie locale quand ils sont connus ; conversation ouverte directement par son identifiant de fil ; les 8 premières conversations et le dossier survolé sont préparés à l'avance ; dossiers déjà vus affichés immédiatement depuis une copie locale du navigateur (12 dernières listes et dossiers, gardée après rechargement, effacée à la déconnexion) puis actualisés en arrière-plan ; après l'ouverture, les dossiers principaux et libellés sont préparés un par un quand rien d'autre n'attend ; compteurs des dossiers mis à jour à chaque action ; conversation préparée au survol de la ligne (sans la marquer comme lue, en priorité sur la préparation de fond), 8 premières conversations préparées, gardées 10 minutes ; corps des messages dépliés (le dernier et les non-lus) rendus à l'ouverture et gardés 30 minutes, chiffrés, dans `private/mailcache/`.
- **Nouveaux mails** : relève toutes les minutes (onglet visible) ; la pastille du menu « Mail » pulse et un message indique l'expéditeur et l'objet. Le nombre de non-lus s'affiche aussi dans le titre de l'onglet.
- **Raccourcis** : `c` nouveau message, `r` répondre, `a` répondre à tous, `f` transférer, `e` archiver, `#` corbeille, `j` / `k` conversation suivante / précédente, `/` recherche, `Échap` fermer. ⌘↵ envoie.
- Client IMAP et SMTP en PHP pur (sockets TLS) : aucune extension `imap` n'est nécessaire sur l'hébergement. Si l'hébergement bloquait les ports sortants 993 ou 465/587, le test de connexion l'indique.

Tests locaux (serveur IMAP et SMTP de test en clair) : `CETE_MAIL_DEV=127.0.0.1:1143:1025 CETE_SQLITE=/tmp/cete.sqlite php -S 127.0.0.1:8765`.
