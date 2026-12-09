# Render deployment (API)

Render runs the FastAPI service: the same Docker image as the Cloud Run/Compose path, with a public HTTPS URL, SSE, the simulation worker and SQLite. Vercel serves the static dashboard against this API.

`render.yaml` is a blueprint for one free Docker web service.

## 1. Create the service

1. Render Dashboard → **New → Blueprint**.
2. Connect `IrfanCodesBTW/SurgeAI` and apply `render.yaml`.
3. When prompted, set the secret environment variables:
   - `GROQ_API_KEY` (primary)
   - `COMMAND_CODE_API_KEY` (secondary)
   - `GOOGLE_API_KEY` (judging path)
   - `CORS_ORIGINS` — the Vercel URL, e.g. `https://surge-ai.vercel.app` (you can set this after step 3 and redeploy)
4. Wait for the image build and for `/readyz` to report ready.

The blueprint uses `plan: free`, `region: singapore`, a Docker build from the repository root and health checks on `/readyz`. Render provides `PORT`; the image already honours it.

## 2. Verify the API

```sh
curl https://<service>.onrender.com/healthz
curl https://<service>.onrender.com/readyz
BASE_URL=https://<service>.onrender.com make smoke
```

`make smoke` exercises readiness, the app shell, S2 flood + reroute, decisions, SSE, provider-free replay, read-only replay and reports the HTTP result. Provider keys stay in Render's environment; they are never sent to Vercel.

## 3. Point Vercel at Render

In Vercel → Project → Settings → Environment Variables:

```text
VITE_API_BASE_URL = https://<service>.onrender.com
```

Redeploy the Vercel project (Vite inlines the variable at build time). Then set `CORS_ORIGINS` on Render to the Vercel origin and redeploy the API:

```text
CORS_ORIGINS=https://<project>.vercel.app
CORS_ORIGIN_REGEX=https://.*\.vercel\.app   # optional: preview deployments
```

## Free-tier limits (important)

- **Ephemeral state.** The free plan has no persistent disk. `render.yaml` sets `DATABASE_PATH=/tmp/surgeai.sqlite`; runs, approvals and decisions reset when the instance restarts or redeploys. The scenarios and the committed S2 recording are deterministic and re-creatable.
- **Spin-down.** Free services sleep after inactivity; the next request has a cold start (tens of seconds). Wake the service and wait for `/readyz` before the demo.
- **512 MB / shared CPU.** The pinned Hyderabad graph fits, but avoid concurrent heavy runs during judging.
- **Long-lived SSE.** Render keeps the connection open; the server emits heartbeats and the client reconnects with its cursor. Set a browser tab open during the demo to avoid a cold start.

For a always-on demo, switch the plan to Starter and attach a disk. If you do:

1. Add a Render disk mounted at `/var/data` with 1 GB.
2. Set `DATABASE_PATH=/var/data/surgeai.sqlite`.
3. Confirm the mounted path is writable by UID 10001 (the image runs as `appuser`); if Render mounts it root-owned, adjust the mount ownership before relying on it.
4. Remove the free-tier state caveat from your demo notes.

## Rollback

Render keeps previous deploys. Dashboard → service → **Deploys** → choose a previous successful deploy → **Rollback**. Images are built from commit SHAs, so a rollback also pins the code.

## Custom domain and CORS

Add the custom domain in Render, then append it to `CORS_ORIGINS` (comma-separated) and redeploy. Preview deployments on Vercel are covered by `CORS_ORIGIN_REGEX` when enabled.
