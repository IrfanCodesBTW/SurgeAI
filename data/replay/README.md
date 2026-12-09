# Recorded replay

`S2.jsonl` is a committed deterministic transcript of the bound S2 scenario. It contains:

- a versioned header with scenario, graph ID/hash, seed, and the initial state snapshot;
- one committed event envelope per line;
- per-tick state snapshots used as the replay projection;
- an end record with the event count, canonical event hash, snapshot count, and final-state hash.

The file is produced with `make record` and validated by the API before `replay` mode starts. Replay creates a fresh transport run, imports only the recorded event batches due at the playback clock, restores the matching recorded snapshot, permits play/pause/speed only, and rejects incident or approval mutations. The dashboard labels the mode as recorded and makes no provider calls.

The transcript is simulation evidence, not a claim about live road conditions.
