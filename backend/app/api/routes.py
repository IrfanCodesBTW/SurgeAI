"""FastAPI commands, snapshots, decisions, metrics, and map assets."""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import AsyncIterator
from typing import Annotated, Any, Callable

from fastapi import APIRouter, Header, Path, Query, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse

from app.api.limits import ConnectionLimiter
from app.api.stream import event_stream
from app.config import PROJECT_ROOT
from app.db.store import Store
from app.models.commands import (
    BreakdownCommand,
    DecisionCommand,
    DemandCommand,
    FloodRoadCommand,
    RepairCommand,
    RoadCommand,
    RunCommand,
    ScenarioStartCommand,
    SpeedCommand,
    StockoutCommand,
)
from app.runtime.engine import ActionResult, Engine
from app.runtime.errors import ApiError


def _fingerprint(method: str, path: str, body: dict[str, Any]) -> str:
    canonical = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(f"{method}\n{path}\n{canonical}".encode()).hexdigest()


IDEMPOTENCY_PATTERN = re.compile(r"^[A-Za-z0-9._:-]+$")


def make_router(
    engine: Engine, store: Store, sse_limiter: ConnectionLimiter | None = None
) -> APIRouter:
    router = APIRouter()

    def run_command(
        *,
        scope: str,
        key: str | None,
        method: str,
        path: str,
        body: dict[str, Any],
        action: Callable[[], ActionResult],
        status: int = 200,
    ) -> JSONResponse:
        if not key:
            raise ApiError(
                "MISSING_IDEMPOTENCY_KEY",
                "Every command requires an Idempotency-Key header.",
                status=400,
            )
        if (
            len(key) > engine.settings.max_idempotency_key_length
            or IDEMPOTENCY_PATTERN.fullmatch(key) is None
        ):
            raise ApiError(
                "INVALID_IDEMPOTENCY_KEY",
                "Idempotency-Key must be at most 128 URL-safe characters.",
                status=400,
            )
        digest = _fingerprint(method, path, body)
        with store.locked():
            existing = store.get_receipt(scope, key)
            if existing is not None:
                if existing["body_sha256"] != digest:
                    raise ApiError(
                        "IDEMPOTENCY_CONFLICT",
                        "This Idempotency-Key was used for a different request.",
                    )
                return JSONResponse(existing["response"], status_code=existing["status"])
            result = action()
            response = result.receipt.model_dump(mode="json")
            store.save_receipt(
                scope=scope,
                key=key,
                method=method,
                path=path,
                body_sha256=digest,
                status=status,
                response=response,
                accepted_seq=result.receipt.accepted_seq,
                event_id=result.receipt.event_id,
            )
            return JSONResponse(response, status_code=status)

    @router.get("/healthz")
    @router.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "surgeai"}

    @router.get("/readyz")
    def readyz() -> dict[str, Any]:
        try:
            with store.connect() as connection:
                connection.execute("SELECT 1").fetchone()
        except Exception as error:  # pragma: no cover - defensive readiness path
            raise ApiError(
                "NOT_READY", "The state database is not reachable.", status=503
            ) from error
        modes = engine.available_modes()
        if not modes:
            raise ApiError("NOT_READY", "No run mode is available.", status=503)
        return {
            "status": "ready",
            "service": "surgeai",
            "database": "ok",
            "modes": modes,
            "bound_graph": engine.settings.bound_graph,
        }

    @router.get("/state")
    def state() -> dict[str, Any]:
        return engine.snapshot_projection(engine.get_state())

    @router.get("/decisions")
    def decisions(
        run_id: str,
        after_seq: int = Query(default=0, ge=0),
        limit: int = Query(default=50, ge=1, le=200),
    ) -> dict[str, Any]:
        state = engine.get_state(run_id)
        if state is None:
            raise ApiError("UNKNOWN_RUN", "Run not found.", status=404)
        if state.mode == "replay":
            items = [
                decision.model_dump(mode="json")
                for decision in sorted(state.decisions, key=lambda item: item.seq)
                if decision.seq > after_seq
            ][:limit]
        else:
            items = store.decision_rows(run_id, after_seq, limit)
        return {
            "run_id": run_id,
            "items": items,
            "next_after_seq": items[-1]["seq"] if items else None,
        }

    @router.get("/metrics")
    def metrics(run_id: str) -> dict[str, Any]:
        return engine.metrics_payload(run_id)

    @router.get("/stream")
    async def stream(
        request: Request,
        run_id: str,
        after_seq: int = Query(default=0, ge=0),
        last_event_id: str | None = Header(default=None, alias="Last-Event-ID"),
    ) -> StreamingResponse:
        if last_event_id is not None:
            try:
                if int(last_event_id) < 0:
                    raise ValueError
            except ValueError as error:
                raise ApiError(
                    "INVALID_CURSOR", "Last-Event-ID must be a nonnegative integer.", status=400
                ) from error
        if sse_limiter is not None and not sse_limiter.try_acquire():
            raise ApiError(
                "TOO_MANY_STREAMS",
                "Too many concurrent event streams on this instance.",
                status=503,
            )

        async def limited_stream() -> AsyncIterator[str]:
            try:
                async for chunk in event_stream(
                    request, store, run_id, after_seq, last_event_id
                ):
                    yield chunk
            finally:
                if sse_limiter is not None:
                    sse_limiter.release()

        return StreamingResponse(
            limited_stream(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )

    @router.get("/map/roads")
    def map_roads() -> FileResponse:
        path = PROJECT_ROOT / "data/graph/roads.geojson"
        if not path.is_file():
            raise ApiError("MAP_UNAVAILABLE", "Local road geometry is missing.", status=503)
        return FileResponse(
            path,
            media_type="application/geo+json",
            headers={"Cache-Control": "public, max-age=3600"},
        )

    @router.post("/scenarios/{name}/start")
    def start_scenario(
        name: Annotated[str, Path(min_length=1, max_length=32)],
        payload: ScenarioStartCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope="global",
            key=key,
            method="POST",
            path=f"/scenarios/{name}/start",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.start(name, payload),
        )

    @router.post("/sim/play")
    def play(
        payload: RunCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path="/sim/play",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.play(payload),
        )

    @router.post("/sim/pause")
    def pause(
        payload: RunCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path="/sim/pause",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.pause(payload),
        )

    @router.post("/sim/speed")
    def speed(
        payload: SpeedCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path="/sim/speed",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.speed(payload),
        )

    @router.post("/sim/reset")
    def reset(
        payload: RunCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path="/sim/reset",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.reset(payload),
        )

    @router.post("/events/flood-road")
    def flood(
        payload: FloodRoadCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path="/events/flood-road",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.flood(payload),
            status=202,
        )

    @router.post("/events/supplier-stockout")
    def stockout(
        payload: StockoutCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path="/events/supplier-stockout",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.stockout(payload),
            status=202,
        )

    @router.post("/events/vehicle-breakdown")
    def breakdown(
        payload: BreakdownCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path="/events/vehicle-breakdown",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.breakdown(payload),
            status=202,
        )

    @router.post("/events/vehicle-repair")
    def repair(
        payload: RepairCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path="/events/vehicle-repair",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.repair(payload),
            status=202,
        )

    @router.post("/events/new-demand")
    def new_demand(
        payload: DemandCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path="/events/new-demand",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.new_demand(payload),
            status=202,
        )

    @router.post("/events/road-clear")
    def road_clear(
        payload: RoadCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path="/events/road-clear",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.road_clear(payload),
            status=202,
        )

    @router.post("/orders/{order_id}/approve")
    def approve(
        order_id: Annotated[str, Path(min_length=1, max_length=64)],
        payload: DecisionCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path=f"/orders/{order_id}/approve",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.approve_order(payload.run_id, order_id),
        )

    @router.post("/orders/{order_id}/reject")
    def reject(
        order_id: Annotated[str, Path(min_length=1, max_length=64)],
        payload: DecisionCommand,
        key: str | None = Header(default=None, alias="Idempotency-Key"),
    ) -> JSONResponse:
        return run_command(
            scope=payload.run_id,
            key=key,
            method="POST",
            path=f"/orders/{order_id}/reject",
            body=payload.model_dump(mode="json"),
            action=lambda: engine.reject_order(payload.run_id, order_id),
        )

    return router
