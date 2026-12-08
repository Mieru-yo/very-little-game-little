#!/usr/bin/env bash
# Le back tourne pour de vrai. Le hub est simulé par Prism depuis son contrat.
# Schemathesis frappe le back depuis contracts/openapi.yaml.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

: "${DATABASE_URL:?DATABASE_URL est requis}"
: "${JWT_ACCESS_SECRET:?JWT_ACCESS_SECRET est requis}"

export API_PORT="${API_PORT:-43124}"
export CLIENT_ORIGIN="${CLIENT_ORIGIN:-http://localhost:43123}"
export FSQ_HUB_URL="${FSQ_HUB_URL:-http://127.0.0.1:4010}"
export FSQ_GAME_KEY="${FSQ_GAME_KEY:-ci-game-key}"
export FSQ_SCORE_MAX="${FSQ_SCORE_MAX:-30000}"
export ADMIN_EMAIL="${ADMIN_EMAIL:-admin@ci.local}"
export ADMIN_PASSWORD="${ADMIN_PASSWORD:-admin-password-ci}"
export ADMIN_PSEUDO="${ADMIN_PSEUDO:-admin}"
export NODE_ENV="${NODE_ENV:-test}"

api_log=/tmp/api-contract.log
prism_log=/tmp/prism-contract.log
api_pid=""
prism_pid=""

cleanup() {
  [[ -n "$api_pid" ]] && kill "$api_pid" 2>/dev/null || true
  [[ -n "$prism_pid" ]] && kill "$prism_pid" 2>/dev/null || true
}
dump_logs() {
  echo "----- API -----"
  cat "$api_log" 2>/dev/null || true
  echo "----- Prism -----"
  cat "$prism_log" 2>/dev/null || true
}
trap cleanup EXIT

(cd server && npx prisma migrate deploy && npx tsx prisma/seed.ts)

# Versions épinglées : le job deviendra exigé, une mise à jour ne doit pas le faire rougir seule.
# 5.15 exige Node 24. La CI est sur Node 22.
PRISM_VERSION=5.14.2
SCHEMATHESIS_VERSION=4.35.2

# Le premier appel télécharge Prism : il doit finir avant le lancement en arrière-plan.
npx --yes "@stoplight/prism-cli@${PRISM_VERSION}" --version >/dev/null
npx --yes "@stoplight/prism-cli@${PRISM_VERSION}" mock contracts/integration-v1.yaml --port 4010 --host 127.0.0.1 >"$prism_log" 2>&1 &
prism_pid=$!

(cd server && npx tsx src/index.ts >"$api_log" 2>&1) &
api_pid=$!

wait_for() {
  local url=$1
  local label=$2
  for _ in $(seq 1 40); do
    local code
    code=$(curl -s -o /dev/null -w '%{http_code}' "$url" || true)
    if [[ "$code" != "000" ]]; then
      return 0
    fi
    sleep 1
  done
  echo "$label ne répond pas."
  dump_logs
  exit 1
}

wait_for "http://127.0.0.1:${API_PORT}/fsq-manifest.json" "Le back"
wait_for "http://127.0.0.1:4010/api/v1/me" "Prism"

stamp=$(date +%s)
body=$(curl -sS -X POST "http://127.0.0.1:${API_PORT}/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"pseudo\":\"st_${stamp}\",\"email\":\"st_${stamp}@ci.local\",\"password\":\"motdepasse-solide\"}")
token=$(node -e 'const b=JSON.parse(process.argv[1]); if(!b.accessToken){console.error(process.argv[1]); process.exit(1)} process.stdout.write(b.accessToken)' "$body")

if ! uvx --from "schemathesis==${SCHEMATHESIS_VERSION}" schemathesis run contracts/openapi.yaml \
  --url "http://127.0.0.1:${API_PORT}" \
  --checks all \
  --workers 1 \
  --max-examples "${SCHEMATHESIS_MAX_EXAMPLES:-10}" \
  -H "Authorization: Bearer ${token}"; then
  dump_logs
  exit 1
fi
