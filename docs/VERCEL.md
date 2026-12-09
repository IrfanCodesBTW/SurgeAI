# Vercel deployment (frontend)

Vercel serves the compiled React dashboard. The FastAPI service stays on a long-lived host (Cloud Run, Render, Fly.io or a VPS) because this backend needs:

- a continuously running simulation worker that advances the clock,
- long-lived SSE connections for the event feed,
- a writable SQLite journal shared across commands.

Vercel functions are request-scoped and the filesystem is ephemeral, so hosting the API there would break playback, replay and state. The supported split is:

```text
Browser
  ├── https://<project>.vercel.app      static Vite build (Vercel)
  └── https://<api-host>                FastAPI + SSE + SQLite (Cloud Run/Render/Fly)
```

The frontend already reads `VITE_API_BASE_URL`; no source edit is needed.

## 1. Deploy the API first

The shortest path is [Render](RENDER.md): apply the included `render.yaml`, add provider secrets, and copy the Render URL. Cloud Run and Fly.io work the same way with [the deployment guide](DEPLOYMENT.md). Set the public origins on the API:

```text
APP_ENV=production
CORS_ORIGINS=https://<project>.vercel.app
CORS_ORIGIN_REGEX=https://.*\.vercel\.app      # optional: preview deployments
```

On Render these are service environment variables; changing them triggers a redeploy.

`CORS_ORIGIN_REGEX` is optional. Use the exact production origin only if you do not want preview URLs to call the API. Provider keys remain on the API host; they are never shipped to Vercel.

Verify:

```sh
BASE_URL=https://<api-host> make smoke
```

## 2. Import the repository in Vercel

- **Root Directory:** repository root (the included `vercel.json` builds `frontend/`) — or `frontend` if you prefer Vercel's Vite preset.
- **Framework Preset:** Vite (or Other with the root config).
- **Build Command:** `npm --prefix frontend run build` (root config) / `npm run build` (frontend root).
- **Output Directory:** `frontend/dist` (root config) / `dist` (frontend root).
- **Install Command:** `npm --prefix frontend ci` (root config).

If Vercel asks for a Node version, use 22.x.

## 3. Set the environment variable

Vercel → Project → Settings → Environment Variables:

| Name | Value | Environments |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `https://<service>.onrender.com` (or your API host) | Production, Preview, Development |

No trailing slash. Vite inlines this at build time, so redeploy after changing it.

## 4. Deploy and verify

1. Open `https://<project>.vercel.app`.
2. The header should show **Connected** and the provider chip should name the API's mode (Offline rules / Gemini / Recorded).
3. Start **S2** in **Recorded replay**; the feed should stream without a page reload.
4. DevTools → Network: API requests and the SSE stream go to `https://<api-host>`, while assets come from the Vercel domain.
5. Confirm the browser console has no CORS errors.

A local equivalent of the split deploy:

```sh
# terminal 1: API allowing the preview origin
CORS_ORIGINS=http://127.0.0.1:4173 make dev

# terminal 2: static frontend pointing at the API
VITE_API_BASE_URL=http://127.0.0.1:8000 npm --prefix frontend run build
npm --prefix frontend exec vite preview -- --port 4173
```

## Notes

- SPA routing is handled by `vercel.json` rewrites; hashed assets are served directly with immutable caching by Vercel.
- The Vercel deployment is static; there is no server-side secret and no SQLite file there.
- Custom domain: add it in Vercel, then append it to `CORS_ORIGINS` on the API and redeploy the API.
- If you need a single URL, put a reverse proxy in front of both services; do not move the API into a Vercel function.
