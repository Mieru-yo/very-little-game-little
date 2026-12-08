# Surface

Fiche pour l'audit. Ce que le serveur expose, ce qu'il refuse, et où vivent les secrets.
Le client affiche. Le serveur arbitre. Le détail des règles de jeu reste dans
[`conception.md`](conception.md). Le contrat est [`contracts/openapi.yaml`](../contracts/openapi.yaml).

Aucun WebSocket. Le serveur n'écoute qu'en HTTP.

## Clé de jeu

`FSQ_GAME_KEY` est la clé `X-Game-Key`. Seul `server/src/services/hub.ts` la lit, au moment
d'envoyer un score au hub. Elle n'est pas dans une réponse, ni dans `client/`.

Vite n'embarque une variable que si son nom commence par `VITE_`. Ce n'est pas le cas.

La CI, après le build du client, lance `scripts/check-bundle-key.sh` :
`grep -rIE "fsq_[A-Za-z0-9_-]{30,}" client/dist client/src`. Une correspondance fait échouer le job.

L'historique Git (71 commits) ne contient aucune chaîne de ce motif. `.env` n'a jamais été versionné.
Les seules valeurs commitées sont des leurres de test (`ci-game-key`, `test-game-key`).

Si une vraie clé est un jour commitée : on la régénère auprès du hub et on met à jour `.env`.
La retirer du dernier commit ne suffit pas, elle reste dans l'historique.

## Navigateur

| Contrôle | Où |
| --- | --- |
| `fsq_token` retiré de l'URL dès l'arrivée (`history.replaceState`) | `client/src/hub/launch.ts` — déjà en place, dossier front |
| Jeton d'accès | mémoire du client, jamais `localStorage` |
| Refresh | cookie `refresh_token` : `HttpOnly`, `SameSite=Lax`, `Path=/auth`, `Secure` dès que `NODE_ENV=production` (ou `COOKIE_SECURE=true`) |
| `Referrer-Policy: no-referrer` | chaque réponse de l'API (`helmet`) |
| `Content-Security-Policy: default-src 'none'` | chaque réponse de l'API. L'API ne sert pas de page |
| `X-Frame-Options: DENY` | idem |
| `Cross-Origin-Resource-Policy: cross-origin` | le client et l'API sont deux origines. La liste blanche CORS décide qui peut lire |

La page du jeu est servie par Vite (`client/`, port 43123), pas par cette API.
Les en-têtes ci-dessus sont ceux des réponses JSON. Les poser aussi sur le document HTML
est un changement front : `client/` n'est pas modifié ici.

## CORS

Une seule origine : `CLIENT_ORIGIN` (défaut `http://localhost:43123`).
`credentials: true`. Pas de `*`. Une autre valeur d'`Origin` n'obtient pas
`Access-Control-Allow-Origin`. `Vary: Origin` est posé quand même, pour qu'un cache
ne resserve pas cette réponse au client. Le pré-vol est mis en cache 600 secondes.
`POST /auth/refresh` et `POST /auth/logout` refusent en plus une `Origin` présente
qui n'est pas celle du client (403 `FORBIDDEN`).

## Chaque route

Le corps et la query passent par Zod (`strictObject` : une propriété inconnue est un 422
`VALIDATION`, pas un champ ignoré). Le propriétaire est le `sub` du jeton d'accès.
Une partie d'un autre joueur répond 403, une partie inconnue répond 404, comme le contrat.
Le 403 confirme que l'identifiant existe.

| Route | Accès | Corps accepté | Propriétaire |
| --- | --- | --- | --- |
| `GET /health` | public | rien | — |
| `GET /fsq-manifest.json` | public (le hub) | rien | — |
| `POST /auth/register` | public, limité | `pseudo`, `email`, `password` | crée le compte |
| `POST /auth/login` | public, limité | `email`, `password` | — |
| `POST /auth/refresh` | cookie | rien | le cookie est la session |
| `POST /auth/logout` | cookie | rien | le cookie est la session |
| `GET /themes` | public | query `limit`, `offset` | — |
| `GET /leaderboard` | public | query `limit`, `offset` | — |
| `GET /sessions` | joueur | query `limit`, `offset` | ses parties seulement |
| `POST /sessions` | joueur | `mode` | la partie est créée pour lui |
| `GET /sessions/{id}` | joueur | rien | `session.userId` |
| `GET /sessions/{id}/summary` | joueur | rien | `session.userId` |
| `POST /sessions/{id}/shots` | joueur | `answerId` | `session.userId` |
| `POST /sessions/{id}/timeout` | joueur | rien | `session.userId` |
| `POST /sessions/{id}/pause` | joueur | rien | `session.userId` |
| `POST /sessions/{id}/resume` | joueur | rien | `session.userId` |
| `POST /sessions/{id}/end` | joueur | rien | `session.userId` |
| `POST /hub/link` | joueur | `fsqToken` | le lien est écrit sur son compte |
| `GET /hub/me` | joueur | rien | son lien |
| `GET /admin/questions` | admin | query `themeId`, `kind`, `includeInactive`, `limit`, `offset` | rôle `ADMIN` |
| `POST /admin/questions` | admin | question complète | rôle `ADMIN` |
| `GET /admin/questions/{id}` | admin | rien | rôle `ADMIN` |
| `PUT /admin/questions/{id}` | admin | question complète | rôle `ADMIN` |
| `DELETE /admin/questions/{id}` | admin | rien (désactive) | rôle `ADMIN` |
| `GET /stats/questions` | admin | query `limit`, `offset` | rôle `ADMIN` |

`isCorrect` ne sort que de l'administration. Le manifeste ne contient pas la clé.

## Erreurs

Un seul format : `{ "error": { "code", "message", "details"? } }`.
Le middleware `server/src/middlewares/errors.ts` convertit tout. Un 500 répond
`Erreur interne`. La pile et le message d'origine restent dans les logs.

## Limites

| Limite | Valeur | Réponse |
| --- | --- | --- |
| Corps JSON | 32 Ko | 413 `VALIDATION` |
| Page | `limit` de 1 à 100 (défaut 20), `offset` en chiffres, au plus 2^53 − 1 | 422 `VALIDATION` |
| Inscription et connexion | 50 requêtes / 15 min / IP | 429 `RATE_LIMITED` |
| Appel au hub | 3 secondes, puis le score est `FAILED` | le joueur n'attend pas |
| WebSocket | aucun | — |

La limite d'inscription et de connexion est coupée quand `NODE_ENV=test`, pour les tests
et Schemathesis. Le contrat ne documente le 429 que sur ces deux routes : il n'y a pas
de plafond sur les autres, ce serait un statut absent de la spec.

## Variables d'environnement

| Variable | Qui la lit | Secret |
| --- | --- | --- |
| `FSQ_GAME_KEY` | serveur, en-tête vers le hub | oui |
| `JWT_ACCESS_SECRET` | serveur, signature du jeton d'accès (32 caractères minimum) | oui |
| `DATABASE_URL` | serveur, Prisma | oui (mot de passe) |
| `ADMIN_PASSWORD` | seed uniquement | oui |
| `POSTGRES_PASSWORD` | Docker Compose | oui, en local |
| `FSQ_HUB_URL` | serveur | non |
| `FSQ_SCORE_MAX` | serveur, plafond avant envoi (30 000) | non |
| `CLIENT_ORIGIN` | serveur, liste CORS | non |
| `API_PORT` | serveur | non |
| `NODE_ENV` | serveur | non |
| `JWT_ACCESS_TTL` | serveur (défaut `15m`) | non |
| `JWT_REFRESH_TTL` | serveur (défaut `7d`) | non |
| `COOKIE_SECURE` | serveur | non |
| `ADMIN_EMAIL`, `ADMIN_PSEUDO` | seed | non |
| `VITE_API_URL` | bundle client | non, URL publique |
| `VITE_FLAG_DURATION_ASSISTED` | bundle client | non, drapeau d'interface |
| `DATABASE_URL_TEST`, `DATABASE_URL_E2E` | tests | base locale |

Le modèle Prisma (`User`, `HubLink`, `RefreshToken`, `Theme`, `Question`, `Answer`,
`GameSession`, `SessionQuestion`, `AnswerLog`) ne sort pas tel quel. Le refresh est stocké
par son empreinte SHA-256. Le `fsq_token` lié reste en base, associé au compte, et n'est
renvoyé au client sur aucune route.
