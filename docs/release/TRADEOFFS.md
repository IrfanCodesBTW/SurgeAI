# Trade-offs

- **SQLite instead of a database server.** Required by the brief and keeps the demo zero-dependency, but it is single-writer and ephemeral on Cloud Run. The deployment uses one instance and documents state resets.
- **Static GitHub Pages demo.** Not implemented. The dashboard's map, state and SSE all depend on the FastAPI service; a Pages build would require a second, fake backend. The recorded replay still needs the API to import snapshots and events.
- **Leaflet canvas vs vector/SVG.** Canvas keeps 47k edges usable; it cannot render SVG hatch patterns, so hazards use dashed outlines, low-opacity fills, labels and a pulse instead of cross-hatching.
- **No water/park polygons.** The bundled `roads.geojson` contains only road lines; adding decorative geography would invent data.
- **Bundled fonts.** Two variable woff2 files (~58 KB total) are committed so the dashboard works offline and has no CDN dependency.
- **Security headers vs dev tooling.** The CSP allows inline styles because Leaflet sets element styles; scripts stay `'self'`. Vite dev runs on a separate origin and is not covered by the production policy.
- **Replay imports recorded events rather than storing frozen HTTP transcripts.** It restores the recorded snapshots and replays the event envelopes at the playback clock, which is deterministic and provider-free without duplicating the transport layer.
