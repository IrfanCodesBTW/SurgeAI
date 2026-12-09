# Phase 8 verification

## Hardening exercised

- Provider success, timeout, invalid JSON, and two-attempt fallback paths are covered by injected narrator tests.
- Real Groq operation is primary; a real daily-token limit caused automatic Command Code secondary decisions without mislabeling them as fallback.
- A separate provider failure mode reaches deterministic fallback with `source=fallback` and no provider/model claim.
- Duplicate command keys replay the stored receipt; changed payloads with the same key return `IDEMPOTENCY_CONFLICT`.
- Duplicate bridge closure returns `ROAD_ALREADY_BLOCKED`.
- Approval and rejection are repeat-safe; terminal conflicts return `ORDER_NOT_PENDING`.
- SSE rejects malformed cursors, supports `Last-Event-ID`, deduplicates by sequence, and emits `snapshot_required` for run changes/gaps.
- Bound S2 route/replan/ETA checks pass against the real GraphML and manifest detour.
- Replay transcript schema, event count, and event hash are validated before replay starts.
- Credential scan found no API key in tracked files; `.env` remains ignored and mode 600.

## Gaps

- A physical network-disabled rehearsal and browser request audit for every offline path remain for the final venue check.
- Replay consumes validated snapshots and recorded event envelopes; no provider call or scenario recomputation is used.
- Direct Gemini preflight and a four-decision S2 trace passed; no separate browser screenshot of that mode was captured.
- Live provider quota/latency behavior is not injected in a controlled test beyond the observed real Groq limit fallback.
- A final 20× frame-pacing measurement was not recorded.
