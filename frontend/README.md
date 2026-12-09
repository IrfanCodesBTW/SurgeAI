# ReliefSwarm dashboard (frontend scaffold)

Phase 1 shell only. It confirms the Vite/React/TypeScript toolchain, quality
commands, and local API proxy. It does not include the map, simulation, agent
feed, orders, approvals, or provider configuration.

## Requirements

- Node.js 22.12 or newer
- npm

## Commands

```sh
npm ci
npm run check
npm run build
npm run dev
```

- `npm run check` runs `tsc --noEmit` and the Vitest smoke test.
- `npm run build` type-checks and writes the production build to `dist/`.
- `npm run dev` serves `http://127.0.0.1:5173` on loopback only.

## Development proxy

Vite forwards `/healthz` and `/api` to `http://127.0.0.1:8000`, where the
FastAPI backend is expected to run. No backend is bundled or started here.

Tailwind, Leaflet, and map data belong to Phase 6 and are intentionally absent.
