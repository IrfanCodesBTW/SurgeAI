# Phase 9 release verification

## Delivered

- Pushed `main` and `phase1/scaffolding-data` to `https://github.com/IrfanCodesBTW/Relief-Swarm-.git`.
- Release candidate: latest commit on `main`.
- Clean GitHub Actions checkout completed `make setup` and `make check` successfully in 43 seconds.
- CI also validated the committed S2 recording hash and event count.
- Local `make check`: Ruff, mypy, 41 backend tests, 64 frontend tests, production build, uv lock check, and data validation.
- Local `make demo` served the API at `127.0.0.1:8000` and dashboard at `127.0.0.1:5173`.
- The browser accepted S2 at 1280×720 with no horizontal/vertical page overflow.
- Four live Groq decisions were recorded with `provider=groq`, `model_id=qwen/qwen3.8-27b`, and zero fallbacks.
- Dashboard screenshots and machine-readable evidence are committed under `docs/screenshots`.
- OSM/Open-Meteo attribution and simulated-data disclosures are visible.

## Open release gates

- Direct Gemini passed the ADK preflight and a live four-decision S2 trace; configured alias `gemini-2.5-flash` reported `gemini-3.5-flash-lite`. The browser run produced `docs/screenshots/s2-gemini-reroute-1280x720.png` and `s2-gemini-verification.json` with no console errors.
- Replay consumes committed per-tick snapshots and recorded event envelopes, with no provider calls or recomputation.
- A venue network-disabled interactive run and 20× pacing measurement are not yet recorded.
- The three-minute and ninety-second live/offline rehearsals have not both been completed.
- The submission remains a release candidate, not a fully signed-off course release.
