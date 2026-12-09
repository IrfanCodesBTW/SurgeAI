"""Server-sent event forwarding over the durable journal cursor."""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator

from fastapi import Request

from app.db.store import Store


async def event_stream(
    request: Request,
    store: Store,
    run_id: str,
    after_seq: int,
    last_event_id: str | None,
) -> AsyncIterator[str]:
    cursor = after_seq
    if last_event_id:
        try:
            cursor = int(last_event_id)
        except ValueError:
            yield 'event: snapshot_required\ndata: {"reason":"gap"}\n\n'
            return

    active = store.get_active_run_id()
    if active != run_id:
        yield 'event: snapshot_required\ndata: {"reason":"run_changed"}\n\n'
        return

    envelope_rows = store.list_events(run_id, cursor, limit=1)
    if not envelope_rows and cursor > 0:
        latest = store.list_events(run_id, 0, limit=100_000)
        max_seq = latest[-1].seq if latest else 0
        if cursor > max_seq:
            yield 'event: snapshot_required\ndata: {"reason":"gap"}\n\n'
            return

    last_heartbeat = time.monotonic()
    while True:
        if await request.is_disconnected():
            return
        if store.get_active_run_id() != run_id:
            yield 'event: snapshot_required\ndata: {"reason":"run_changed"}\n\n'
            return
        events = store.list_events(run_id, cursor, limit=500)
        for event in events:
            cursor = event.seq
            yield f"id: {event.seq}\ndata: {event.model_dump_json()}\n\n"
        if events:
            last_heartbeat = time.monotonic()
        elif time.monotonic() - last_heartbeat >= 15:
            yield ": heartbeat\n\n"
            last_heartbeat = time.monotonic()
        await asyncio.sleep(0.15)
