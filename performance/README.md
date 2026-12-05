# JHEP Performance Testing

## Purpose

Reusable k6 performance tests for measuring application latency, throughput, scalability, concurrency safety and reliability.

## Requirements

- Docker
- Dedicated `jhep249-net` Docker network
- Isolated `jhep249-backend` container
- Dedicated PostgreSQL test database
- Pinned k6 Docker image in `config/k6-image.txt`

## Safety

Performance tests must use isolated infrastructure and synthetic test data.

Never execute load or stress tests against production or shared development environments without explicit authorization.

Real AI provider calls and external email delivery must remain disabled during baseline load testing.

Generated results, credentials and local environment files must not be committed.

## Running Tests

Execute from the repository root:

```bash
./performance/scripts/run.sh smoke
```

The runner saves timestamped logs under `performance/results/` and returns a nonzero exit code when execution or performance thresholds fail.

## Available Scenarios

| Scenario | Purpose |
|---|---|
| smoke | Verify HTTP connectivity, health responses and k6 functionality |

## Initial Thresholds

- p95 HTTP latency below 500 ms.
- p99 HTTP latency below 1,500 ms.
- Unexpected HTTP failure rate below 1%.
- All smoke test response checks must pass.

These are provisional engineering targets, not production service-level guarantees.

## Initial Local Baseline

| Metric | Result |
|---|---:|
| Virtual users | 1 |
| Duration | 15 seconds |
| HTTP requests | 15 |
| Successful checks | 30/30 |
| HTTP failure rate | 0% |
| Average latency | 1.14 ms |
| p95 latency | 1.29 ms |
| Maximum latency | 1.36 ms |
| Interrupted iterations | 0 |

The initial smoke test exercises the health endpoint only. It does not establish database throughput or production user capacity.

## Related Documentation

See `docs/JHEP-248-performance-concurrency-audit.md` for previous database optimization and concurrency verification results.