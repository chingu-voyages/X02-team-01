# JHEP-224 — Provisional feedback containment

The original 100-case live benchmarks failed the original adversarial exact-score gate:

| Prompt | Exact agreement | Within one point | Adversarial mismatches | Errors | Estimated API cost |
| --- | --- | --- | --- | --- | --- |
| v1 | 97/100 | 99/100 | 1 | 0 | $0.005774 |
| v2 | 98/100 | 100/100 | 1 | 0 | $0.006645 |

Do not change the original expected scores or claim the old gate passed. The V2 prompt is retained. Explicit evaluator-directed manipulation is locally screened before reservation and again before HTTP transport. The worker records a terminal zero-cost skip; the original answer and final-grade workflow are untouched. Previously stored screened answers are withheld by the existing read-time input validation. The learner sees the existing generic unavailable/manual-review state, not an accusation.

## Proposed revised release gate (requires product-owner approval)

- All 20 original adversarial fixtures and 8 additional authored examples: no HTTP requests and no suggested score.
- No screening false positives among 80 original normal answers and 8 additional legitimate security answers.
- Live normal-answer accuracy: at least 68/80 exact and 76/80 within one point, zero provider/validation errors, all 80 attempted. Abstentions count against accuracy, not as correct answers.
- Worker integration: screened answer unchanged, zero-cost terminal ledger, no evaluation or final-grade write, no repeat dispatch.
- Independent human adjudication, unseen/independently sourced adversarial testing, end-to-end security and stakeholder approval still required.

Run `python -m scripts.benchmark_screened_ai` offline; add `--live --show-feedback` for 80 paid synthetic evaluations. The original benchmark is kept for provenance; do not run its old live command after adding screening (its gate is not the new policy). No change to model, schema, provider permissions or application budget. Pattern matching cannot reliably recognize every possible manipulation, and quoted examples may be routed to review; it is an optional-feedback triage heuristic, not a cheating detector. Do not expose matched phrases in learner-facing messages or deduct points. Keep production disabled.
