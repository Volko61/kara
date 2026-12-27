# Kara — Book digital Y2K

Site portfolio de **Kara**, photographe & modèle en Normandie : book digital feuilletable, séries, galerie, page à propos, contact et espace admin protégé par mot de passe pour tout gérer (photos, séries, textes, couverture, ordre, publication, mot de passe, sauvegarde JSON).

## Stack

- **Bun** + `Bun.serve` (un seul fichier `server.js`, aucune dépendance npm)
- **SQLite** natif via `bun:sqlite` (`/app/data/kara.db`)
- **Fichiers uploadés** dans `/app/data/uploads` (volume persistant Dokploy)
- Front public et admin en HTML/CSS/JS vanilla, sans build
- Compression automatique des photos en WebP côté navigateur avant upload (max 2400 px + vignette 760 px)

## Lancer en local

```bash
cd kara
ADMIN_PASSWORD='mon-mot-de-passe' SESSION_SECRET='une-longue-cle-aleatoire' \
  PORT=3000 DATA_DIR=./data bun server.js
```

- Site public : http://localhost:3000
- Backstage : http://localhost:3000/admin
- Santé : http://localhost:3000/healthz

Au premier démarrage, la base est créée avec 4 séries et 8 visuels de démonstration (SVG marqués « DÉMO »). Ils peuvent être supprimés depuis l’admin dès que les vraies photos sont ajoutées.

## Variables d’environnement

| Variable | Rôle |
| --- | --- |
| `PORT` | Port d’écoute (défaut `3000`) |
| `DATA_DIR` | Dossier persistant pour `kara.db` et `uploads/` (défaut `./data`) |
| `ADMIN_PASSWORD` | Mot de passe admin par défaut (si aucun mot de passe n’a été changé dans l’admin) |
| `SESSION_SECRET` | Clé de signature des cookies de session admin |
| `MAX_UPLOAD_MB` | Taille max d’un fichier uploadé (défaut `25`) |

## Admin

- URL : `/admin`
- Mot de passe : `ADMIN_PASSWORD` au premier accès, puis modifiable dans **Sécurité** (hash Argon2id stocké en base).
- Cookie de session `HttpOnly`, `SameSite=Lax`, `Secure` derrière HTTPS, valable 7 jours.
- Protection CSRF par en-tête `X-Kara-Admin` + vérification d’origine, rate-limit sur le login.
- Uploads : JPG, PNG, WebP, GIF, AVIF uniquement (magic bytes vérifiés, SVG refusé), 25 Mo max.
- Sauvegarde : bouton d’export JSON dans **Sécurité** (textes, séries, métadonnées photos ; les images restent dans le volume).

## Déploiement Dokploy

Le dossier contient un `Dockerfile` prêt pour Dokploy (`oven/bun:1`, port `3000`).

- Volume persistant à monter : `/app/data`
- Domaine : `kara.cheapllm.shop` (Dokploy `dokploy.cheapllm.shop`, certificat Let’s Encrypt)
- Variables à définir : `ADMIN_PASSWORD`, `SESSION_SECRET`
