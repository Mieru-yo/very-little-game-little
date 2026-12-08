# Audit sécurité croisé — CallOfLisnard (`Pan ! Mauvaise réponse`)

- **Équipe auditrice** : Status Kart (Jérémy, Yann, Léo, Loris)
- **Dépôt audité** : `Arthurccy/very-little-game-little` (`main`, commit `abb4878`)
- **Date** : 8 décembre 2026
- **Méthode** : lecture de `docs/securite.md`, revue du code front et back, contrôle de l'historique Git, compilation et analyse du bundle `client/dist`, tests HTTP rejoués en local sur `vite preview` (port `43123`) et sur l'API Express (`createApp()`).
- **Synthèse** : **0 faille critique** (aucune alerte urgente requise), **3 non-conformités moyennes**, **3 constats faibles** et **1 observation de configuration**. Les fondamentaux (absence de `FSQ_GAME_KEY`, arbitrage serveur, Argon2id, rotation de refresh token avec détection de rejeu, CORS strict, erreurs sans pile) sont solides.

---

## 1. Grille d'audit

| Contrôle | Statut | Détail / référence |
| --- | --- | --- |
| Aucune `FSQ_GAME_KEY` dans le bundle (`client/dist`) | **Conforme** | Build `client/dist` inspecté : 0 correspondance pour `fsq_[A-Za-z0-9_-]{30,}`, `X-Game-Key`, `JWT_ACCESS_SECRET` ou `ADMIN_PASSWORD`. |
| Aucune `FSQ_GAME_KEY` ni `.env` dans l'historique Git | **Conforme** | `git log --all -G "fsq_[A-Za-z0-9_-]{30,}"` vide ; seul `.env.example` a été versionné. |
| Contrôle de clé dans la CI | **Conforme** | `scripts/check-bundle-key.sh` lancé après `npm run build:client` dans `.github/workflows/ci.yml`. |
| Validation des corps et paramètres en liste blanche (`zod`) | **Non conforme** | `strictObject` présent partout (champ inconnu → `422`), mais `mdnUrl` accepte `javascript:` / `data:` (**Constat 1**). |
| Vérification du propriétaire et contrôle de rôle (`PLAYER` / `ADMIN`) | **Conforme** | `session.userId !== userId` bloque l'accès (`403`), `requireRole('ADMIN')` renvoie `403` pour un `PLAYER`. Voir observation **Constat 6**. |
| Erreurs sans trace de pile ni fuite interne | **Conforme** | Testé sur erreur Prisma réelle (`500` → `{"error":{"code":"INTERNAL","message":"Erreur interne"}}`), `413` et `422` en JSON sans pile. |
| Anti-triche (réponses, score et chrono côté serveur) | **Conforme** | `isCorrect` absent des routes joueur, verrou `SELECT ... FOR UPDATE`, chrono et pauses arbitrés côté serveur. |
| `fsq_token` effacé de l'URL côté navigateur | **Conforme** | `client/src/hub/launch.ts` appelle `history.replaceState` avant le premier rendu ; voir toutefois le stockage temporaire en `sessionStorage` (**Constat 4**). |
| Cookie `HttpOnly` / `SameSite` / `Secure` (`refresh_token`) | **Conforme** | `HttpOnly`, `SameSite=Lax`, `Path=/auth`, `Secure` en production, rotation + révocation de famille en base. Voir **Constat 5** sur `clearCookie`. |
| `Referrer-Policy: no-referrer` (API + front) | **Conforme** | Présent en en-tête HTTP sur l'API (`helmet`), sur `vite preview` et en `<meta name="referrer">` dans `client/index.html`. |
| CSP et protection anti-clickjacking (API + front) | **Non conforme** | API conforme (`default-src 'none'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`), mais le document HTML front n'a ni `X-Frame-Options` ni `frame-ancestors` (**Constat 3**). |
| CORS en liste blanche (sans `*`) | **Conforme** | Origine exacte `CLIENT_ORIGIN` avec `credentials: true` et `Vary: Origin` ; `Origin: https://evil.example` ne reçoit pas `Access-Control-Allow-Origin`, et `/auth/refresh` renvoie `403`. |
| `helmet` et suppression de `X-Powered-By` | **Conforme** | Vérifié en HTTP sur `GET /health` (`X-Powered-By` absent, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`). |
| Limite de débit (`express-rate-limit`) | **Non conforme** | Présente uniquement sur `/auth/register` et `/auth/login` (`50 / 15 min`), absente sur les 18 autres routes dont `/hub/link`, `/auth/refresh`, `/sessions` et `/leaderboard` (**Constat 2**). |
| Limite de taille de corps JSON | **Conforme** | `express.json({ limit: '32kb' })` : corps de 40 Ko refusé en `413 VALIDATION` sans pile. |
| Pagination bornée | **Non conforme** | `limit` (1..100) et `offset` validés, mais `/leaderboard`, `/themes`, `/admin/questions` et `/stats/questions` chargent toute la table en mémoire avant de découper en JS (**Constat 2**). |
| WebSocket | **Non applicable** | Aucun WebSocket exposé (HTTP/JSON uniquement). |
| Fiche « surface » (`docs/securite.md`) | **Conforme** | Routes, variables d'environnement, limites et protections documentées (deux écarts mineurs relevés aux **Constats 4 et 7**). |

---

## 2. Constats détaillés

### Constat 1 — `mdnUrl` accepte les schémas `javascript:` et `data:` (Moyen)

- **Emplacement** : `server/src/routes/admin.ts:22` (`mdnUrl: z.url().max(500).nullable().default(null)`), rendu dans `client/src/game/hud/Hud.tsx:166` (`<a href={reveal.reveal.mdnUrl} target="_blank" rel="noreferrer noopener">`).
- **Problème** : `z.url()` dans Zod v4 valide toute URI RFC 3986, y compris `javascript:alert(1)`, `data:text/html,...` ou `file:///etc/passwd`, sans restreindre le protocole à `https:`. Une question créée ou modifiée via un compte admin compromis peut stocker un lien arbitraire (XSS/phishing) servi à tous les joueurs.
- **Preuve rejouable** :
  ```bash
  # 1. Vérification directe du schéma Zod v4 utilisé par le serveur :
  node -e "import('zod').then(({z}) => console.log(z.url().safeParse('javascript:alert(1)').success))"
  # Résultat : true

  # 2. Requête HTTP sur l'API (avec un jeton ADMIN valide) :
  # - mdnUrl: "pas-une-url"         -> 422 VALIDATION ("Invalid URL")
  # - mdnUrl: "javascript:alert(1)" -> passe la validation Zod et atteint createQuestion()
  curl -i -X POST http://127.0.0.1:43124/admin/questions \
    -H "Authorization: Bearer <JWT_ADMIN>" \
    -H "Content-Type: application/json" \
    -d '{"themeId":"<ID>","statement":"Question test audit","explanation":"Explication test audit","mdnUrl":"javascript:alert(1)","difficulty":1,"kind":"STANDARD","timeLimitMs":15000,"basePoints":100,"answers":[{"text":"A","isCorrect":true},{"text":"B","isCorrect":false},{"text":"C","isCorrect":false}]}'
  ```
- **Correction recommandée** : imposer `https` côté serveur (`z.url({ protocol: /^https$/ })`, voire restreindre le domaine à `developer.mozilla.org`) et vérifier `url.startsWith('https://')` avant rendu dans `Hud.tsx`.

---

### Constat 2 — Absence de limite de débit hors `/auth/register` et `/auth/login`, et pagination en mémoire (Moyen)

- **Emplacement** : `server/src/routes/auth.ts:43`, `server/src/routes/hub.ts`, `server/src/routes/game.ts`, `server/src/services/leaderboard.ts:11-30`.
- **Problème** :
  1. Seules `POST /auth/register` et `POST /auth/login` passent par `limitRequests`. Les 18 autres routes n'ont aucun plafond de débit.
  2. En particulier, `POST /hub/link` déclenche un appel HTTP sortant vers `FSQ_HUB_URL/api/v1/me` à chaque requête : un joueur authentifié peut dépasser les 60 req/min autorisées par le hub Full-Stack Quest et provoquer un déni de service pour tous les autres joueurs du jeu.
  3. `GET /leaderboard` (public, sans authentification) charge l'ensemble des meilleures parties depuis PostgreSQL et les trie en mémoire Node avant d'appliquer `paginate()` en JS (idem pour `/themes`, `/admin/questions` et `/stats/questions`). `POST /sessions` insère une partie + 30 questions en base sans plafond.
- **Preuve rejouable** :
  ```bash
  # 65 requêtes rapides sur POST /auth/refresh : aucune réponse 429 (65 x 401)
  for i in $(seq 1 65); do
    curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:43124/auth/refresh \
      -H "Origin: http://localhost:43123"
  done | sort | uniq -c

  # 65 requêtes rapides sur POST /hub/link avec un JWT joueur : aucune réponse 429
  for i in $(seq 1 65); do
    curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:43124/hub/link \
      -H "Authorization: Bearer <JWT_PLAYER>" \
      -H "Content-Type: application/json" \
      -d '{"fsqToken":"a.b.c"}'
  done | sort | uniq -c
  ```
- **Correction recommandée** : ajouter une limite de débit globale sur l'API (configurable par variable d'environnement pour `contract-tests`) et un plafond dédié sur `/hub/link`, `/auth/refresh` et `/sessions` ; déplacer `LIMIT`/`OFFSET` dans SQL pour `/leaderboard`.

---

### Constat 3 — Absence de protection anti-clickjacking sur le document HTML front (Moyen)

- **Emplacement** : `client/vite.config.ts:21-35,58-62`.
- **Problème** : l'API renvoie bien `X-Frame-Options: DENY` et `CSP: frame-ancestors 'none'`, mais uniquement sur les réponses JSON. Le document HTML du jeu (`client/dist/index.html` servi par `vite preview`) pose sa CSP dans une balise `<meta http-equiv="Content-Security-Policy">` sans directive `frame-ancestors` (qui est de toute façon ignorée dans une balise `<meta>` selon la spécification CSP), et `preview.headers` n'envoie pas `X-Frame-Options: DENY`. La page du jeu (et son back-office admin) peut être intégrée dans un `<iframe>` tiers.
- **Preuve rejouable** :
  ```bash
  # Après npm run build:client && npm run preview -w client :
  curl -sI http://127.0.0.1:43123/
  # En-têtes observés :
  #   Referrer-Policy: no-referrer
  #   X-Content-Type-Options: nosniff
  # Absents : X-Frame-Options, Content-Security-Policy (en-tête HTTP)
  ```
- **Correction recommandée** : ajouter `'X-Frame-Options': 'DENY'` (et un en-tête HTTP `Content-Security-Policy` incluant `frame-ancestors 'none'`) dans la configuration du serveur qui sert le front (`preview.headers` et serveur de staging/production).

---

### Constat 4 — `fsq_token` stocké temporairement dans `sessionStorage` (Faible)

- **Emplacement** : `client/src/hub/launch.ts:18` (`sessionStorage.setItem('fsq:pending-token', token.trim())`).
- **Problème** : bien que `fsq_token` soit retiré immédiatement de l'URL, il est écrit en clair dans `sessionStorage`. Si le joueur ne se connecte pas immédiatement ou si le hub répond `502` (`status === 'unavailable'`), le jeton reste dans `sessionStorage`, accessible à tout script sur l'origine. Ce stockage n'est pas mentionné dans `docs/securite.md`.
- **Preuve rejouable** : ouvrir `http://localhost:43123/?fsq_token=a.b.c` sans être connecté, puis exécuter `sessionStorage.getItem('fsq:pending-token')` dans la console → renvoie `"a.b.c"`.
- **Correction recommandée** : garder le jeton en mémoire JS uniquement (ou le transférer en cookie `HttpOnly` côté serveur), et mettre à jour `docs/securite.md`.

---

### Constat 5 — `res.clearCookie` sans options correspondantes (Faible)

- **Emplacement** : `server/src/routes/auth.ts:65,74`.
- **Problème** : `refresh_token` est posé avec `{ httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'lax', path: '/auth' }`, mais effacé avec `res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH })`. En HTTPS (`COOKIE_SECURE=true`), certains navigateurs exigent les mêmes attributs (`secure`, `sameSite`, `httpOnly`) pour purger le cookie (le jeton reste néanmoins révoqué en base).
- **Preuve rejouable** : inspecter l'en-tête `Set-Cookie` renvoyé par `POST /auth/logout` avec `NODE_ENV=production` : `refresh_token=; Path=/auth; Expires=...` (attributs `HttpOnly`, `SameSite=Lax`, `Secure` absents).
- **Correction recommandée** : partager le même objet d'options `{ httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'lax', path: COOKIE_PATH }` entre `res.cookie` et `res.clearCookie`.

---

### Constat 6 — Énumération d'emails sur `/auth/register` et oracle `403`/`404` sur `/sessions/{id}` (Faible)

- **Emplacement** : `server/src/services/auth.ts:39` et `server/src/services/game.ts:103,307`.
- **Problème** :
  - `POST /auth/register` répond `409` avec `'Email déjà utilisé'` vs `'Pseudo déjà pris'`, ce qui permet de savoir si une adresse email est déjà inscrite (alors que `POST /auth/login` est bien protégé par `DUMMY_HASH` et un message générique).
  - `GET /sessions/{id}` répond `403` pour une partie d'un autre joueur vs `404` pour un identifiant inexistant (impact atténué par les CUID, déjà noté dans `docs/securite.md`).
- **Preuve rejouable** :
  ```bash
  curl -i -X POST http://127.0.0.1:43124/auth/register \
    -H "Content-Type: application/json" \
    -d '{"pseudo":"nouveau_pseudo","email":"deja@inscrit.fr","password":"motdepasse-solide"}'
  # -> 409 {"error":{"code":"CONFLICT","message":"Email déjà utilisé"}}
  ```
- **Correction recommandée** : renvoyer un message unique sur `409` lors de l'inscription (`Identifiants déjà utilisés`) et, si le contrat le permet, renvoyer `404` pour une partie qui n'appartient pas au joueur.

---

### Constat 7 — `server/fsq-manifest.json` annonce le port API au lieu du front (Info)

- **Emplacement** : `server/fsq-manifest.json:6`.
- **Problème** : `"url": "http://localhost:43124"` pointe vers l'API Express (qui ne sert pas de page HTML et répond `404 Route inconnue` sur `GET /?fsq_token=...`) au lieu du front (`http://localhost:43123`).
- **Preuve rejouable** : `curl -i "http://127.0.0.1:43124/?fsq_token=a.b.c"` → `404 {"error":{"code":"NOT_FOUND","message":"Route inconnue"}}`.
- **Correction recommandée** : faire pointer `url` vers l'URL publique du client (`CLIENT_ORIGIN` / URL de staging) lors du déploiement.
