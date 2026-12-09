import asyncio
from typing import Any

from app.api.stream import event_stream


class _Request:
    async def is_disconnected(self) -> bool:
        return False


class _Store:
    def __init__(self, active: str) -> None:
        self.active = active

    def get_active_run_id(self) -> str:
        return self.active

    def list_events(self, run_id: str, after_seq: int = 0, limit: int = 1000) -> list[Any]:
        return []


def _first_chunk(run_id: str, last_event_id: str | None, active: str | None = None) -> str:
    async def read() -> str:
        stream = event_stream(
            _Request(),  # type: ignore[arg-type]
            _Store(active or run_id),  # type: ignore[arg-type]
            run_id,
            0,
            last_event_id,
        )
        return await anext(stream)

    return asyncio.run(read())


def test_gap_cursor_requests_a_snapshot() -> None:
    chunk = _first_chunk("run-1", "5")
    assert "snapshot_required" in chunk
    assert '"reason":"gap"' in chunk


def test_changed_active_run_requests_a_snapshot() -> None:
    chunk = _first_chunk("run-1", None, active="run-2")
    assert "snapshot_required" in chunk
    assert '"reason":"run_changed"' in chunk


def test_invalid_last_event_id_requests_a_snapshot() -> None:
    chunk = _first_chunk("run-1", "not-a-number")
    assert "snapshot_required" in chunk
    assert '"reason":"gap"' in chunk
