# ReliefSwarm dashboard

React 19, TypeScript, Vite, Tailwind CSS and Leaflet implementation of the ReliefSwarm operations dashboard. It builds against the root-path API in `docs/05_API_SPEC.md`; the backend is a separate process on `http://127.0.0.1:8000`.

## Commands

```sh
npm ci
npm run dev       # http://127.0.0.1:5173
npm run check     # tsc --noEmit and Vitest
npm run build     # type-check and write dist/
npm run preview   # preview the production build
```

Node.js 22.12 or newer is required.

## Behaviour

- Scenario S1–S5 and modes `live_deepseek`, `live_gemini`, `offline_sim`, `replay`.
- Clock controls use the authoritative snapshot; speed is limited to 1×, 5× and 20×.
- Every command POST includes an `Idempotency-Key`. The client retries a lost response once with the same key.
- The event stream sends `after_seq` and `Last-Event-ID`; duplicate/older sequences are ignored, events from another run cannot mutate the active run, and `snapshot_required` triggers a fresh `GET /state` before the stream reopens.
- Replay permits play, pause and speed only; reset, injection and approvals are disabled.
- DeepSeek/Gemini badges require `source=llm` and the matching provider. Fallback and rule decisions are never labelled as live model responses.
- Map geometry comes exclusively from `GET /map/roads`. No tiles, CDN fonts or remote assets are used. The OSM attribution and simulated-data disclosure stay visible.
- Approvals appear only for `pending_approval` orders in interactive modes. Reject requires an inline confirmation.
- Metric values use the fields in `docs/09_METRICS.md`; missing values render as `—`, and an unavailable ETA is labelled **Infeasible** when the snapshot reports a held or infeasible route; otherwise it stays `—`.

## Proxy

`vite.config.ts` proxies the documented root paths to the FastAPI backend. Run the backend before starting Vite to avoid the explicit offline banner. The dashboard never claims backend integration when the API is unavailable.

## Tests

Vitest with jsdom covers pure reducers, event ordering/dedupe, snapshot recovery, run switching, the mode/command permission matrix, provenance badges, road keying and search, metric formatting, approval visibility and the API client's idempotency contract.
