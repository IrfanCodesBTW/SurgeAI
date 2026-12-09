#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

make setup
make check

docker compose build
docker compose up -d
printf '\nReliefSwarm deployment build started: http://127.0.0.1:8000\n'
printf 'Logs: docker compose logs -f reliefswarm\n'
