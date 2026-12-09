"""Validate and load immutable JSONL recordings."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any


def canonical_hash(value: Any) -> str:
    encoded = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(encoded.encode()).hexdigest()


def validate_recording(path: Path) -> dict[str, Any]:
    if not path.is_file():
        raise ValueError("replay artifact is missing")
    lines = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    if not lines or lines[0].get("kind") != "header":
        raise ValueError("replay header is missing")
    if lines[-1].get("kind") != "end":
        raise ValueError("replay footer is missing")
    header, footer = lines[0], lines[-1]
    events = [line["event"] for line in lines[1:-1] if line.get("kind") == "event"]
    snapshots = {
        int(line["sim_time_ms"]): line["state"]
        for line in lines[1:-1]
        if line.get("kind") == "snapshot"
    }
    if footer.get("event_count") != len(events):
        raise ValueError("replay event count does not match")
    if footer.get("events_sha256") != canonical_hash(events):
        raise ValueError("replay event hash does not match")
    if footer.get("snapshot_count") is not None and footer["snapshot_count"] != len(snapshots):
        raise ValueError("replay snapshot count does not match")
    if header.get("schema_version") != 1:
        raise ValueError("unsupported replay schema")
    return {
        "header": header,
        "events": events,
        "snapshots": snapshots,
        "footer": footer,
    }
