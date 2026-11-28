#!/usr/bin/env python3
"""Design Consistency Critique Gate: verifies custom selects, unified rows, and styled PiP."""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
INDEX_HTML = ROOT / "frontend" / "index.html"
STYLES_CSS = ROOT / "frontend" / "styles.css"
MATRIX_JS = ROOT / "frontend" / "js" / "ui" / "matrix.js"
POMODORO_JS = ROOT / "frontend" / "js" / "pomodoro.js"
SELECT_JS = ROOT / "frontend" / "js" / "ui" / "select.js"


def audit() -> list[str]:
    """Return a list of design-system violations (empty means PASS)."""
    errors: list[str] = []

    if not SELECT_JS.exists():
        errors.append("Missing custom select module: frontend/js/ui/select.js")

    css_text = STYLES_CSS.read_text() if STYLES_CSS.exists() else ""
    for token in ("--orbit-surface", "--orbit-border", "--orbit-accent"):
        if token not in css_text:
            errors.append(f"Missing CSS custom property {token} in frontend/styles.css")

    html_text = INDEX_HTML.read_text() if INDEX_HTML.exists() else ""
    for match in re.finditer(r"<select\b([^>]*)>", html_text):
        attrs = match.group(1)
        if "orbit-select" not in attrs:
            errors.append(f"Unstyled native <select> in frontend/index.html: <select{attrs}>")

    matrix_text = MATRIX_JS.read_text() if MATRIX_JS.exists() else ""
    if "renderTimeGoalCell" not in matrix_text:
        errors.append("Time Limit and Focus Timer rows must share renderTimeGoalCell in matrix.js")

    pomodoro_text = POMODORO_JS.read_text() if POMODORO_JS.exists() else ""
    if "view=mini" not in pomodoro_text:
        errors.append("Pomodoro pop-out must launch standalone mini-window (?view=mini or extension mini.html) in frontend/js/pomodoro.js")

    return errors


def main() -> int:
    errors = audit()
    if errors:
        for err in errors:
            print(f"[FAIL][design-audit] {err}", file=sys.stderr)
        return 1
    print("[OK][design-audit] All UI design-consistency checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
