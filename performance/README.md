# JHEP Performance Testing

Reusable k6 workloads for local HTTP latency, throughput, concurrency correctness, scalability and recovery. See [JHEP-249 audit](../docs/JHEP-249-performance-reliability-audit.md) for results and limitations and [JHEP-248 audit](../docs/JHEP-248-performance-concurrency-audit.md) for earlier optimization work.

## Requirements and safety

- Docker, pinned k6 image in `config/k6-image.txt`, a Python environment with backend dependencies and `httpx`/`pyotp` available.
- Dedicated `jhep249-net` Docker network, `jhep249-backend` API container (port 8000 internally, `127.0.0.1:8049` on host), and `jhep249-postgres` PostgreSQL container (`127.0.0.1:5549` on host).
- Dedicated `jhep249_perf` database with synthetic data, user `jhep249`, and migrations applied. Local `.env.jhep249.local` must point exclusively to that infrastructure. Provision these isolated resources before running scripts; the runner does not create them.
- Keep real AI provider calls and external email delivery disabled. Never use production or shared development infrastructure with these scripts. The target URL is deliberately restricted to `http://jhep249-backend:8000`.
- Do not commit generated credentials (including passwords and TOTP secrets), session tokens, raw results or local environment files. Verify root-level environment files are ignored as well as the performance directory's ignored files.
- Run from the repository root. Start with smoke testing, then increase load only if results and resources permit. Do not run unrelated mutating tasks on the test database during a benchmark.

## Available scenarios

| Scenario | Runner-supported VUs | Purpose |
|---|---|---|
| `smoke` | 1 | HTTP health and connectivity |
| `learner-catalog` | 1, 5, 10 | Authenticated browsing |
| `learner-exam` | 1, 5, 10, 50, 100, 200, 500, 1000 | Complete ten-question learner exam workflow |
| `learner-contention` | 1, 5, 10 | Autosave and final submission races |
| `administrator` | 1, 5 | MFA-authenticated dashboard/reporting reads |
| `learner-spike` | 200, 500 | Authenticated catalog spike and recovery |

The shell runner's allowed counts are authoritative; historical diagnostic runs may have used other counts. `SOAK_DURATION=2m` or `20m` is supported for `learner-exam` and `administrator` only. The mixed runner launches 50 learners and five administrators together.

## Smoke and synthetic fixtures

```bash
./performance/scripts/run.sh smoke

# Seed only the isolated database; reuse existing suitable fixtures if present.
bash performance/scripts/seed.sh 1000
bash performance/scripts/seed-admins.sh 5

LEARNER_FIXTURE=$(basename "$(ls -t performance/credentials/learners-1000-*.json | head -n 1)")
ADMIN_FIXTURE=$(basename "$(ls -t performance/credentials/admins-5-*.json | head -n 1)")
```

The fixtures must have at least as many distinct accounts as the requested VUs and the expected published exams. Select filenames for the intended fixture set explicitly if multiple runs exist. The administrator runner creates fresh MFA-authenticated sessions and removes its temporary session file on exit.

## Run workloads

```bash
./performance/scripts/run.sh learner-catalog 10 "$LEARNER_FIXTURE"
./performance/scripts/run.sh learner-exam 10 "$LEARNER_FIXTURE"
./performance/scripts/run.sh learner-contention 10 "$LEARNER_FIXTURE"
./performance/scripts/run.sh administrator 5 "$ADMIN_FIXTURE"
```

Run progressive exam tests one at a time, evaluating thresholds, logs and database integrity between steps:

```bash
./performance/scripts/run.sh learner-exam 50 "$LEARNER_FIXTURE"
./performance/scripts/run.sh learner-exam 100 "$LEARNER_FIXTURE"
./performance/scripts/run.sh learner-exam 200 "$LEARNER_FIXTURE"
# Stress experiments; latency threshold failures were observed at these sizes.
./performance/scripts/run.sh learner-exam 500 "$LEARNER_FIXTURE"
./performance/scripts/run.sh learner-exam 1000 "$LEARNER_FIXTURE"
# Post-stress recovery
./performance/scripts/run.sh learner-exam 10 "$LEARNER_FIXTURE"
```

For spike and endurance tests:

```bash
./performance/scripts/run.sh learner-spike 200 "$LEARNER_FIXTURE"
./performance/scripts/run.sh learner-spike 500 "$LEARNER_FIXTURE"
bash performance/scripts/run-mixed.sh 2m "$LEARNER_FIXTURE" "$ADMIN_FIXTURE"
# Only after the pilot succeeds and fresh session lifetimes are sufficient:
bash performance/scripts/run-mixed.sh 20m "$LEARNER_FIXTURE" "$ADMIN_FIXTURE"
```

Default administrator token lifetime was 30 minutes in the tested environment; verify effective settings. The mixed runner uses separate processes and logs; setup times may differ. Workloads use preauthenticated sessions for larger stress/spike tests, so these do not establish concurrent login capacity.

## Mocked AI reliability

Use a learner fixture with at least ten accounts. From repository root, with the isolated API running and a clean AI test state appropriate for the benchmark:

```bash
(
  set -euo pipefail
  ROOT="$PWD"
  FIXTURE=$(basename "$(ls -t performance/credentials/learners-10-*.json | head -n 1)")
  set -a
  source .env.jhep249.local
  set +a
  export POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=5549
  export OPENAI_API_KEY=
  cd backend
  python -m scripts.run_performance_ai --confirm-local \
    --fixture "$ROOT/performance/credentials/$FIXTURE"
  python -m scripts.run_performance_ai_recovery
)
```

These scripts create synthetic database records and exercise mocked AI dispatch and interruption recovery; do not run them against real data or with live AI workers interfering. The rolling-minute dispatch window can affect repeat execution. Do not assume repeated runs start with identical state.

## Monitor and verify

In separate terminals during testing:

```bash
docker stats jhep249-backend jhep249-postgres
vmstat -t 5
```

Inspect database activity during and after testing:

```bash
docker exec jhep249-postgres psql -X -U jhep249 -d jhep249_perf -c "
SELECT state, wait_event_type, COUNT(*)
FROM pg_stat_activity
WHERE datname = 'jhep249_perf' AND pid <> pg_backend_pid()
GROUP BY state, wait_event_type;"
```

Record pre/post counts for `exam_attempts`, `exam_responses`, `exam_question_grades`, and `exam_results`. Verify submitted attempts have results, expected per-workload deltas reconcile, no unfinished attempts remain after graceful completion, and there are no duplicate attempt/result or attempt/question-version response and grade keys. Review API logs for unexpected errors and capture CPU, memory, connection and AI backlog metrics. Never share raw logs containing secrets.

## Thresholds and interpretation

The scenario files define their own latency, error, correctness and completion thresholds. Do not relax thresholds to make a failed test pass. The runner writes timestamped logs to `performance/results/` and propagates nonzero exit status; the mixed runner reports both workload statuses. Inspect custom completion counters and database integrity as well as HTTP status. Expected conflict responses in the contention scenario are intentional.

The initial health-only smoke target was p95 <500 ms, p99 <1,500 ms, error rate <1%, and all checks passing. Its measured p95 was 1.29 ms (15 requests). This does not establish full application capacity.

Local results: 200 simultaneous exam VUs met thresholds in the final three-worker configuration; 500 and 1,000 completed but exceeded latency thresholds. A 500-user browsing spike and 55-VU, 20-minute mixed workload passed. See the audit before interpreting these results as deployment recommendations. Multi-worker production enablement requires shared authentication throttling and production-equivalent resource validation.
