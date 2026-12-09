.PHONY: setup dev test check data-check preflight demo record

setup:
	uv sync --project backend --locked --extra live
	npm --prefix frontend ci

dev:
	@set -eu; \
	  uv run --project backend --locked --no-sync uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 & backend_pid=$$!; \
	  trap 'kill "$$backend_pid" 2>/dev/null || true' EXIT; \
	  trap 'exit 130' INT; trap 'exit 143' TERM; \
	  npm --prefix frontend run dev

test:
	cd backend && uv run --locked --no-sync pytest
	npm --prefix frontend run test

check:
	cd backend && uv run --locked --no-sync ruff check --no-cache app tests
	cd backend && uv run --locked --no-sync mypy
	$(MAKE) test
	npm --prefix frontend run build
	$(MAKE) data-check

data-check:
	cd backend && uv run --locked --no-sync python -m app.tools.validate_data

preflight:
	cd backend && uv run --locked --extra live python -m app.llm.preflight

demo:
	@printf '%s\n' 'Runtime demo target is wired in Phase 5; use make dev for now.'
	@exit 2

record:
	@printf '%s\n' 'Replay recording is wired in Phase 3.'
	@exit 2
