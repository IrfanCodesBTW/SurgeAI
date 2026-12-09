# History findings

Read-only scan of all refs (`git rev-list --objects --all` + `git cat-file`).

## Large objects

| Size | Path | Note |
| ---: | --- | --- |
| 20.4 MB | `data/graph/hyderabad-musi.graphml` | Required runtime graph (kept) |
| 11.4 MB | `data/graph/roads.geojson` | Required map layer (kept) |
| 5.3 MB | `data/replay/S2.jsonl` | Required recording (two historical blobs; same file re-recorded) |
| 971 KB | `docs/screenshots/ui-live-1440x900.png` | UI evidence (kept) |
| 830 KB | `docs/audit/evidence/round2/axe-flood.json` | Audit evidence (kept) |

No object outside the runtime data and evidence is above 800 KB.

## Secrets

- Tracked working tree: clean for `gsk_`, `AIza`, and `sk-` patterns.
- Full history (`git log -p --all`, excluding data): **0 matches**.
- `.env`, `*.sqlite` and `data-state/` are ignored and were never tracked.

## Recommendation

No history rewrite is needed. If repository clone size matters later, `git filter-repo` to drop the older duplicate replay blob is possible, but it would rewrite history and is left as a human decision:

```sh
# HUMAN STEP — only with explicit approval
git filter-repo --path data/replay/S2.jsonl --invert-paths
```

Do **not** rewrite history just to shrink 5 MB.
