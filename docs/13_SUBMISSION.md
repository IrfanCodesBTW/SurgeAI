# Course submission

## Project summary

ReliefSwarm is a browser-based emergency logistics demonstrator. In a simulated flood around the Musi corridor, it monitors weather context and simulated vehicles, sources supplies for camps, validates routes on real keyed road topology, and replans after a directed bridge closure. Five role agents produce typed decisions; the feed shows the exact live provider, automatic secondary provider, deterministic rule, fallback, or replay provenance. High-value orders require a human decision before dispatch.

## Verified delivery

| Requirement | Current evidence |
| --- | --- |
| Essential supplies and camps | S1–S5 tests; S2 bound browser delivery and S2 ₹60,000 approval extension |
| Conditions and vehicle locations | Cached Open-Meteo provenance, keyed closures, vehicle movement and hold states |
| Supplier availability | Inventory reservations, stock-out tests, deterministic replacement supplier |
| Safe routes | Exact directed edges; four-edge bridge closure; 68-edge manifest detour; blocked/no-path tests |
| Agent coordination | Hazard, Fleet, Supplier, Route, Dispatcher decisions over the durable journal/SSE |
| Actionable decisions and recovery | Decision feed, scorecard comparison, approval/rejection, offline mode, validated replay |
| Live provider evidence | Four Groq `qwen/qwen3.8-27b` S2 decisions with zero fallbacks; Command Code fallback independently exercised |
| Release checks | Local `make check` and clean GitHub Actions CI passed; screenshots and replay hash committed |

## Architecture and stack

FastAPI accepts dashboard operations and exposes snapshots and server-sent events. A Python simulation and durable SQLite journal coordinate five role agents. Groq `qwen/qwen3.8-27b` is the primary live explanation provider; Command Code DeepSeek V4.1 Flash is the automatic secondary; the course judging path uses direct Gemini through ADK. Routing and capacity decisions use local deterministic checks over an OpenStreetMap graph processed by OSMnx/NetworkX. The React, TypeScript, Tailwind, and Leaflet dashboard renders local vectors. JSONL archives support validated replay.

## How to run

```sh
make setup
make check
make dev
```

The API is at `http://127.0.0.1:8000`; the dashboard is at `http://127.0.0.1:5173`. `make demo` starts both. To install optional live provider SDKs, run `make setup-live`.

Copy `.env.example` to the ignored `.env` and set provider keys locally:

```text
GROQ_API_KEY
GROQ_MODEL=qwen/qwen3.8-27b
COMMAND_CODE_API_KEY
COMMAND_CODE_MODEL=deepseek/deepseek-v4.1-flash
GOOGLE_API_KEY
GEMINI_MODEL
```

Never put credentials in Vite variables or commit `.env`. Offline simulation and replay require no credential.

## Evidence

- [1280×720 empty dashboard](screenshots/dashboard-1280x720-empty.png)
- [Live Groq S2 reroute](screenshots/s2-groq-reroute-1280x720.png)
- [Live Gemini S2 reroute](screenshots/s2-gemini-reroute-1280x720.png)
- [Groq verification](screenshots/s2-groq-verification.json)
- [Gemini verification](screenshots/s2-gemini-verification.json)
- [Phase reports](reports)
- [Provider override](14_PROVIDER_OVERRIDE.md)
- Repository: `https://github.com/IrfanCodesBTW/Relief-Swarm-.git`
- Release candidate: latest commit on `main`
- GitHub Actions: clean-checkout CI passed in 43 seconds

## Limitations and open gates

Camp demand, suppliers, fleet, hazards, and dispatch are simulated. Actual road topology and forecast data aid the demonstration. The system does not ingest real incident feeds, dispatch real vehicles, process payments, or authenticate multiple organizations.

Direct Gemini passed both the schema-valid preflight and a four-decision S2 trace. Replay now consumes the committed per-tick snapshots and recorded event envelopes; it does not call a provider or recompute the run. Venue network-off rehearsal, 20× pacing measurement, and both final demo lengths remain release tasks.
