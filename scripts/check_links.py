"""Fail if a relative Markdown link points at a missing local file.

External URLs, anchors and mail links are ignored. Run from the repository root:
    python3 scripts/check_links.py
"""

from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
LINK = re.compile(r"\[[^\]]*\]\(([^)]+)\)")


def local_targets(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    targets: list[str] = []
    for raw in LINK.findall(text):
        target = raw.strip().split("#", 1)[0]
        if not target or target.startswith(("http://", "https://", "mailto:", "#")):
            continue
        if "," in target or target.startswith("("):
            continue  # Overpass/query literals are not Markdown links
        targets.append(unquote(target))
    return targets


def main() -> int:
    missing: list[str] = []
    checked = 0
    for path in sorted(ROOT.rglob("*.md")):
        if any(part in {".git", "node_modules", ".venv", "dist"} for part in path.parts):
            continue
        for target in local_targets(path):
            checked += 1
            resolved = (path.parent / target).resolve()
            if not resolved.exists():
                missing.append(f"{path.relative_to(ROOT)} -> {target}")
    for item in missing:
        print(f"missing link: {item}")
    print(f"checked {checked} relative links; {len(missing)} missing")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
