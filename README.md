# site-services

Site one-page en hébreu (RTL) pour présenter mes services locaux à Kiryat Malachi et environs :

- **Support IT complet** pour petites structures : dépannage, pare-feu, Wi-Fi, réseaux, systèmes et postes de travail, Microsoft 365, sauvegardes.
- **Sites vitrines simples** pour commerces (pas de projets complexes).

Site 100 % statique : HTML et CSS. Pas de framework, pas de build, pas de backend. Le contact passe uniquement par WhatsApp.

## Contenu du dossier

```
site-services/
  index.html      → toute la page (textes en hébreu)
  css/style.css   → mise en page et couleurs
  images/         → favicon.svg, captures des exemples (demo-barber.svg, demo-portfolio.svg), samuel.jpg (photo à ajouter)
  README.md       → ce fichier
```

## Ouvrir le site en local

1. Ouvrir le dossier `site-services` dans l'Explorateur Windows.
2. Double-cliquer sur `index.html`.
3. La page s'ouvre dans le navigateur par défaut. Aucune installation nécessaire.

Pour voir le rendu mobile : touche `F12` dans Chrome ou Edge, puis l'icône téléphone (ou `Ctrl+Shift+M`), et choisir une largeur de 360 px.

Les polices (Frank Ruhl Libre pour les titres, Assistant pour le texte) viennent de Google Fonts : sans connexion internet, le navigateur utilise une police système, le site reste lisible.

## Modifier les textes

Tous les textes sont dans `index.html`. Chaque section est précédée d'un commentaire repère :

| Repère dans le fichier | Section |
|---|---|
| `===== HERO =====` | titre, sous-titre, bouton WhatsApp du haut |
| `===== SERVICES =====` | les deux familles de services |
| `===== WHY ME =====` | « pourquoi moi » |
| `===== PRICING =====` | tarifs |
| `===== CONTACT =====` | bloc contact final |

Ouvrir `index.html` avec un éditeur de texte (Bloc-notes, VS Code), modifier le texte entre les balises, enregistrer, puis recharger la page dans le navigateur (`F5`).

Le titre de l'onglet et la description pour Google sont dans les balises `<title>` et `<meta name="description">` en haut du fichier.

## Modifier les tarifs

Aucun prix n'est écrit pour l'instant. Chaque valeur à compléter est un **placeholder** visible en jaune sur la page, dans une balise comme :

```html
<span class="placeholder">[מחיר]</span>
```

Pour mettre un vrai prix, remplacer **toute la balise** par la valeur. Exemple :

```html
<!-- avant -->
<p class="price"><span class="placeholder">[מחיר]</span> ₪</p>
<!-- après -->
<p class="price">250 ₪</p>
```

Placeholders à remplir (chercher `placeholder` dans `index.html`) :

1. Appel de service : prix + unité (par heure / par visite).
2. Suivi IT mensuel : prix + ce qui est inclus.
3. Site vitrine : prix de départ + ce qui est inclus et délai.
4. Note de bas de tarifs : TVA, déplacements, hébergement, nom de domaine.

Vérification finale : une recherche de `placeholder` dans `index.html` ne doit plus rien trouver (sauf dans le commentaire au-dessus de la section tarifs).

## Modifier le numéro WhatsApp

Le numéro apparaît **4 fois** dans `index.html` :

- 3 liens `https://wa.me/972587967455` (en-tête, hero, contact) ;
- 1 affichage lisible `058-796-7455` dans le bloc contact.

Méthode : dans VS Code ou Bloc-notes, `Ctrl+H` (Rechercher/Remplacer) :

1. Remplacer `972587967455` par le nouveau numéro au format international, **sans `+`, sans espaces, sans le 0 initial** (exemple : `0521234567` devient `972521234567`).
2. Remplacer `058-796-7455` par le nouveau numéro au format local.

## Publication

> Rien de cette section n'a été exécuté. À faire soi-même, quand le site est prêt (prix remplis).

### 1. Créer le dépôt GitHub

1. Se connecter sur https://github.com.
2. Bouton **New** (nouveau dépôt).
3. Nom : `site-services`. Visibilité : Public ou Private, au choix.
4. **Ne cocher aucune option** (pas de README, pas de .gitignore, pas de licence) : le dossier local en contient déjà.
5. Cliquer **Create repository** et copier l'URL affichée (`https://github.com/<utilisateur>/site-services.git`).

### 2. Pousser le dossier local

Le dossier est déjà un dépôt git avec un premier commit. Dans un terminal ouvert dans `site-services` :

```bash
git branch -M main
git remote add origin https://github.com/<utilisateur>/site-services.git
git push -u origin main
```

Pour les modifications suivantes :

```bash
git add .
git commit -m "Mise à jour des tarifs"
git push
```

### 3. Connecter le dépôt à Cloudflare Pages

1. Se connecter sur https://dash.cloudflare.com.
2. **Workers & Pages** → **Create** → onglet **Pages** → **Connect to Git**.
3. Autoriser GitHub si demandé, puis choisir le dépôt `site-services`.
4. Réglages de build :
   - **Production branch** : `main`
   - **Framework preset** : `None`
   - **Build command** : laisser **vide**
   - **Build output directory** : `/` (la racine du dépôt)
   - **Root directory** : laisser vide (racine)
5. **Save and Deploy**.
6. Le site est en ligne sur `https://<nom-du-projet>.pages.dev`. Chaque `git push` sur `main` redéploie automatiquement.

Optionnel : brancher un nom de domaine dans le projet Pages → **Custom domains**.

## Formulaire de contact

Le formulaire de la section « יצירת קשר » envoie les messages à info@shmueldigital.com via Web3Forms (gratuit, 250 envois/mois).
Clé Web3Forms en place (compte Web3Forms lié à shmouel6@gmail.com ; destinataire à régler sur info@shmueldigital.com dans les réglages du formulaire).
Tant que la clé n'est pas mise, le bouton « שליחה » ouvre l'application mail du visiteur avec le message déjà rempli, vers info@shmueldigital.com.

## Administration (comme un petit WordPress)

Une page d'administration permet de modifier tous les textes de la page d'accueil (titres, services, prix, contact…) et d'envoyer la photo, sans toucher au code.

- **Elle est invisible** : `/admin/` et `/api/admin/` répondent comme une page qui n'existe pas tant qu'on n'a pas ouvert le lien secret.
- **Entrée** : `https://shmueldigital.com/<ADMIN_ENTRY_PATH>`. Connexion en 3 facteurs : e-mail (`ADMIN_EMAIL`), mot de passe (`ADMIN_PASSWORD`), puis code à 6 chiffres d'une application d'authentification (TOTP). La première connexion affiche un QR code à scanner ; le secret TOTP est ensuite chiffré (AES-GCM) dans KV (clé `totp`). Session de 7 jours. 5 échecs depuis la même IP = blocage 15 min.
- **Téléphone perdu** : supprimer la clé `totp` dans Workers KV → `shmueldigital-content`. La connexion suivante (mail + mot de passe) proposera un nouveau QR code.
- **Stockage** : Cloudflare KV, liaison `CONTENT` (clé `content` pour les textes, clé `photo` pour l'image). Les textes du HTML servent de valeurs d'origine ; l'admin ne stocke que ce qui a été modifié (bouton « חזרה לטקסט המקורי » pour annuler).
- Chaque élément modifiable porte un attribut `data-k` (ex. `intro.01`). Le middleware (`functions/_middleware.js`) remplace son texte à la volée.

Réglages Cloudflare (projet Pages `pashut-mahshuv` → Settings) :

| Nom | Type | Rôle |
|---|---|---|
| `CONTENT` | Liaison KV namespace | Stockage des textes et de la photo |
| `ADMIN_ENTRY_PATH` | Secret | Chemin secret (24 à 128 caractères `A-Z a-z 0-9 _ -`) |
| `ADMIN_COOKIE_SECRET` | Secret | Clé de signature du cookie (32 caractères min.) |
| `ADMIN_EMAIL` | Texte | E-mail de connexion |
| `ADMIN_PASSWORD` | Secret | Mot de passe |

Sans `ADMIN_ENTRY_PATH` ou `ADMIN_COOKIE_SECRET`, l'admin est fermée pour tout le monde. Changer `ADMIN_COOKIE_SECRET` déconnecte tout le monde et oblige à rescanner le QR code. Tests : `node --test tests/admin.test.mjs`.

## Refonte catalogue ShmuelDigital

La page d'accueil présente Rapido (version publiée et lien vers GitHub Releases), une offre de contrôle de sécurité par devis, ainsi que ServicePulse et IT Inventory comme outils en développement. Aucun paiement ou abonnement n'est activé.

Les nouveaux textes du catalogue utilisent les clés CMS `software.01` à `software.09`. Les nouveaux titre et texte d'accueil utilisent `intro.04` à `intro.06` afin de ne pas être remplacés par les anciennes personnalisations de l'accueil. Les autres sections conservent leurs clés.

Captures réelles tirées des dépôts publics :
- `images/rapido-main.png` : [Rapido — docs/main.png](https://github.com/shimon3/rapido/blob/main/docs/main.png), sous [licence MIT](https://github.com/shimon3/rapido/blob/main/LICENSE), copyright © 2026 Samuel Tuil.
- `images/security-demo.png` : [IT Security Assistant — docs/domain-audit.png](https://github.com/shimon3/it-security-assistant-v2/blob/master/docs/domain-audit.png), mode démonstration et données fictives.

Vérification : `node --test tests/*.test.mjs`.

Leonid Studio : ajout d'une fiche de présentation de la gestion des salles de sport et studios (source : [leoncosher](https://github.com/shimon3/leoncosher)). La fiche reste en préparation et redirige les demandes d'information vers WhatsApp. Aucun lien de démonstration non vérifié, aucune inscription et aucun paiement. Clés CMS : `software.10` à `software.13`.

Exemple e-commerce : Central Kosher, issu du projet de démonstration privé `mendygrocery`. La présentation porte vers le site de démonstration vérifié (`mendygrocery.pages.dev`), explicitement distinct de la boutique officielle et sans commandes/paiements réels. Aucun logo ni visuel de produits tiers n’est recopié dans le catalogue. Clés CMS : `work.12` à `work.15`.

## Formulaire de contact

`js/contact.js` envoie chaque demande par mail (Web3Forms) et à `/api/lead`, qui crée une fiche « מתעניין » dans la gestion privée. Limites : 5 demandes par heure et par adresse IP, 40 par jour au total.

Alerte Telegram : ajouter le secret `TELEGRAM_BOT_TOKEN` (Cloudflare, Production), redéployer, puis relier la conversation dans l'admin, section « התראות בטלגרם ». Sans ce secret, rien n'est envoyé.
