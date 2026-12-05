
#!/usr/bin/env bash

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

COUNT="${1:-10}"

if [[ ! "$COUNT" =~ ^[1-9][0-9]{0,3}$ ]] || (( COUNT > 1000 )); then
  echo "Learner count must be between 1 and 1000." >&2
  exit 1
fi

if [[ ! -f "$ROOT/.env.jhep249.local" ]]; then
  echo "Missing isolated JHEP-249 environment." >&2
  exit 1
fi

if [[ "$(docker inspect -f '{{.State.Running}}' \
  jhep249-postgres 2>/dev/null)" != "true" ]]; then
  echo "Isolated PostgreSQL container is not running." >&2
  exit 1
fi

umask 077

set -a
source "$ROOT/.env.jhep249.local"
set +a

export POSTGRES_HOST=127.0.0.1
export POSTGRES_PORT=5549

mkdir -p "$ROOT/performance/credentials"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

OUTPUT="$ROOT/performance/credentials/learners-${COUNT}-${TIMESTAMP}.json"

cd "$ROOT/backend"

python -m scripts.seed_performance \
  --confirm-local \
  --learners "$COUNT" \
  --output "$OUTPUT"
