#!/usr/bin/env python3
"""SessionStart hook: injects a concise reminder to read memory and plan state."""

from __future__ import annotations

import json
import sys


def main() -> int:
    _ = sys.stdin.read()
    payload = {
        "injectSteps": [
            {
                "systemMessage": {
                    "systemMessage": (
                        "Orbit harness active (.agents/manifest.json). "
                        "Before editing code, follow Gate 1: read utils/memory/INDEX.md, "
                        "utils/plan/STATUS.md, utils/memory/decisions.md, and utils/memory/known-issues.md."
                    )
                }
            }
        ]
    }
    print(json.dumps(payload))
    return 0


if __name__ == "__main__":
    sys.exit(main())
