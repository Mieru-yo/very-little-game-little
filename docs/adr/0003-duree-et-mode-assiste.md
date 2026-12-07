# 0003 · Durée mesurée par le serveur et mode assisté, sans casser le front actuel

- Statut : accepté (07/12/2026)
- Décideurs : sous-groupe back (Clément, Mohamed), relu par le sous-groupe front (Arthur, Victor)
- Contrat : PR #32 · Implémentation back : PR #33

Ce fichier ne se réécrit pas. Une décision qui remplace celle-ci reçoit un nouveau numéro,
et le statut ci-dessus devient « remplacé par 000N ».

## Contexte

Changement de spec du 7 décembre, fiche 3 « Le temps compte ». Le produit veut afficher la durée
de chaque partie, départager les égalités du classement par la durée, et proposer un mode assisté
(sans chrono, avec des aides) dont les scores restent visibles dans l'historique mais hors classement.

Contraintes :

- La durée ne peut pas venir du navigateur telle quelle.
- Le front actuel ne doit pas casser pendant que le back migre.
- Le contrat d'intégration v1 du hub ne change pas. `durationMs` y est facultatif, il deviendra
  obligatoire en v2 (2 février).

## Décision

1. **Durée** : `durationMs` = `endedAt` − `startedAt`, mesurée par le serveur, pauses comprises.
   Une seule fonction (`sessionDurationMs`) la calcule pour le bilan, le classement, l'historique
   et l'envoi au hub. Aucune requête n'accepte de durée.
2. **Classement** : score décroissant, puis durée croissante, puis fin de partie la plus ancienne.
3. **Mode `ASSISTED`**, ajouté à `GameMode` à côté de `TRAINING` :
   - pas de chrono : pas de timeout, et le bonus de vitesse vaut × 1 ;
   - aucune perte de PV ;
   - une mauvaise réponse déjà éliminée à l'ouverture de chaque question ;
   - pas de `SLOW_TIME` ;
   - les pauses restent possibles, comme en mode normal, et comptent dans la durée ;
   - hors classement et rien n'est envoyé au hub ;
   - exclu des statistiques du back-office (temps moyen, taux de réussite).
4. **`deadlineAt` reste une chaîne non nulle** en mode assisté. Le serveur l'ignore, et le front
   masque le chrono d'après `session.mode`.
5. **Historique** : `GET /sessions`, paginé, avec `ranked` pour signaler les parties hors classement.
6. **Étendre, migrer, contracter** :
   - Étendre : le back sert l'ancien et le nouveau comportement. `mode` absent vaut `NORMAL`, et
     `TRAINING` reste accepté. Chaque création de partie est journalisée :
     `[compat] POST /sessions ancien|nouveau|commun …`. `commun` correspond à `NORMAL` explicite, que
     les deux fronts envoient : c'est la référence pour juger si les lignes `ancien` sont du bruit.
   - Migrer : le front bascule derrière un flag, contre le mock puis contre le vrai back.
   - Contracter : retirer `TRAINING` passera par une PR `feat(contract)!`, une fois que les journaux
     ne montrent plus d'appel `ancien`. La date reste à fixer.

## Conséquences

- \+ Tous les changements du contrat sont additifs. Le front actuel continue de jouer sans
  modification, et `integration-v1.yaml` ne bouge pas.
- \+ La durée envoyée au hub est déjà celle qu'exigera la v2.
- \+ Le joueur ne peut pas raccourcir sa durée : elle ne transite jamais par le navigateur.
- − **Les pauses comptent dans la durée.** À score égal, un joueur qui a mis en pause passe derrière.
  On perd la notion de « temps de jeu pur ».
- − **Deux modes hors classement se ressemblent** (`TRAINING` et `ASSISTED`) jusqu'à la contraction.
- − **`deadlineAt` ne veut rien dire en mode assisté.** Le front doit le savoir, le schéma ne le
  montre pas. Un champ explicite aurait été plus lisible, mais il aurait alourdi le contrat.
- − **`ASSISTED` est une nouvelle valeur d'enum dans une réponse**, cassant en pratique pour un client
  qui fait un `switch` sans cas par défaut. Risque accepté : l'ancien front ne peut pas créer de
  partie assistée, et il ne compare `mode` qu'à `TRAINING`.
- − **Une partie assistée ne peut pas être perdue**, puisqu'il n'y a ni perte de PV ni timeout.
- − **La pause n'a rien à geler en mode assisté.** Elle reste permise pour ne pas ajouter un cas 409
  au contrat, mais elle allonge la durée affichée dans l'historique.
- − **Les égalités déjà présentes au classement sont réordonnées** par la durée, avec effet rétroactif.

## Alternatives écartées

- **Durée envoyée par le client** : falsifiable, exclu par la fiche.
- **Durée hors pauses** : il faudrait stocker le temps de pause cumulé (nouvelle colonne), et cette
  valeur s'écarterait de celle déjà envoyée au hub. Reportée.
- **Renommer `TRAINING` en `ASSISTED`** : cassant pour le front actuel (`MenuScreen.tsx`, `Hud.tsx`,
  `EndScreen.tsx`).
- **`deadlineAt` nullable en mode assisté** : cassant pour le front actuel (`World.tsx`, `Hud.tsx`,
  `useGame.ts`).
- **`durationMs` dans `SessionState`** : inutile pendant la partie. Le bilan et le classement suffisent.
