"""FastAPI application and local simulation lifespan."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import make_router
from app.config import Settings
from app.db.store import Store
from app.runtime.engine import Engine
from app.runtime.errors import ApiError
from app.runtime.worker import SimulationWorker


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    store = Store(settings.database_path)
    engine = Engine(settings, store)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        worker = SimulationWorker(app.state.engine)
        app.state.worker = worker
        worker.start()
        try:
            yield
        finally:
            worker.stop()
            worker.join(timeout=2)

    app = FastAPI(title="ReliefSwarm", version="0.2.0", lifespan=lifespan)
    app.state.store = store
    app.state.engine = engine
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://127.0.0.1:5173", "http://localhost:5173"],
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Idempotency-Key", "Last-Event-ID"],
    )

    @app.exception_handler(ApiError)
    async def api_error(_: Request, error: ApiError) -> JSONResponse:
        return JSONResponse(error.envelope(), status_code=error.status)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
        details: list[dict[str, Any]] = []
        for item in error.errors():
            details.append(
                {
                    "loc": [str(part) for part in item.get("loc", ())],
                    "msg": item.get("msg", "invalid value"),
                    "type": item.get("type", "value_error"),
                }
            )
        return JSONResponse(
            {
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "The request body or query parameters are invalid.",
                    "details": {"errors": details},
                }
            },
            status_code=422,
        )

    @app.exception_handler(404)
    async def not_found(_: Request, __: Exception) -> JSONResponse:
        return JSONResponse(
            {"error": {"code": "NOT_FOUND", "message": "Resource not found.", "details": {}}},
            status_code=404,
        )

    app.include_router(make_router(engine, store))
    frontend_dist = Path(
        settings.frontend_dist
        if settings.frontend_dist is not None
        else Path(__file__).resolve().parents[2] / "frontend" / "dist"
    )
    if frontend_dist.is_dir():
        app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")
    return app


app = create_app()
