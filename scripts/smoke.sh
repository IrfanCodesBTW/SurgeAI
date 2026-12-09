#!/bin/sh
set -eu

# Smoke test for a running Surge AI service.
#   BASE_URL=http://127.0.0.1:8000 scripts/smoke.sh
#   BASE_URL=https://<cloud-run-url> scripts/smoke.sh
# Exits non-zero on the first failed assertion.

BASE_URL="${BASE_URL:-http://127.0.0.1:8000}"
export BASE_URL
exec python3 "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)/smoke.py"
