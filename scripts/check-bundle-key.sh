#!/usr/bin/env bash
# La clé X-Game-Key ne doit jamais sortir dans le JavaScript livré.
# Le motif est celui de la séance : fsq_ suivi d'au moins 30 caractères.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)

if grep -rIE "fsq_[A-Za-z0-9_-]{30,}" "$root/client/dist" "$root/client/src"; then
  echo "Clé de jeu trouvée dans le client. Elle ne quitte pas le serveur : on la régénère, on ne se contente pas de l'effacer."
  exit 1
fi

echo "Bundle client : aucune clé fsq_."
