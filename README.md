# Environnement Cete

Outil de gestion interne de Cété Studio : chiffre d'affaires, comptabilité, base clients, kanban projets et configuration.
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

Le bouton « Mettre à jour depuis Tiime » enregistre une demande, lisible avec `window.ceteSyncRequested()`.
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
