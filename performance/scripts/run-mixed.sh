
#!/usr/bin/env bash

set -euo pipefail

PERF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

DURATION="${1:-2m}"
LEARNER_FIXTURE="${2:-}"
ADMIN_FIXTURE="${3:-}"

if [[ ! "$DURATION" =~ ^(2m|20m)$ ]]; then
  echo "Supported durations: 2m, 20m." >&2
  exit 1
fi

if [[ ! "$LEARNER_FIXTURE" =~ ^learners-[0-9]+-[0-9]{8}T[0-9]{6}Z\.json$ ]]; then
  echo "Invalid learner fixture." >&2
  exit 1
fi

if [[ ! "$ADMIN_FIXTURE" =~ ^admins-[0-9]+-[0-9]{8}T[0-9]{6}Z\.json$ ]]; then
  echo "Invalid administrator fixture." >&2
  exit 1
fi

for FIXTURE in "$LEARNER_FIXTURE" "$ADMIN_FIXTURE"; do
  if [[ ! -f "$PERF_DIR/credentials/$FIXTURE" ]]; then
    echo "Missing fixture: $FIXTURE" >&2
    exit 1
  fi
done

mkdir -p "$PERF_DIR/results"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
PREFIX="$PERF_DIR/results/mixed-${DURATION}-${TIMESTAMP}"

echo "Mixed workload: 50 learners + 5 administrators"
echo "Duration: $DURATION"
echo "Results prefix: $PREFIX"

SOAK_DURATION="$DURATION" \
  "$PERF_DIR/scripts/run.sh" \
  learner-exam 50 "$LEARNER_FIXTURE" \
  > "${PREFIX}-learners.log" 2>&1 &

LEARNER_PID=$!

SOAK_DURATION="$DURATION" \
  "$PERF_DIR/scripts/run.sh" \
  administrator 5 "$ADMIN_FIXTURE" \
  > "${PREFIX}-administrators.log" 2>&1 &

ADMIN_PID=$!

echo "Learner process: $LEARNER_PID"
echo "Administrator process: $ADMIN_PID"

LEARNER_EXIT=0
ADMIN_EXIT=0

wait "$LEARNER_PID" || LEARNER_EXIT=$?
wait "$ADMIN_PID" || ADMIN_EXIT=$?

echo
echo "MIXED WORKLOAD RESULTS"
echo "Learner exit code: $LEARNER_EXIT"
echo "Administrator exit code: $ADMIN_EXIT"

echo
echo "===== LEARNER SUMMARY ====="
tail -n 100 "${PREFIX}-learners.log"

echo
echo "===== ADMINISTRATOR SUMMARY ====="
tail -n 100 "${PREFIX}-administrators.log"

if (( LEARNER_EXIT != 0 || ADMIN_EXIT != 0 )); then
  echo "Mixed workload thresholds failed." >&2
  exit 1
fi

echo "Mixed workload thresholds passed."
