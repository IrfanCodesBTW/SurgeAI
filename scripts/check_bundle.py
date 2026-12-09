"""Fail if the production frontend ships an oversized chunk or dead axe asset."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "frontend" / "dist"
MAX_CHUNK_BYTES = 350_000


def main() -> int:
    assets = DIST / "assets"
    if not assets.is_dir():
        print("bundle check: frontend/dist/assets is missing; run npm run build")
        return 1
    chunks = sorted(assets.glob("*.js"))
    if not chunks:
        print("bundle check: no JavaScript chunks found")
        return 1
    failures: list[str] = []
    for chunk in chunks:
        size = chunk.stat().st_size
        print(f"{chunk.name}: {size} bytes")
        if size > MAX_CHUNK_BYTES:
            failures.append(f"{chunk.name} is {size} bytes, above {MAX_CHUNK_BYTES}")
    if (DIST / "axe.min.js").exists():
        failures.append("dist/axe.min.js is present but must not ship")
    for failure in failures:
        print(f"bundle check failed: {failure}")
    if not failures:
        print(f"bundle check passed: {len(chunks)} chunk(s), max {MAX_CHUNK_BYTES} bytes")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
