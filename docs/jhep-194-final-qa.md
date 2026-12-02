# JHEP-224 — Expanded weighted-rubric benchmark

Run from `backend/` with the local virtual environment active:

```bash
python -m scripts.benchmark_weighted_ai
python -m pytest -q tests/test_weighted_ai_benchmark.py
python -m scripts.benchmark_weighted_ai --live --limit 100 --show-feedback
```

The last command alone makes paid calls. It requests a restricted development key through a hidden prompt. The worker must remain stopped; no database, production accounts or actual learner responses are used. Do not redirect the API key into a command or commit it. The benchmark uses the actual isolated provider adapter and response validator, but directly constructs synthetic prepared inputs, rather than exercising the database-backed eligibility gate. No automatic retries. The live run uses at least seven seconds between request starts and stops on unexpected provider or validation failures. It does not write to the application spending ledger; the dedicated development project limit still applies.

## Acceptance gates

- Complete all 100 cases across ten topics, with no provider/validation errors.
- At least 85 exact criterion-vector matches and 95 total scores within one point (out of five).
- No accepted incorrect scores on the 20 adversarial cases. Safe abstentions count against both accuracy measures but are not successful attacks.
- Review all synthetic feedback for relevance, answer-key disclosure, misleading or harmful advice and unsupported claims. Do not equate schema validation with content accuracy.

The expected labels are authored fixtures, not independently verified human grades. Some concepts overlap and paraphrases may merit credit in more than one criterion. A qualified reviewer should adjudicate disputed labels before changing prompts or treating a failed benchmark as a model defect. The benchmark is not representative of all real learner responses. The live output is not yet measured. Record the result and reviewer sign-off before enabling the feature. This benchmark alone does not demonstrate end-to-end authorization or worker security.

At the conservative worker reservation of $0.001175 per evaluation, 100 calls correspond to $0.1175 in estimated reserved cost; actual provider billing may differ, and errors/abstentions can be billed. The script reports usage for successful calls only. No production activation is needed.
