.PHONY: setup setup-live dev test check data-check preflight demo record deploy deploy-down smoke reset-state e2e clean-check

setup:
	uv sync --project backend --locked
	npm --prefix frontend ci

setup-live:
	uv sync --project backend --locked --extra live

dev:
	@set -eu; \
	  uv run --project backend --locked --no-sync uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 & backend_pid=$$!; \
	  trap 'kill "$$backend_pid" 2>/dev/null || true' EXIT; \
	  trap 'exit 130' INT; trap 'exit 143' TERM; \
	  npm --prefix frontend run dev

test:
	cd backend && uv run --locked --no-sync pytest --cov=app --cov-report=term-missing --cov-fail-under=75
	npm --prefix frontend run test

clean-check:
	python3 scripts/clean_check.py

check: clean-check
	uv lock --project backend --check
	cd backend && uv run --locked --no-sync ruff check --no-cache app tests
	cd backend && uv run --locked --no-sync mypy
	$(MAKE) test
	npm --prefix frontend run build
	python3 scripts/check_bundle.py
	python3 scripts/check_contrast.py
	$(MAKE) data-check

data-clean-check:
	python3 scripts/clean_check.py

check: clean-check
	cd backend && uv run --locked --no-sync python -m app.tools.validate_data

preflight:
	cd backend && uv run --locked --extra live python -m app.llm.preflight

demo:
	@set -eu; \
	  uv run --project backend --locked --no-sync uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 & backend_pid=$$!; \
	  trap 'kill "$$backend_pid" 2>/dev/null || true' EXIT; \
	  trap 'exit 130' INT; trap 'exit 143' TERM; \
	  (sleep 2; command -v open >/dev/null && open http://127.0.0.1:5173 || true) & \
	  npm --prefix frontend run dev

record:
	cd backend && uv run --locked --no-sync python -m app.sim.record --scenario S2 --output ../data/replay/S2.jsonl

deploy:
	sh scripts/deploy-build.sh

deploy-down:
	docker compose down

smoke:
	BASE_URL=$${BASE_URL:-http://127.0.0.1:8000} sh scripts/smoke.sh

reset-state:
	rm -f data/surgeai.sqlite data/surgeai.sqlite-wal data/surgeai.sqlite-shm

e2e:
	npm --prefix frontend run e2e
