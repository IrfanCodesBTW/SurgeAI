# Round 2 summary

## Scorecard

| Parameter | Before | After |
|---|---:|---:|
| Code Quality | 73 | 78 |
| Security | 74 | 86 |
| Efficiency | 56 | 68 |
| Testing | 74 | 83 |
| Accessibility | 78 | 86 |
| Alignment | 67 | 75 |
| Google Services | 36 | 64 |
| **Overall** | **65** | **77** |

## Delivered

- **Batch 0.** Confirmed clean state, `make check` green, re-recorded S2 under the `surgeai:` namespace, and verified the 209,936 ms ETA and edge sequence.
- **Batch 1.** Removed the unused bus stub; rewrote the README, architecture and role specs to describe deterministic ownership and five narrators; added `scripts/check_claims.sh`; removed dead config/helpers; shared one OpenAI-compatible provider client; added the MIT license; moved planning docs under `docs/planning`; added a README badge, hero screenshot and quality links; added `scripts/check_links.py`.
- **Batch 2.** Completed security headers, readiness, production docs suppression, CORS configuration, a token-bucket limiter, body-size and idempotency-key caps, `run_id` caps, and non-root container execution. Added pinned action SHAs, `pip-audit`, `npm audit`, Dependabot, CodeQL, gitleaks and the smoke script. Docker build, non-root check and smoke passed.
- **Batch 3.** Removed the unused axe asset, lazy-loaded the map, added `scripts/check_bundle.py`, collapsed command commits to one transaction, and proved replay semantics unchanged after normalization.
- **Batch 4.** Added the Gemini judging profile, ADK structured output with the `Advice` schema, live preflight evidence, and Cloud Run/Secret Manager commands. No deployment is claimed.
- **Batch 5.** Weather now selects by simulated time, raises bridge risk above the precipitation threshold, feeds routing cost, refreshes active route risk, and records a decision. Dry S2 is unchanged; wet tests cover the new path.
- **Batch 6.** Playwright S2 hero flow with keyboard-only road selection, axe on empty and flooded states, keyboard map-panning test, colour-scheme fix, token contrast script, frontend and backend coverage gates, provider-adapter and stream tests.

## Deliberately not changed

- `engine.py` was not split (regression risk, no behavioural gain for this round).
- The graph data was not compressed or derived (routing-equivalence proof would risk the S2 result).
- SSE still polls at 150 ms (not measured as material).
- The five roles remain narrators over one deterministic engine; no fake multi-agent collaboration was added.
- Cloud Run was not deployed (requires the author's Google project and credentials).

## Target check

| Parameter | Target | Achieved | Why not higher |
|---|---:|---:|---|
| Code Quality | 85 | 78 | `engine.py` split deferred to protect S2 |
| Security | 85 | 86 | target met |
| Efficiency | 80 | 68 | graph data and SSE polling unchanged |
| Testing | 85 | 83 | one E2E path; frontend coverage 45.71% |
| Accessibility | 85 | 86 | target met |
| Alignment | 85 | 75 | weather does not force a replan; roles are narrators |
| Google Services | 80 | 64 | no Cloud Run deployment; no ADK tools |

A single final re-grade (`GRADE_round_2.md`) was produced after Batch 6. Intermediate checkpoint scores were not separately invented; the per-batch commits and evidence are the audit trail.

## Verification

- `make check`: lock, Ruff, mypy, 65 backend tests, 69 frontend tests, bundle and contrast checks, production build, data validation.
- Backend coverage 76%; frontend coverage 45.71%; gates at 75% and 43%.
- Playwright: 2/2 passed, axe zero violations on empty and flooded states.
- Docker: image built, UID 10001, smoke PASS (S2, flood, SSE, replay).
- `pip-audit`: no known vulnerabilities. `npm audit`: 0 vulnerabilities.
- Live preflight: Groq, Command Code and Gemini all passed with schema-valid output.
