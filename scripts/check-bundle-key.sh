#!/usr/bin/env bash
# La clé X-Game-Key ne doit jamais sortir dans le JavaScript livré.
# Le motif est celui de la séance : fsq_ suivi d'au moins 30 caractères.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)

if [[ ! -d "$root/client/dist" ]]; then
  echo "Build du client manquant (client/dist)."
  exit 1
fi

# 0 : une clé est là. 1 : rien. 2 : grep n'a pas pu chercher.
set +e
grep -rIE "fsq_[A-Za-z0-9_-]{30,}" "$root/client/dist" "$root/client/src"
status=$?
set -e

if [[ $status -eq 0 ]]; then
  echo "Clé de jeu trouvée dans le client. Elle ne quitte pas le serveur : on la régénère, on ne se contente pas de l'effacer."
  exit 1
fi
if [[ $status -ne 1 ]]; then
  echo "Recherche de clé impossible (grep a renvoyé $status)."
  exit "$status"
fi

echo "Bundle client : aucune clé fsq_."
