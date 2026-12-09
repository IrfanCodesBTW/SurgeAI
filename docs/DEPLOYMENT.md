# Deployment build

The production build is one same-origin FastAPI service. The frontend is compiled with Vite and served by FastAPI from `/app/frontend/dist`; API, SSE, local map geometry, and the dashboard share `http://127.0.0.1:8000`.

## Requirements

- Docker Desktop / Docker Engine with Compose v2
- Optional provider credentials in the ignored local `.env`

## Local production build

```sh
cp .env.example .env        # only if .env does not exist
make deploy
```

`make deploy` runs setup/checks, builds the image, and starts the service. Open:

```text
http://127.0.0.1:8000
```

Stop it with:

```sh
make deploy-down
```

The SQLite database is persisted in `./data-state/reliefswarm.sqlite`. It is ignored by Git; bundled graph, weather, seed, and replay files remain read-only image inputs.

## Manual Docker commands

```sh
docker compose build
docker compose up -d
docker compose logs -f reliefswarm
```

Environment values:

| Variable | Purpose |
| --- | --- |
| `GROQ_API_KEY` / `GROQ_MODEL` | Primary live provider |
| `COMMAND_CODE_API_KEY` / `COMMAND_CODE_MODEL` | Automatic live secondary |
| `GOOGLE_API_KEY` / `GEMINI_MODEL` | Direct Gemini judging path |
| `DATABASE_PATH` | Persistent SQLite path |
| `FRONTEND_DIST` | Compiled frontend location |
| `BOUND_GRAPH` | Use the pinned Hyderabad graph for S2 |

Offline simulation and replay need no provider key. Never bake credentials into an image or commit `.env`.

## Health and verification

```sh
curl http://127.0.0.1:8000/healthz
docker compose ps
```

The container health check calls `/healthz`. CI verifies the clean source checkout; the deployment build separately verifies the compiled static frontend and container health.
