"""Report WCAG contrast for the dashboard's base colour tokens.

axe cannot resolve contrast where a card sits over a translucent layer or a
map canvas, so these token pairs are computed directly. Values mirror the
`:root` tokens in frontend/src/styles/app.css.
"""

from __future__ import annotations

import sys

PAIRS = [
    ("ink on card", "#0f1a2e", "#ffffff"),
    ("text on card", "#16233a", "#ffffff"),
    ("muted on card", "#536577", "#ffffff"),
    ("muted-2 on card", "#5f7182", "#ffffff"),
    ("orange-ink on card", "#b83a12", "#ffffff"),
    ("amber on card", "#8a5a00", "#ffffff"),
    ("green on card", "#137a4b", "#ffffff"),
    ("red on card", "#b42318", "#ffffff"),
    ("blue on card", "#1d4ed8", "#ffffff"),
    ("white on navy", "#ffffff", "#0f1a2e"),
]


def channel(value: int) -> float:
    srgb = value / 255
    return srgb / 12.92 if srgb <= 0.04045 else ((srgb + 0.055) / 1.055) ** 2.4


def luminance(hex_colour: str) -> float:
    hex_colour = hex_colour.lstrip("#")
    r, g, b = (int(hex_colour[i : i + 2], 16) for i in (0, 2, 4))
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)


def ratio(foreground: str, background: str) -> float:
    first, second = luminance(foreground), luminance(background)
    lighter, darker = max(first, second), min(first, second)
    return (lighter + 0.05) / (darker + 0.05)


def main() -> int:
    failures: list[str] = []
    for label, foreground, background in PAIRS:
        value = ratio(foreground, background)
        status = "PASS" if value >= 4.5 else "FAIL"
        print(f"{status} {value:5.2f}:1  {label}")
        if value < 4.5:
            failures.append(label)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
