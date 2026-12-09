"""SQLite state, command receipts, and durable event journal."""

from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Iterator
from uuid import UUID, uuid4

from app.models.domain import Decision
from app.models.events import EventEnvelope
from app.runtime.state import WorldState

SCHEMA = """
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS app_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
    run_id TEXT PRIMARY KEY,
    scenario_id TEXT NOT NULL,
    mode TEXT NOT NULL,
    seed INTEGER NOT NULL,
    graph_id TEXT NOT NULL,
    sim_time_ms INTEGER NOT NULL,
    speed INTEGER NOT NULL,
    status TEXT NOT NULL,
    last_seq INTEGER NOT NULL,
    state_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL UNIQUE,
    run_id TEXT NOT NULL,
    sim_time_ms INTEGER NOT NULL,
    type TEXT NOT NULL,
    schema_version INTEGER NOT NULL,
    payload TEXT NOT NULL,
    causation_id TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_run_seq ON events(run_id, seq);

CREATE TABLE IF NOT EXISTS commands (
    scope TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    body_sha256 TEXT NOT NULL,
    status INTEGER NOT NULL,
    response_json TEXT NOT NULL,
    accepted_seq INTEGER NOT NULL,
    event_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (scope, idempotency_key)
);

CREATE TABLE IF NOT EXISTS decisions (
    run_id TEXT NOT NULL,
    decision_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    sim_time_ms INTEGER NOT NULL,
    agent TEXT NOT NULL,
    action TEXT NOT NULL,
    source TEXT NOT NULL,
    provider TEXT,
    model_id TEXT,
    payload_json TEXT NOT NULL,
    PRIMARY KEY (run_id, decision_id)
);
CREATE INDEX IF NOT EXISTS idx_decisions_run_seq ON decisions(run_id, seq);
"""


class Store:
    def __init__(self, path: Path | str) -> None:
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        with self.connect() as connection:
            connection.executescript(SCHEMA)

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys=ON")
        try:
            yield connection
        finally:
            connection.close()

    @contextmanager
    def locked(self) -> Iterator[None]:
        with self._lock:
            yield

    def get_active_run_id(self) -> str | None:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT value FROM app_state WHERE key = 'active_run_id'"
            ).fetchone()
        return str(row["value"]) if row else None

    def _set_active_run(self, connection: sqlite3.Connection, run_id: str) -> None:
        connection.execute(
            "INSERT INTO app_state(key, value) VALUES('active_run_id', ?) "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (run_id,),
        )

    def save_new_state(self, state: WorldState) -> None:
        with self._lock, self.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            try:
                now = datetime.now(UTC).isoformat()
                payload = state.model_dump_json()
                connection.execute(
                    "INSERT INTO runs(run_id, scenario_id, mode, seed, graph_id, sim_time_ms, "
                    "speed, status, last_seq, state_json, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                    (
                        state.run_id,
                        state.run.scenario_id,
                        state.mode,
                        state.run.seed,
                        state.run.graph_id,
                        state.sim_time_ms,
                        int(state.speed),
                        state.status,
                        state.run.last_seq,
                        payload,
                        now,
                    ),
                )
                self._set_active_run(connection, state.run_id)
                connection.commit()
            except Exception:
                connection.rollback()
                raise

    def load_state(self, run_id: str | None = None) -> WorldState | None:
        target = run_id or self.get_active_run_id()
        if not target:
            return None
        with self.connect() as connection:
            row = connection.execute(
                "SELECT state_json FROM runs WHERE run_id = ?", (target,)
            ).fetchone()
        return WorldState.model_validate_json(row["state_json"]) if row else None

    def append(
        self,
        state: WorldState,
        pending: list[dict[str, Any]],
        decisions: list[Decision] | None = None,
    ) -> list[EventEnvelope]:
        """Commit state, decisions and pending events in one transaction."""

        with self._lock, self.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            try:
                now = datetime.now(UTC).isoformat()
                envelopes: list[EventEnvelope] = []
                for item in pending:
                    event_id = str(uuid4())
                    cursor = connection.execute(
                        "INSERT INTO events(event_id, run_id, sim_time_ms, type, schema_version, "
                        "payload, causation_id, created_at) VALUES(?,?,?,?,?,?,?,?)",
                        (
                            event_id,
                            state.run_id,
                            state.sim_time_ms,
                            item["type"],
                            1,
                            json.dumps(item["payload"], separators=(",", ":")),
                            item.get("causation_id"),
                            now,
                        ),
                    )
                    seq = int(cursor.lastrowid or 0)
                    envelope = EventEnvelope(
                        event_id=UUID(event_id),
                        seq=seq,
                        run_id=UUID(state.run_id),
                        sim_time_ms=state.sim_time_ms,
                        type=item["type"],
                        payload=item["payload"],
                        causation_id=(
                            UUID(item["causation_id"]) if item.get("causation_id") else None
                        ),
                    )
                    envelopes.append(envelope)
                if decisions:
                    decision_seq = {
                        item["payload"]["decision_id"]: envelope.seq
                        for item, envelope in zip(pending, envelopes, strict=False)
                        if item["type"] == "DecisionRecorded"
                    }
                    for decision in decisions:
                        decision_sequence = decision_seq.get(decision.decision_id)
                        if decision_sequence is None:
                            continue
                        decision.seq = decision_sequence
                        connection.execute(
                            "INSERT OR REPLACE INTO decisions(run_id, decision_id, seq, "
                            "sim_time_ms, agent, action, source, provider, model_id, "
                            "payload_json) VALUES(?,?,?,?,?,?,?,?,?,?)",
                            (
                                state.run_id,
                                decision.decision_id,
                                decision_sequence,
                                decision.sim_time_ms,
                                decision.agent,
                                decision.action,
                                decision.source,
                                decision.provider,
                                decision.model_id,
                                json.dumps(decision.model_dump(mode="json"), separators=(",", ":")),
                            ),
                        )
                if envelopes:
                    state.run.last_seq = envelopes[-1].seq
                connection.execute(
                    "UPDATE runs SET sim_time_ms=?, speed=?, status=?, last_seq=?, state_json=? "
                    "WHERE run_id=?",
                    (
                        state.sim_time_ms,
                        int(state.speed),
                        state.status,
                        state.run.last_seq,
                        state.model_dump_json(),
                        state.run_id,
                    ),
                )
                connection.commit()
                return envelopes
            except Exception:
                connection.rollback()
                raise

    def list_events(self, run_id: str, after_seq: int = 0, limit: int = 1000) -> list[EventEnvelope]:
        with self.connect() as connection:
            rows = connection.execute(
                "SELECT * FROM events WHERE run_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?",
                (run_id, after_seq, limit),
            ).fetchall()
        return [
            EventEnvelope(
                event_id=UUID(row["event_id"]),
                seq=int(row["seq"]),
                run_id=UUID(row["run_id"]),
                sim_time_ms=int(row["sim_time_ms"]),
                type=row["type"],
                schema_version=1,
                payload=json.loads(row["payload"]),
                causation_id=UUID(row["causation_id"]) if row["causation_id"] else None,
            )
            for row in rows
        ]

    def decision_rows(self, run_id: str, after_seq: int, limit: int) -> list[dict[str, Any]]:
        with self.connect() as connection:
            rows = connection.execute(
                "SELECT payload_json, seq FROM decisions WHERE run_id=? AND seq>? "
                "ORDER BY seq ASC LIMIT ?",
                (run_id, after_seq, limit),
            ).fetchall()
        items: list[dict[str, Any]] = []
        for row in rows:
            payload = json.loads(row["payload_json"])
            payload["seq"] = int(row["seq"])
            items.append(payload)
        return items

    def get_receipt(self, scope: str, key: str) -> dict[str, Any] | None:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM commands WHERE scope=? AND idempotency_key=?", (scope, key)
            ).fetchone()
        if not row:
            return None
        return {
            "method": row["method"],
            "path": row["path"],
            "body_sha256": row["body_sha256"],
            "status": int(row["status"]),
            "response": json.loads(row["response_json"]),
        }

    def save_receipt(
        self,
        *,
        scope: str,
        key: str,
        method: str,
        path: str,
        body_sha256: str,
        status: int,
        response: dict[str, Any],
        accepted_seq: int,
        event_id: str,
    ) -> None:
        with self.connect() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO commands(scope, idempotency_key, method, path, "
                "body_sha256, status, response_json, accepted_seq, event_id, created_at) "
                "VALUES(?,?,?,?,?,?,?,?,?,?)",
                (
                    scope,
                    key,
                    method,
                    path,
                    body_sha256,
                    status,
                    json.dumps(response, separators=(",", ":")),
                    accepted_seq,
                    event_id,
                    datetime.now(UTC).isoformat(),
                ),
            )
