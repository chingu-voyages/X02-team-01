# JHEP-249 — Application Load, Stress and Reliability Audit

**Test date:** December 5, 2026  
**Branch:** `test/JHEP-249-load-stress-reliability`  
**Verified code revision before documentation:** `00c190f`  
**Status:** Local test campaign completed; production deployment validation remains outstanding.

## Executive summary

The application completed local HTTP load, stress, spike, recovery, concurrency and short endurance testing. The final three-worker local configuration completed 200 simultaneous synthetic learner exam workflows within configured latency thresholds. At 500 and 1,000 learners, every workflow completed without unexpected HTTP failures, but latency thresholds were exceeded. A 500-user authenticated catalog spike and a 20-minute mixed workload of 50 learners and five administrators passed their thresholds. Final database checks found no duplicates, unfinished attempts or submitted attempts missing results. These measurements are not a production capacity guarantee.

## Environment and methodology

- Local Docker infrastructure; 12 logical CPUs reported by the host, approximately 15 GiB RAM, with other processes and swap usage present.
- Isolated Docker network `jhep249-net`, API container `jhep249-backend`, PostgreSQL container `jhep249-postgres`, database `jhep249_perf`.
- API on internal port 8000 and host loopback port 8049; PostgreSQL on host loopback port 5549.
- PostgreSQL 17; Alembic revision `a248001a0e01` reported during environment setup.
- Pinned k6 image (`performance/config/k6-image.txt`); local version check reported k6 v2.4.0.
- Synthetic learners, published exam fixtures, synthetic administrators with real TOTP MFA; no production data.
- Initial API configuration: one worker; SQLAlchemy pool size 5, overflow 10, pool timeout 30 seconds. Later local runs used multiple workers, with three workers in the final configuration.
- Local database max_connections = 100, including three superuser-reserved slots. At defaults, three API workers can request up to 45 connections, excluding other clients.
- Learner workflows exercise authentication, exam creation, autosave, answer submission, resume, final submission and result correctness. Larger exam workloads preauthenticate sequentially; they do not measure simultaneous login capacity. Administrator workload exercises seven authenticated read endpoints.
- Latencies are HTTP timings, not browser page-load times. Throughput is the k6 run-level rate (including setup where applicable). Virtual users include think time and do not equal simultaneous SQL queries. Dataset and configurations changed between runs; comparisons are observational rather than a controlled isolation of worker count.

## Initial baseline and discovered defect

The health smoke test completed 15 requests, 30/30 checks and zero HTTP failures, with 1.29 ms p95. It establishes connectivity only.

The initial 100-learner exam run failed at the catalog endpoint: 100/200 HTTP requests failed, with no exams completed. A separate 100-user catalog run recorded 200/345 failed HTTP requests (57.97%). Backend logs showed SQLAlchemy QueuePool exhaustion (5 pooled + 10 overflow, 30-second timeout). This exposed connection starvation under concurrent synchronous workloads.

### Remediation

`backend/app/core/request_admission.py` introduces asynchronous API admission control, integrated via a router dependency in `backend/app/main.py`. Its per-runtime semaphore is bounded by the smaller of pool size plus overflow and 20. Requests wait asynchronously before acquiring database-backed resources. After five seconds of admission wait, the API returns a controlled HTTP 503 `SERVER_BUSY` with `Retry-After: 1`; slots are released in a finally block. This mitigates the observed thread/connection starvation without requiring an unlimited pool. Two regression tests were added. Multi-worker execution was also evaluated locally using existing Uvicorn support; it was not enabled in the committed Docker startup command by this ticket.

## Progressive exam workloads

| Learner VUs | Completed exams | HTTP requests | Unexpected HTTP failures | Overall p95 | Outcome |
|---:|---:|---:|---:|---:|---|
| 10 | 10 | 270 | 0 | 39.91 ms | Pass (initial run) |
| 50 | 50 | 1,350 | 0 | 88.19 ms | Pass (initial run) |
| 100 | 100 | 2,700 | 0 | 428.23 ms | Pass after admission fix |
| 200 | 200 | 5,400 | 0 | 330.90 ms | Pass in three-worker configuration |
| 500 | 500 | 13,500 | 0 | 1.50 s | Latency thresholds failed |
| 1,000 | 1,000 | 27,000 | 0 | 3.40 s | Latency thresholds failed |

The 500- and 1,000-VU workloads saved and submitted 5,000 and 10,000 answers respectively; all iterations completed. Those runs establish short-duration functional completion, not acceptable sustained capacity at those user counts.

### Successive 200-VU configurations

| Configuration | Overall p95 | HTTP requests/s | Outcome |
|---|---:|---:|---|
| Initial post-fix run | 1,270 ms | 116.74 | Latency thresholds failed |
| Intermediate run | 713.54 ms | 157.76 | Autosave/resume thresholds failed |
| Three-worker run | 330.90 ms | 194.32 | Pass |

The observed p95 reduction was approximately 74%, and throughput increased approximately 66% across configurations. These gains cannot be attributed solely to worker count. The 1,000-VU run reached approximately 209.77 requests/s over the measured run. Do not interpret it as a universal maximum throughput.

### Concurrent write contention

Tests at 1, 5 and 10 learners verified concurrent autosave conflicts and final-submission races: one accepted write and one rejected stale write per tested race, correct final scores, preserved answers and no mutation after duplicate finalization. At 10 VUs, 10 autosave conflicts, 10 submission conflicts and 10 preserved answers were observed; 200 requests completed with zero unexpected HTTP failures. Expected conflict responses are classified separately from unexpected failures.

## Spike and recovery

Authenticated catalog browsing increased from 50 VUs to 200 or 500 VUs over two seconds, held the peak for 30 seconds and returned to 50 VUs. Authentication occurred before the spike.

| Metric | 200-VU spike | 500-VU spike |
|---|---:|---:|
| HTTP requests | 6,493 | 13,164 |
| Unexpected HTTP failures | 0 | 0 |
| Baseline p95 | 18.08 ms | 9.63 ms |
| Peak-phase p95 | 25.60 ms | 198.39 ms |
| Recovery p95 | 10.00 ms | 9.23 ms |
| Maximum HTTP latency | 156.51 ms | 422.28 ms |
| Interrupted iterations | 0 | 0 |
| Outcome | Pass | Pass |

The heavy peak recorded 9,677 catalog requests over the 30-second phase (about 323/s). Following 1,000-VU exam stress, a separate ten-learner recovery run completed 270 requests with zero failures and 21.60 ms overall p95, without a backend restart. Database connections returned to 15 idle connections after testing.

## Mixed workload and endurance

The two-minute pilot passed with 204 learner iterations and 43 administrator rounds (301 administrative requests). The 20-minute mixed test used 50 learner VUs and five administrator VUs, independent setup and graceful shutdown periods. Both workloads passed; the mixed runner returned exit code 0.

| Metric | Learners | Administrators |
|---|---:|---:|
| Completed exams / rounds | 1,945 | 409 |
| HTTP requests | 50,620 | 2,863 |
| Unexpected HTTP failures | 0 | 0 |
| Overall p95 | 17.77 ms | 295.45 ms |
| Interrupted iterations | 0 | 0 |
| Total elapsed (including setup/shutdown) | 20m38.3s | 20m14.7s |

Combined HTTP requests: 53,483. Learners saved and submitted 19,450 answers. Separate startup times mean exact overlap is not guaranteed for every second.

| Learner endpoint | Soak p95 |
|---|---:|
| Login (setup) | 57.00 ms |
| Autosave | 18.44 ms |
| Answer submission | 17.11 ms |
| Exam creation | 22.89 ms |
| Exam results | 11.80 ms |
| Resume | 9.06 ms |
| Final submission | 15.85 ms |

| Administrator endpoint | Pilot p95 | Soak p95 |
|---|---:|---:|
| Dashboard | 19.33 ms | 10.47 ms |
| Exam performance | 46.23 ms | 319.81 ms |
| Grading queue | 20.19 ms | 14.97 ms |
| Manage exams | 18.66 ms | 11.10 ms |
| Question bank | 58.01 ms | 10.41 ms |
| Question performance | 16.96 ms | 20.96 ms |
| Users | 6.74 ms | 6.46 ms |

Exam performance reporting p95 increased about 6.9x while remaining within its configured threshold. Dataset growth is a plausible contributor, but profiling is needed to establish causation.

### Resource monitoring

151 samples per container were summarized across the endurance monitoring window, including possible pre/post workload samples. Docker CPU percentages are relative to a logical CPU, not whole-host utilization.

| Metric | API | PostgreSQL |
|---|---:|---:|
| Average sampled CPU | 19.40% | 13.48% |
| Maximum sampled CPU | 68.56% | 72.44% |
| Initial RAM | 397.10 MiB | 294.30 MiB |
| Final RAM | 397.30 MiB | 639.40 MiB |
| Maximum sampled RAM | 400.60 MiB | 647.80 MiB |
| Early mean RAM | 398.09 MiB | 287.59 MiB |
| Late mean RAM | 397.21 MiB | 639.17 MiB |
| RAM change | +0.20 MiB | +345.10 MiB |

API memory was stable during the sampled window. PostgreSQL memory increased; caching and data growth are plausible but not proven explanations. This test cannot exclude slow leaks or establish long-duration stability. These are sampled measurements rather than absolute peaks.

## AI worker reliability

The separate AI grading worker was exercised using mocked provider responses and no real provider requests.

- 11 queued jobs; 11 mock calls; 10 ready and one unavailable evaluation; zero duplicate dispatches or unexpected provider retries.
- Advisory lock and rolling-minute dispatch limit passed. Backlog drained in 61.65 seconds; maximum measured worker tick 0.301 seconds.
- Simulated interruption recovered one persisted claim, leaving zero processing claims. No duplicate provider call; budget reservation and manual grading fallback preserved.
- Final AI-specific query showed 10 ready, two unavailable evaluations, 12 dispatches and 14,100 reserved micro-USD. Reservations are synthetic, not actual charges.

Real-provider quotas, network latency, pricing, provider failures and sustained AI backlog capacity remain unverified.

## Final data integrity and regression

| Database record | Count |
|---|---:|
| Attempts | 4,453 |
| Submitted attempts | 4,453 |
| Results | 4,453 |
| Responses | 44,422 |
| Submitted responses | 44,422 |
| Question grades | 44,422 |
| Unfinished attempts | 0 |

Duplicate exam results, duplicate response keys, duplicate grade keys, unfinished attempts and submitted attempts missing results: all five checks returned zero violations. Current backend container log scan returned no matching QueuePool, TimeoutError or ASGI exception entries. Earlier failed configurations did produce pool errors and remain part of the audit.

Final isolated backend regression: 1,976 passed, two warnings, 107.50 seconds, no reported failures or skips. Ruff lint passed; 375 files already formatted. PostgreSQL integration was enabled in the instructed regression command. The warnings were not inspected here. Frontend and browser regression results from JHEP-248 are historical; no new full frontend suite is claimed for JHEP-249.

## Production recommendations and limitations

1. Keep the production API at one worker until shared atomic authentication throttling is implemented and tested. The current limiter stores counters, cooldowns and reservations in process-local memory; additional workers weaken its global enforcement. Audit other process-local state as well.
2. Configure worker count explicitly after testing actual deployment CPU/RAM. Existing Uvicorn supports worker configuration, but the repository's current Dockerfile does not explicitly set a worker count. Check effective Render settings before changes.
3. Budget database connections across workers, replicas, background jobs, migrations, administration and reserved slots. Do not copy local pool limits blindly into production.
4. Validate production-equivalent infrastructure on authorized isolated staging, including concurrent login, realistic network delay, mixed workflows and larger historical datasets. Use 200 simultaneous exam VUs as a local short-run target, not a guaranteed production limit; use 55 mixed VUs as the tested 20-minute workload.
5. Add operational metrics and alerts for HTTP 5xx/503, p95/p99 latency, CPU/RAM, database pool waiting, connections, transaction age and AI backlog. Profile exam-performance reporting and monitor PostgreSQL memory growth.
6. Validate real-provider AI behavior with explicit spending limits. Perform multi-hour endurance, deployment interruption and cross-process security verification before claiming broader production readiness.

## Acceptance criteria disposition

| Criterion | Result |
|---|---|
| Reusable k6 scripts and realistic learner/admin workflows | Implemented and exercised |
| Progressive 10/50/100/200/500/1,000 VUs | Tested; 500/1,000 latency failures documented |
| Load, stress, spike, soak and recovery | Tested locally; soak limited to 20 minutes |
| Simultaneous submission/autosave | Passed tested contention cases |
| API/resource/database/AI monitoring | Sampled locally; AI mocked |
| Data integrity | Five final checks passed |
| Isolated synthetic infrastructure | Used throughout reported campaign |
| Capacity and infrastructure documentation | Local results and deployment recommendations recorded; production sizing pending |

## Evidence and reproduction

See `performance/README.md` for commands. Raw local logs and credentials are intentionally excluded from source control. Preserve sanitized benchmark evidence separately for handoff; never publish credentials, tokens or unredacted sensitive logs. This audit transcribes the reported terminal summaries and source review; raw logs were not independently reprocessed.
