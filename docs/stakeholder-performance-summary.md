# Performance and reliability — stakeholder summary

**Evidence:** JHEP-249 local campaign, December 5, 2026, code revision `00c190f` before audit documentation. Source: [full performance and reliability audit](JHEP-249-performance-reliability-audit.md). The following summarizes recorded local measurements, not a new production benchmark or independent raw-log audit.

## What was demonstrated

| Synthetic simultaneous exam users | Exams completed | Unexpected HTTP failures | p95 HTTP response | Result |
|---:|---:|---:|---:|---|
| 10 | 10 | 0 | 39.91 ms | Passed thresholds |
| 50 | 50 | 0 | 88.19 ms | Passed thresholds |
| 100 | 100 | 0 | 428.23 ms | Passed after admission fix |
| 200 | 200 | 0 | 330.90 ms | Passed in three-worker configuration |
| 500 | 500 | 0 | 1.50 s | Latency thresholds exceeded |
| 1,000 | 1,000 | 0 | 3.40 s | Latency thresholds exceeded |

p95 means 95% of recorded HTTP response times were at or below the stated time. It is not full browser page-load time. Test configurations differed; these values are not an isolated comparison of worker counts. The 500/1,000-user runs completed their workflows but did not meet latency requirements. Larger stress tests preauthenticated learners; simultaneous login capacity was not established.

### What the improvements mean

Early 100-user tests exposed database connection starvation. The team added bounded asynchronous request admission, allowing requests to wait without exhausting execution resources; excess demand gets a controlled retry response. In successive 200-user configurations, observed p95 fell from 1,270 ms to 330.90 ms (~74% reduction) and throughput increased from 116.74 to 194.32 requests/second (~66%). Configuration and dataset changes mean the gains cannot be attributed solely to worker count.

### Reliability and recovery

- 500-user authenticated catalog spike passed, with zero unexpected HTTP failures; peak-phase p95 198.39 ms.
- After 1,000-user stress, a 10-learner recovery run passed with p95 21.60 ms without restarting the API.
- 20-minute mixed workload: 50 learner and five administrator virtual users; 53,483 combined HTTP requests, 1,945 completed exams, 409 admin rounds, zero unexpected HTTP failures. Both scenarios passed; startup times varied.
- Final local database checks reconciled 4,453 submitted attempts/results and 44,422 submitted responses/grades, with no duplicate keys, unfinished attempts or submitted attempts missing results in the five integrity checks.
- Mocked AI worker: 11 jobs, 10 ready and one unavailable; interruption recovery preserved the spending reservation and manual fallback, with no duplicate provider calls. This does not establish real-provider capacity or cost.
- Historical backend regression in JHEP-249: 1,976 passed, two warnings. This is not the final JHEP-250 test count.

## Production interpretation

The 200-user exam result required three workers on a local machine with approximately 15 GiB RAM and 12 logical CPUs. The shipped standalone stack should initially use one API worker because authentication throttling is process-local. Validate concurrent login, representative exam activity, administration, database growth, backup/restore and longer endurance against the intended host before declaring a production capacity. Do not run performance tools against real learner data.

The client should start with a modest pilot on the chosen VPS, monitor resource use and increase capacity based on measurements. Report latency, unexpected errors, completed workflows and data integrity together. This campaign does not establish a production SLA or sustained 1,000-user capacity.

See [hosting requirements](hosting-and-operating-costs.md), [full audit](JHEP-249-performance-reliability-audit.md) and [reproduction commands](../performance/README.md).
