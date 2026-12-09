#!/usr/bin/env python3
"""Fail if the repository re-clutters: junk, secrets, or oversized tracked files."""

from __future__ import annotations

import fnmatch
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ALLOWLIST = ROOT / "docs/cleanup/large-file-allowlist.txt"
MAX_BYTES = 1_000_000

FORBIDDEN = (
    ".env",
    "*.sqlite",
    "*.sqlite-wal",
    "*.sqlite-shm",
    "*.pyc",
    "*.pyo",
    ".DS_Store",
    "*.log",
    "coverage.xml",
    ".coverage",
)

FORBIDDEN_PARTS = (
    "node_modules/",
    "frontend/dist/",
    "__pycache__/",
    ".pytest_cache/",
    ".ruff_cache/",
    ".mypy_cache/",
)

ROOT_DIRS = {
    "backend",
    "frontend",
    "data",
    "docs",
    "scripts",
    ".github",
    ".git",
    "node_modules",
    "data-state",
}

ROOT_FILES = {
    "AGENTS.md",
    "CHANGELOG.md",
    "CODE_OF_CONDUCT.md",
    "CONTRIBUTING.md",
    "Dockerfile",
    "LICENSE",
    "Makefile",
    "README.md",
    "SECURITY.md",
    "docker-compose.yml",
    "render.yaml",
    "vercel.json",
}


def tracked() -> list[str]:
    raw = subprocess.check_output(
        ["git", "ls-files", "-z"], cwd=ROOT, text=True
    )
    return [item for item in raw.split("\0") if item]


def allowlist() -> list[str]:
    if not ALLOWLIST.is_file():
        return []
    lines = ALLOWLIST.read_text().splitlines()
    return [line.strip() for line in lines if line.strip() and not line.startswith("#")]


def main() -> int:
    errors: list[str] = []
    files = tracked()
    allowed = allowlist()

    for path in files:
        full = ROOT / path
        if any(part in path for part in FORBIDDEN_PARTS):
            errors.append(f"generated path is tracked: {path}")
        if any(fnmatch.fnmatch(path, pattern) for pattern in FORBIDDEN):
            errors.append(f"ignored file type is tracked: {path}")
        if full.is_file() and full.stat().st_size > MAX_BYTES:
            if not any(fnmatch.fnmatch(path, pattern) for pattern in allowed):
                size = full.stat().st_size / 1_000_000
                errors.append(
                    f"tracked file over {MAX_BYTES / 1_000_000:.0f} MB: {path} ({size:.1f} MB)"
                )

    for entry in ROOT.iterdir():
        name = entry.name
        if name.startswith(".") or name in ROOT_DIRS:
            continue
        if entry.is_file() and name in ROOT_FILES:
            continue
        errors.append(f"unexpected root entry: {name}")

    if errors:
        print("clean-check FAILED", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1

    print(
        f"clean-check PASS: {len(files)} tracked files, no tracked artefacts, "
        f"no unallowlisted file over {MAX_BYTES / 1_000_000:.0f} MB, root tidy"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
