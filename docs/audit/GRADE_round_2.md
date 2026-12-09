# Round 2 grading — Surge AI

Re-grade of the round 2 tree after Batches 0–6. Evidence: `make check`, 65 backend tests, 69 frontend tests, backend coverage 76%, frontend coverage 45.71%, Playwright hero flow, real-browser axe, Docker build and smoke, dependency audits, and live provider preflight.

## Scorecard

| Parameter | Round 1 | Round 2 | Delta | Confidence | Biggest remaining gap |
|---|---:|---:|---:|---|---|
| Code Quality | 73 | 78 | +5 | High | `engine.py` is still one 2,000-line class |
| Security | 74 | 86 | +12 | High | No authentication (declared out of scope); CSP is permissive on styles |
| Efficiency | 56 | 68 | +12 | Med | 30 MB of overlapping graph data; SSE still polls |
| Testing | 74 | 83 | +9 | High | One E2E path; frontend coverage 45.71% |
| Accessibility | 78 | 86 | +8 | High | axe contrast is incomplete over translucent cards |
| Alignment | 67 | 75 | +8 | High | Weather raises risk but does not force a wet-weather replan; agents remain narrators |
| Google Services | 36 | 64 | +28 | Med | Cloud Run is documented, not deployed; no ADK tools |
| **Overall (mean)** | **65** | **77** | **+12** | Med | Unweighted mean of the seven parameters |

## What moved each score

- **Code Quality +5.** The unused bus stub is gone, the architecture and role docs now match the code, dead config/helpers are removed, both provider HTTP clients are one parameterised method, and the root has a license and a planning-docs folder. The engine split was deliberately skipped (TRADEOFFS).
- **Security +12.** Security headers, production docs suppression, a token-bucket rate limit, body-size and idempotency-key caps, command `run_id` caps, non-root container UID 10001, pinned action SHAs, `pip-audit`, `npm audit`, Dependabot, CodeQL and gitleaks. All audits are clean.
- **Efficiency +12.** `axe.min.js` is gone, the map is a lazy 171.56 kB chunk, the main chunk fell from 478.12 kB to 308.52 kB, `_commit` is one transaction, and the bundle-size gate runs in `make check`. Replay semantics were proven equal after normalization.
- **Testing +9.** 65 backend tests (was 43), 69 frontend tests (was 64), a Playwright S2 hero flow with keyboard-only road selection, three stream tests, five provider-adapter tests, backend coverage 76%, and ratcheted coverage gates.
- **Accessibility +8.** Real-browser axe reports zero violations on empty and flooded states, the two prohibited `aria-label` divs became regions, `color-scheme` now matches the light theme, every base token pair passes 4.5:1, and map arrow-key panning is tested.
- **Alignment +8.** Weather selects the sample by simulated time, raises risk on bridge segments above the threshold, feeds the routing cost, refreshes active route risk, and records a decision. Docs no longer claim a bus or autonomous agents.
- **Google +28.** The dashboard preselects `live_gemini` when a Google key is configured; Gemini uses ADK structured output with the `Advice` schema; live preflight passed Groq, Command Code and Gemini; Cloud Run/Secret Manager commands exist. No deployment is claimed.

## Remaining unverified

- A full live Gemini S2 run through the dashboard was not executed in this round; preflight verified the schema path, and earlier stored evidence remains in `docs/screenshots/`.
- Cloud Run is not deployed. The URL and post-deploy smoke test are human steps.
- axe's `color-contrast` check is "incomplete" over translucent cards; the token pairs were computed manually and pass.
- The 3-minute rehearsal timing was not measured.

## Regressions

None. The S2 hero ETA remains 209,936 ms with the same edge sequence, and the replay validates.
