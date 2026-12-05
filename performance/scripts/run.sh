
#!/usr/bin/env bash

set -euo pipefail

PERF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NETWORK="jhep249-net"
BACKEND="jhep249-backend"

SCENARIO="${1:-smoke}"

case "$SCENARIO" in
  smoke)
    ;;
  *)
    echo "Unsupported scenario: $SCENARIO" >&2
    exit 1
    ;;
esac

K6_IMAGE="$(cat "$PERF_DIR/config/k6-image.txt")"

if [[ ! "$K6_IMAGE" =~ ^(docker.io/)?grafana/k6@sha256:[a-f0-9]{64}$ ]]; then
  echo "Invalid pinned k6 image." >&2
  exit 1
fi

if ! docker network inspect "$NETWORK" >/dev/null 2>&1; then
  echo "Isolated performance network is missing." >&2
  exit 1
fi

if [[ "$(docker inspect -f '{{.State.Running}}' \
    "$BACKEND" 2>/dev/null)" != "true" ]]; then
  echo "Performance backend is not running." >&2
  exit 1
fi

mkdir -p "$PERF_DIR/results"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RESULT="$PERF_DIR/results/${SCENARIO}-${TIMESTAMP}.log"

echo "Scenario: $SCENARIO"
echo "Network: $NETWORK"
echo "Results: $RESULT"

docker run --rm \
  --network "$NETWORK" \
  -e BASE_URL=http://jhep249-backend:8000 \
  -v "$PERF_DIR:/performance:ro,Z" \
  "$K6_IMAGE" \
  run "/performance/scenarios/${SCENARIO}.js" \
  2>&1 | tee "$RESULT"
