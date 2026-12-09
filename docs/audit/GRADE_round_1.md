# Round 1 grading — Surge AI (formerly ReliefSwarm)

Independent seven-parameter review of the local working tree at `feat/ui-rovr-redesign` (HEAD `de26486` plus the uncommitted rename and redesign). Commands used: `make check`, `pytest --cov=app`, the frontend build and tests, git-history secret scan, source inspection, and a jsdom `axe-core` run. No previous round existed.

## Scorecard

| Parameter | Score /100 | Confidence | Biggest deduction |
|---|---:|---|---|
| Code Quality | 73 | High | 2,022-line `Engine`; duplicated provider adapters; dead bus and config |
| Security | 74 | Med | No rate limiting or security headers; unbounded idempotency strings |
| Efficiency | 56 | High | 560 KB unused axe asset; single 478 KB chunk; double state write |
| Testing | 74 | High | No E2E hero flow; provider adapter at 35% coverage |
| Accessibility | 78 | Med | Contrast unmeasured; map keyboard and screen-reader flow untested |
| Alignment | 67 | High | Weather never changes a decision; five agents are one class with five names |
| Google Services | 36 | High | Gemini is a side path, not the default; no Google Cloud use |
| **Overall (mean)** | **65** | Med | Assumes an unweighted mean of the seven parameters |

## Evidence highlights

- `make check` green: Ruff, mypy (39 files), 43 backend tests, 64 frontend tests, production build, data validation.
- Backend coverage 74% total; `app/llm/adapter.py` 35%, `preflight.py` and `record.py` 0%, `stream.py` 50%.
- `backend/app/runtime/engine.py` is 2,022 lines; `_commit` writes state twice (`engine.py:240-257`).
- `backend/app/bus/__init__.py` is a docstring only and is never imported, while `docs/02_ARCHITECTURE.md` claimed a typed bus and five ADK agents.
- `backend/app/agents/roles.py:34-56` contains five subclasses that only set a name.
- Weather is always `samples[0]` (`engine.py:94`); `risk_bps` is never above zero.
- `frontend/public/axe.min.js` is 559,816 bytes and is copied into `dist` but never referenced.
- Default UI mode is `live_groq` (`frontend/src/App.tsx:43`); Gemini is documented as a separate judging path.
- No rate limiting, security headers, Docker `USER`, dependency audit, Dependabot, LICENSE, or README badge.
- Browser evidence from a later UI pass: axe-core 4.11.0 reported zero violations on the production build (`docs/reports/ui-axe.json`).

## Unverified in round 1

Live provider calls, colour contrast, map arrow-key panning, screen-reader behaviour, frontend coverage, the Docker build and smoke test, and the three-minute demo timing.

The machine-readable result is in [grade_round_1.json](grade_round_1.json).
