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

from app.api.limits import ConnectionLimiter, RateLimiter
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

    production = settings.production
    app = FastAPI(
        title="Surge AI",
        version="0.2.0",
        lifespan=lifespan,
        docs_url=None if production else "/docs",
        redoc_url=None if production else "/redoc",
        openapi_url=None if production else "/openapi.json",
    )
    app.state.store = store
    app.state.engine = engine
    rate_limiter = RateLimiter(settings.rate_limit_per_minute)
    sse_limiter = ConnectionLimiter(settings.max_sse_connections)
    app.state.rate_limiter = rate_limiter
    app.state.sse_limiter = sse_limiter
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_origin_regex=settings.cors_origin_regex,
        allow_methods=["GET", "POST"],
        allow_headers=[
            "Accept",
            "Cache-Control",
            "Content-Type",
            "Idempotency-Key",
            "Last-Event-ID",
        ],
    )

    @app.middleware("http")
    async def production_headers(request: Request, call_next: Any) -> Any:
        length = request.headers.get("content-length")
        if length is not None:
            try:
                too_large = int(length) > settings.max_request_bytes
            except ValueError:
                too_large = True
            if too_large:
                return JSONResponse(
                    {
                        "error": {
                            "code": "REQUEST_TOO_LARGE",
                            "message": "Request body exceeds the configured limit.",
                            "details": {"max_bytes": settings.max_request_bytes},
                        }
                    },
                    status_code=413,
                )
        if request.method == "POST":
            client = request.client.host if request.client else "unknown"
            if not rate_limiter.allow(client):
                return JSONResponse(
                    {
                        "error": {
                            "code": "RATE_LIMITED",
                            "message": "Too many commands; retry after the window.",
                            "details": {},
                        }
                    },
                    status_code=429,
                    headers={"Retry-After": str(rate_limiter.retry_after_seconds(client))},
                )
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
        )
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data: blob:; "
            "style-src 'self' 'unsafe-inline'; script-src 'self'; "
            "connect-src 'self'; font-src 'self'; worker-src 'self' blob:; "
            "frame-ancestors 'none'; base-uri 'self'",
        )
        path = request.url.path
        if path.startswith("/assets/"):
            response.headers.setdefault(
                "Cache-Control", "public, max-age=31536000, immutable"
            )
        elif path == "/" or path.endswith(".html"):
            response.headers.setdefault("Cache-Control", "no-cache")
        return response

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

    app.include_router(make_router(engine, store, sse_limiter))
    frontend_dist = Path(
        settings.frontend_dist
        if settings.frontend_dist is not None
        else Path(__file__).resolve().parents[2] / "frontend" / "dist"
    )
    if frontend_dist.is_dir():
        app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")
    return app


app = create_app()
