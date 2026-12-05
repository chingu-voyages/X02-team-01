#!/usr/bin/env bash

set -euo pipefail

PERF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NETWORK="jhep249-net"
BACKEND="jhep249-backend"

SCENARIO="${1:-smoke}"

EXTRA_ARGS=()

if [[ -n "${SOAK_DURATION:-}" ]]; then
  if [[ ! "$SOAK_DURATION" =~ ^(2m|20m)$ ]]; then
    echo "Supported soak durations: 2m, 20m." >&2
    exit 1
  fi

  if [[ "$SCENARIO" != "learner-exam" &&
        "$SCENARIO" != "administrator" ]]; then
    echo "Soak mode is not supported for this scenario." >&2
    exit 1
  fi

  EXTRA_ARGS+=(-e "SOAK_DURATION=$SOAK_DURATION")
fi
SESSION_FILE=""

cleanup() {
  if [[ -n "$SESSION_FILE" ]]; then
    rm -f -- "$SESSION_FILE"
  fi
}

trap cleanup EXIT

case "$SCENARIO" in
  smoke)
    ;;

  learner-catalog|learner-exam|learner-contention|learner-spike)
    COUNT="${2:-1}"
    FIXTURE="${3:-}"

    if [[ "$SCENARIO" == "learner-spike" ]]; then
      if [[ ! "$COUNT" =~ ^(200|500)$ ]]; then
        echo "Supported spike user counts: 200, 500." >&2
        exit 1
      fi
    elif [[ "$SCENARIO" == "learner-exam" ]]; then
      if [[ ! "$COUNT" =~ ^(1|5|10|50|100|200|500|1000)$ ]]; then
        echo "Supported exam user counts: 1, 5, 10, 50, 100, 200, 500, 1000." >&2
        exit 1
      fi
    elif [[ ! "$COUNT" =~ ^(1|5|10)$ ]]; then
      echo "Supported user counts: 1, 5, 10." >&2
      exit 1
    fi

    if [[ ! "$FIXTURE" =~ ^learners-[0-9]+-[0-9]{8}T[0-9]{6}Z\.json$ ]]; then
      echo "A valid learner fixture filename is required." >&2
      exit 1
    fi

    if [[ ! -f "$PERF_DIR/credentials/$FIXTURE" ]]; then
      echo "Learner fixture does not exist." >&2
      exit 1
    fi

    EXTRA_ARGS+=(
      --user "$(id -u):$(id -g)"
      -e "TEST_VUS=$COUNT"
      -e "FIXTURE_FILE=$FIXTURE"
    )
    ;;

  administrator)
    COUNT="${2:-1}"
    FIXTURE="${3:-}"

    if [[ ! "$COUNT" =~ ^(1|5)$ ]]; then
      echo "Supported administrator counts: 1, 5." >&2
      exit 1
    fi

    if [[ ! "$FIXTURE" =~ ^admins-[0-9]+-[0-9]{8}T[0-9]{6}Z\.json$ ]]; then
      echo "A valid administrator fixture is required." >&2
      exit 1
    fi

    if [[ ! -f "$PERF_DIR/credentials/$FIXTURE" ]]; then
      echo "Administrator fixture does not exist." >&2
      exit 1
    fi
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

if [[ "$SCENARIO" == "administrator" ]]; then
  if ! docker port "$BACKEND" 8000/tcp |
      grep -qx '127.0.0.1:8049'; then
    echo "Unexpected performance backend port." >&2
    exit 1
  fi

  umask 077

  SESSION_FILE="$(mktemp \
    "$PERF_DIR/credentials/admin-session-XXXXXXXX.local.json")"

  python "$PERF_DIR/scripts/admin-session.py" \
    "$PERF_DIR/credentials/$FIXTURE" \
    "$SESSION_FILE" \
    "$COUNT"

  EXTRA_ARGS+=(
    --user "$(id -u):$(id -g)"
    -e "TEST_VUS=$COUNT"
    -e "SESSION_FILE=$(basename "$SESSION_FILE")"
  )
fi

mkdir -p "$PERF_DIR/results"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RESULT="$PERF_DIR/results/${SCENARIO}-${COUNT:-1}vu-${TIMESTAMP}.log"

echo "Scenario: $SCENARIO"
echo "Network: $NETWORK"
echo "Results: $RESULT"

docker run --rm \
  --network "$NETWORK" \
  "${EXTRA_ARGS[@]}" \
  -e BASE_URL=http://jhep249-backend:8000 \
  -v "$PERF_DIR:/performance:ro,Z" \
  "$K6_IMAGE" \
  run "/performance/scenarios/${SCENARIO}.js" \
  2>&1 | tee "$RESULT"
