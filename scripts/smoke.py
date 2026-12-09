"""End-to-end smoke test for a running Surge AI service (stdlib only)."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid

BASE = os.environ.get("BASE_URL", "http://127.0.0.1:8000").rstrip("/")
TIMEOUT = 15


def request(
    method: str, path: str, body: dict[str, object] | None = None
) -> tuple[int, dict[str, object]]:
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"}
    if method == "POST":
        headers["Idempotency-Key"] = str(uuid.uuid4())
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        return error.code, {}


def get(path: str) -> dict[str, object]:
    status, body = request("GET", path)
    assert status == 200, f"GET {path} returned {status}: {body}"
    return body


def wait_ready() -> None:
    for _ in range(60):
        try:
            if request("GET", "/readyz")[0] == 200:
                return
        except OSError:
            pass
        time.sleep(1)
    raise SystemExit(f"FAIL readiness: {BASE}/readyz never became ready")


def main() -> None:
    wait_ready()
    print(f"PASS readyz {BASE}/readyz")

    with urllib.request.urlopen(BASE + "/", timeout=TIMEOUT) as response:
        html = response.read().decode()
        assert response.status == 200 and 'id="root"' in html, "FAIL index shell"
    print("PASS index served")

    state = get("/state")
    assert state.get("schema_version") == 1, "FAIL state schema"
    print("PASS state schema")

    status, started = request(
        "POST", "/scenarios/S2/start", {"mode": "offline_sim", "seed": 73}
    )
    assert status == 200 and started.get("run_id"), f"FAIL start: {started}"
    run_id = str(started["run_id"])
    print(f"PASS start S2 offline_sim run={run_id}")

    status, _ = request(
        "POST",
        "/events/flood-road",
        {"run_id": run_id, "edge": [306599570, 3158827778, 0]},
    )
    assert status in (200, 202), f"FAIL flood returned {status}"
    request("POST", "/sim/play", {"run_id": run_id})

    hazard = False
    for _ in range(12):
        time.sleep(1)
        snapshot = get(f"/state?run_id={run_id}")
        if snapshot.get("hazards") and snapshot.get("routes"):
            hazard = True
            break
    assert hazard, "FAIL flood did not create a hazard and route"
    assert snapshot.get("mode") == "offline_sim", "FAIL mode changed"
    print("PASS flood created a hazard and an active route")

    decisions = get(f"/decisions?run_id={run_id}&after_seq=0&limit=50")
    items = decisions.get("items") or []
    assert items, "FAIL no decisions recorded"
    print(f"PASS decisions recorded: {len(items)}")

    stream = urllib.request.urlopen(
        urllib.request.Request(
            BASE + f"/stream?run_id={run_id}&after_seq=0",
            headers={"Accept": "text/event-stream"},
        ),
        timeout=TIMEOUT,
    )
    line = stream.readline().decode().strip()
    stream.close()
    assert line.startswith("data:") or line.startswith("id:"), f"FAIL SSE first line: {line}"
    print("PASS SSE stream emitted an event")

    status, replay = request(
        "POST", "/scenarios/S2/start", {"mode": "replay", "seed": 73}
    )
    assert status == 200 and replay.get("run_id"), f"FAIL replay start: {replay}"
    replay_id = str(replay["run_id"])
    request("POST", "/sim/play", {"run_id": replay_id})
    time.sleep(4)
    metrics = get(f"/metrics?run_id={replay_id}").get("current") or {}
    assert metrics.get("llm_attempts") == 0, "FAIL replay called a provider"
    print("PASS replay is provider-free")

    status, _ = request(
        "POST",
        "/events/flood-road",
        {"run_id": replay_id, "edge": [306599570, 3158827778, 0]},
    )
    assert status == 409, f"FAIL replay accepted a mutation: {status}"
    print("PASS replay rejects mutations with 409")

    container = os.environ.get("CONTAINER")
    if container:
        uid = subprocess.run(
            ["docker", "exec", container, "id", "-u"],
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
        assert uid != "0", f"FAIL container runs as root (uid={uid})"
        print(f"PASS container runs as uid {uid}")

    print("SMOKE PASS")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(1) from error
