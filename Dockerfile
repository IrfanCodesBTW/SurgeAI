FROM node:22-alpine AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim
LABEL org.opencontainers.image.title="Surge AI" \
      org.opencontainers.image.description="College flood-logistics demo with bounded multi-agent routing, approvals and recorded replay" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.source="https://github.com/IrfanCodesBTW/SurgeAI"
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_NO_CACHE=1 \
    APP_ENV=production \
    PORT=8000 \
    FRONTEND_DIST=/app/frontend/dist \
    DATABASE_PATH=/app/state/surgeai.sqlite \
    BOUND_GRAPH=true
WORKDIR /app
COPY README.md ./
COPY backend/pyproject.toml backend/uv.lock ./backend/
RUN cd backend && uv sync --locked --no-dev
COPY backend/app ./backend/app
COPY --from=frontend-build /build/frontend/dist ./frontend/dist
COPY data/graph ./data/graph
COPY data/weather/musi_hourly.json ./data/weather/musi_hourly.json
COPY data/replay ./data/replay
RUN useradd --system --uid 10001 --create-home --shell /usr/sbin/nologin appuser \
    && mkdir -p /app/state \
    && chown -R appuser:appuser /app/state
USER appuser
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD python3 -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ.get('PORT', '8000') + '/healthz', timeout=2)"
CMD ["sh", "-c", "cd backend && uv run --locked --no-sync uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
