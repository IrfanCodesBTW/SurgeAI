# Operations

## Logs

```sh
docker compose logs -f surge-ai
```

`APP_ENV=production` uses the same structured Uvicorn/FastAPI logs. Logs never include provider keys, prompts or authorization headers. Request failures return a typed error envelope (`code`, `message`, `details`).

## Health

| Endpoint | Meaning |
| --- | --- |
| `/healthz` | Liveness; no dependencies |
| `/readyz` | Database reachable and at least one run mode available |

## Common failures

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Dashboard API unavailable` | API/proxy not running | Start the API, then Retry |
| `MODE_UNAVAILABLE` | Missing key or recording | Switch to Offline simulation or Recorded replay |
| `409 REPLAY_READ_ONLY` | Mutation attempted during replay | Replay is intentionally read-only; start a new run |
| `UNKNOWN_RUN` | The run was reset or the DB was replaced | Reload the dashboard |
| SSE disconnected | Proxy timeout or instance restart | The client reconnects with its cursor; check the platform timeout |
| `database is locked` | Two writers on one SQLite file | Run one instance and one writer |

## State

- Local: `data/surgeai.sqlite` (ignored). Compose: `./data-state/surgeai.sqlite`.
- Reset (destructive): `make reset-state`, or remove the mounted file.
- Backup: stop the writer and copy the database plus `-wal`/`-shm` if present.
- Cloud Run: the filesystem is ephemeral. Use `--max-instances=1`; expect state to reset on a new instance or revision.

## Modes and keys

- `offline_sim` and `replay` need no provider key.
- `live_groq` needs `GROQ_API_KEY`; `live_deepseek` needs `COMMAND_CODE_API_KEY`; `live_gemini` needs `GOOGLE_API_KEY`.
- A failed or invalid model response is labelled fallback and cannot change a validated decision.

## Key rotation

1. Create a new key at the provider.
2. Update `.env` locally or add a new Secret Manager version.
3. Restart the service (or deploy a new revision).
4. Confirm `/readyz` and a live decision, then revoke the old key.
5. If a key may have been exposed, revoke first, then rotate; never commit or paste it into an issue.

## Version

The image label and `/openapi.json` record the app version; the repository release tag is the deployment identity. Use commit-SHA image tags for rollback.

## Demo checklist

- `/readyz` returns `ready`.
- Provider chip shows the real provider or Offline/Recorded.
- OSM attribution and the simulated-entity disclosure are visible.
- `BASE_URL=... make smoke` passes.
