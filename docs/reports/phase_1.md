# Phase 1 verification

> **Historical correction (2026-12-09):** the `c2d2645` Phase 1 commit did not include the then-uncommitted `backend/app/main.py`, so that exact checkpoint could not import `app.main` despite the health-test claim. The runnable API was committed in Phase 5 (`2cf3419`) without rewriting history. The 27-test integration output below was captured in the working tree before the phase split; the Phase 1 commit itself carried only the data/scaffold tests. Later phase reports retain their own evidence.

The checkpoint establishes the pinned local toolchain, attributed offline inputs, seed data, and a runnable scaffold. Phase 1 data and software checks pass. The required live provider gate is **open**, not passed: both credential values are empty on this machine and the optional ADK download timed out.

## Environment

| Component | Observed |
| --- | --- |
| Python | 3.12.16 |
| uv | 0.13.7 |
| Node | v26.13.0 |
| npm | 11.20.0 |
| FastAPI | 0.166.0 |
| Pydantic | 2.14.4 |
| NetworkX | 3.7 |
| React / Vite / TypeScript | 19.3.1 / 8.4.2 / 5.9.3 |

The Python and frontend dependencies are pinned by `backend/uv.lock` and `frontend/package-lock.json`. The ignored `.env` file exists; `.env.example` documents credential names with blank values.

## Offline data

| Input | Observed evidence |
| --- | --- |
| Graph | `hyderabad-musi-v1`, 25,847 nodes, 47,401 keyed directed edges, GraphML SHA-256 recorded in the manifest |
| Geometry | 47,401 local GeoJSON edge features whose `[u,v,key]` properties match the graph |
| Graph load | 564 ms, 549 ms, and 548 ms across three cold validator runs; all below the 3,000 ms gate |
| S2 binding | Four directed bridge closure edges; baseline 79,898 ms; detour 209,936 ms; detour excludes every closure edge |
| Seeds | 4 suppliers, 5 camps, 6 vehicles; all nodes resolve in the graph and IDs are unique |
| Weather | 24 cached hourly Open-Meteo samples with raw-response hash and CC BY 4.0 attribution |
| Hashes | Every input listed in the seed/graph manifests matched |

The graph caveat is retained: directions come from mapped roads, profile speeds are assumptions, and turn, clearance, flood, and traffic conditions are not verified.

## Checks run

```text
ruff check --no-cache app tests        PASS
mypy                                   PASS (34 source files)
pytest                                 27 passed
frontend Vitest                        1 passed
frontend TypeScript and Vite build     PASS
make data-check                        PASS
three cold graph loads                 564 / 549 / 548 ms
```

The API and deterministic scenario tests include the first implementation of the domain engine. They are retained as integration evidence; their own phase report follows later.

## Live provider gate

The user later supplied Groq and Command Code credentials and changed the primary provider to Groq. The live dependency install was retried successfully after the earlier timeout.

```text
Groq qwen/qwen3.8-27b         PASS, schema valid, reported model exact, 778 ms
Command Code DeepSeek V4.1    PASS, schema valid through ADK, 5,799 ms
Direct Gemini                 PASS, schema valid, configured gemini-2.5-flash, reported gemini-3.5-flash-lite, 3,431 ms
```

A real S2 run with `live_groq` produced four schema-valid live decisions with zero deterministic fallbacks. One earlier run correctly demonstrated Command Code DeepSeek as the automatic secondary when Groq hit its daily token ceiling. A separate `live_gemini` S2 run produced four schema-valid Gemini decisions with zero fallbacks. The Gemini path uses the direct Google API, not Vertex/ADC. Recorded evidence is in [the provider override](../14_PROVIDER_OVERRIDE.md).

## Exit decision

Phase 1 scaffold, data, and local checks pass. Live provider verification remains blocked on credentials and a completed optional dependency install. Work may continue on deterministic and offline behavior without treating either live mode as verified.
