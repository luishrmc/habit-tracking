#!/usr/bin/env python3
"""Stop hook: blocks session stop when tracked edits fail pytest, Node, or design gates."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIRTY_FILE = ROOT / "out" / "dirty_files.json"
PYTEST_BIN = ROOT / ".venv" / "bin" / "pytest"


def run_check(cmd: list[str], timeout: int = 30) -> tuple[bool, str]:
    proc = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True, timeout=timeout)
    if proc.returncode == 0:
        return True, ""
    tail = "\n".join((proc.stdout + "\n" + proc.stderr).strip().splitlines()[-12:])
    return False, tail


def main() -> int:
    raw = sys.stdin.read().strip()
    event = json.loads(raw) if raw else {}

    if event.get("continuationActive") or not DIRTY_FILE.exists():
        print(json.dumps({"decision": "allow"}))
        return 0

    dirty = json.loads(DIRTY_FILE.read_text())
    if not dirty:
        print(json.dumps({"decision": "allow"}))
        return 0

    checks: list[tuple[str, list[str]]] = [
        ("pytest", [str(PYTEST_BIN) if PYTEST_BIN.exists() else "pytest", "-q"]),
    ]
    if any(p.startswith(("frontend/", "tests/")) for p in dirty):
        checks.append(("frontend-interactions", ["node", "tests/test_frontend_interactions.mjs"]))
        checks.append(("design-audit", [sys.executable, ".agents/hooks/design_audit_gate.py"]))
    if any(p.startswith(("mobile/", "tests/")) for p in dirty):
        checks.append(("scriptable-widget", ["node", "tests/test_scriptable_widget.mjs"]))

    for name, cmd in checks:
        ok, tail = run_check(cmd)
        if not ok:
            print(
                json.dumps(
                    {
                        "decision": "continue",
                        "reason": f"Stop gate blocked ({name}) after edits to {', '.join(dirty)}:\n{tail}",
                    }
                )
            )
            return 0

    DIRTY_FILE.unlink(missing_ok=True)
    print(json.dumps({"decision": "allow"}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
