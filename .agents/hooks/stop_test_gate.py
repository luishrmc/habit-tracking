#!/usr/bin/env python3
"""Stop hook: blocks session stop ONLY when tracked code edits fail pytest."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIRTY_FILE = ROOT / "out" / "dirty_files.json"
PYTEST_BIN = ROOT / ".venv" / "bin" / "pytest"


def main() -> int:
    raw = sys.stdin.read().strip()
    event = json.loads(raw) if raw else {}

    if event.get("continuationActive"):
        print(json.dumps({"decision": "allow"}))
        return 0

    if not DIRTY_FILE.exists():
        print(json.dumps({"decision": "allow"}))
        return 0

    dirty = json.loads(DIRTY_FILE.read_text())
    if not dirty:
        print(json.dumps({"decision": "allow"}))
        return 0

    pytest_cmd = [str(PYTEST_BIN) if PYTEST_BIN.exists() else "pytest", "-q"]
    proc = subprocess.run(
        pytest_cmd,
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        timeout=25,
    )

    if proc.returncode != 0:
        tail = "\n".join((proc.stdout + "\n".join([proc.stderr])).strip().splitlines()[-12:])
        print(
            json.dumps(
                {
                    "decision": "continue",
                    "reason": (
                        "Stop gate blocked: pytest failed after edits to "
                        f"{', '.join(dirty)}. Fix the failing tests:\n{tail}"
                    ),
                }
            )
        )
        return 0

    if any(path.startswith("frontend/") for path in dirty):
        design_gate = ROOT / ".agents" / "hooks" / "design_audit_gate.py"
        if design_gate.exists():
            dproc = subprocess.run(
                [sys.executable, str(design_gate)],
                cwd=str(ROOT),
                capture_output=True,
                text=True,
                timeout=10,
            )
            if dproc.returncode != 0:
                print(
                    json.dumps(
                        {
                            "decision": "continue",
                            "reason": f"Design Consistency Critique Gate failed:\n{dproc.stderr.strip()}",
                        }
                    )
                )
                return 0

    DIRTY_FILE.unlink(missing_ok=True)
    print(json.dumps({"decision": "allow"}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
