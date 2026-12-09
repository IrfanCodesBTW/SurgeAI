# Deployment

The production build is one same-origin FastAPI service. The frontend is compiled with Vite and served by FastAPI from `/app/frontend/dist`; the API, SSE, local map geometry and dashboard share one origin. SQLite is the only state store.

## Requirements

- Docker Desktop / Docker Engine with Compose v2
- Optional provider credentials in the ignored local `.env`
- For Cloud Run: a Google Cloud project and the `gcloud` CLI

## Local production build

```sh
cp .env.example .env        # only if .env does not exist
make deploy
```

`make deploy` runs setup/checks, builds the image and starts the service. Open:

```text
http://127.0.0.1:8000
```

Stop it with `make deploy-down`. Reset local state with `make reset-state`.

The SQLite database is persisted in `./data-state/surgeai.sqlite`. It is ignored by Git; bundled graph, weather, seed and replay files remain read-only image inputs.

## Container properties

- Multi-stage build: Node 22 compiles the frontend; the runtime stage uses the `uv` Python 3.12 image and installs only locked runtime dependencies.
- Non-root user `appuser`, UID 10001.
- `PORT` is honoured (default 8000), which Cloud Run requires.
- The image health check calls `/healthz`; readiness is `/readyz`.
- Compose runs read-only with `/tmp` as tmpfs and the state directory as the only writable mount.
- `APP_ENV=production` disables interactive API docs and applies explicit CORS plus security headers. The default image sets it.

## Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `APP_ENV` | No | `development` | `production` disables docs and enables production headers/CORS |
| `PORT` | No | `8000` | Uvicorn listen port |
| `CORS_ORIGINS` | No | local Vite origins | Comma-separated explicit allowed origins. Never `*` |
| `DATABASE_PATH` | No | `data/surgeai.sqlite` | SQLite state and journal path |
| `FRONTEND_DIST` | No | `frontend/dist` | Compiled frontend directory |
| `BOUND_GRAPH` | No | `true` | Load the pinned Hyderabad graph for S2 |
| `SURGEAI_MODE` | No | `offline_sim` | Default mode label used by operator tooling |
| `GROQ_API_KEY` / `GROQ_MODEL` | No | — / `qwen/qwen3.8-27b` | Primary live provider |
| `COMMAND_CODE_API_KEY` / `COMMAND_CODE_MODEL` | No | — / `deepseek/deepseek-v4.1-flash` | Automatic secondary |
| `GOOGLE_API_KEY` / `GEMINI_MODEL` | No | — / `gemini-2.5-flash` | Direct Gemini judging path |
| `APPROVAL_THRESHOLD_PAISE` | No | `5000000` | Manual approval gate |

Offline simulation and replay need no provider key. Never bake credentials into an image or commit `.env`.

## Health, readiness and smoke tests

```sh
curl http://127.0.0.1:8000/healthz   # liveness, no dependencies
curl http://127.0.0.1:8000/readyz    # database + available modes
make smoke                           # full behavioural smoke test
```

`make smoke` checks readiness, the app shell, the state contract, an S2 flood and reroute, decisions, SSE, provider-free replay, read-only replay and (when `CONTAINER` is set) the non-root UID. It is safe to run against Cloud Run:

```sh
BASE_URL=https://<service-url> make smoke
```

## Google Cloud Run (primary target)

The repository cannot create cloud resources for you. These steps are `HUMAN STEP`s: run them with an authenticated `gcloud` and a project you own.

```sh
# HUMAN STEP
export PROJECT=your-project
export REGION=asia-south1
export SERVICE=surgeai
export REPO=surgeai
export IMAGE="$REGION-docker.pkg.dev/$PROJECT/$REPO/app:$(git rev-parse --short HEAD)"

gcloud config set project "$PROJECT"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com cloudbuild.googleapis.com
gcloud artifacts repositories create "$REPO" --repository-format=docker --location="$REGION"

# Build in the cloud (no local Docker needed)
gcloud builds submit --tag "$IMAGE" .

# Secrets: create one version per key; do not paste keys into shell history in a shared machine
printf '%s' "$GOOGLE_API_KEY" | gcloud secrets create GOOGLE_API_KEY --data-file=-
gcloud secrets add-iam-policy-binding GOOGLE_API_KEY \
  --member="serviceAccount:$PROJECT-compute@developer.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"

gcloud run deploy "$SERVICE" \
  --image "$IMAGE" --region "$REGION" \
  --allow-unauthenticated --max-instances=1 \
  --memory=1Gi --cpu=1 --concurrency=40 --timeout=3600 \
  --set-env-vars=APP_ENV=production,BOUND_GRAPH=true \
  --set-secrets=GOOGLE_API_KEY=GOOGLE_API_KEY:latest
```

Add the optional providers with additional `--set-secrets` entries and grant the same runtime service account access. Use `--update-secrets` on later deploys.

### Cloud Run caveats (honest limits)

- **SQLite is ephemeral on Cloud Run.** The filesystem is per-instance. With `--max-instances=1` the demo keeps one instance, but a restart, scale-to-zero or new revision loses history. The scenarios and the S2 recording are deterministic and re-creatable. Do not use this as durable emergency data. For durable state, mount a Cloud Storage volume (a separate, slower path) or move to a managed database.
- **SSE needs a long request timeout.** Requests are capped by the platform (up to 60 minutes on current Cloud Run). The client reconnects with its cursor and the server emits heartbeats. Set `--timeout=3600`.
- **Cold starts.** Measure one cold start before the demo. `--min-instances=1` removes it at extra cost; the default is free-tier friendly.
- **Default mode.** Use `offline_sim` or `live_gemini` for the public demo. Live Groq needs its key and quota.

### Rollback

```sh
# list revisions, then shift traffic back
gcloud run revisions list --service "$SERVICE" --region "$REGION"
gcloud run services update-traffic "$SERVICE" --region "$REGION" --to-revisions <REVISION>=100
```

Images are tagged with the commit SHA. Re-deploying a previous tag is also a valid rollback.

## Workload Identity Federation (CI deploys)

Do not store a service-account JSON key in GitHub. Create a workload identity pool and provider, then let the deploy workflow impersonate a deploy service account. The exact `gcloud iam workload-identity-pools ...` commands and the `google-github-actions/auth` step belong in [the human steps](release/HUMAN_STEPS.md); they require project-owner access.

## Vercel frontend (split deploy)

Vercel can host the compiled dashboard but not this API: the simulation worker, long-lived SSE and SQLite need a long-running instance. [Render](RENDER.md) is the shortest API path (included `render.yaml`); Cloud Run and Fly work with the image above. Set `CORS_ORIGINS` to the Vercel origin and `VITE_API_BASE_URL` on Vercel. Full steps, preview-origin handling and local verification: [Vercel deployment](VERCEL.md).

## Docker Compose (secondary target)

The same image runs on any Docker host or VPS:

```sh
docker compose build
docker compose up -d
docker compose logs -f surge-ai
```

For a VPS, put a TLS reverse proxy in front and keep `APP_ENV=production`. `.env` is read only by Compose and remains ignored by Git.

## Health and verification responsibility

CI builds the clean source checkout, runs `make check`, builds the image and smoke-tests the packaged service. The deployment workflow (when configured) runs the same smoke test against the Cloud Run URL. Only claim a deployment after that post-deploy smoke test passes.
