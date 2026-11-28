#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

STATE_FILE="utils/memory/iteration-state.json"
if [[ ! -f "$STATE_FILE" ]]; then
    echo "[FAIL][verify-iteration] Missing $STATE_FILE" >&2
    exit 1
fi

python3 - "$STATE_FILE" <<'PY'
import json
import sys
from pathlib import Path

state = json.loads(Path(sys.argv[1]).read_text())
iter_id = state.get("iteration_id")
checkpoints = state.get("checkpoints", {})
if not iter_id:
    print("[FAIL][verify-iteration] Missing iteration_id in iteration-state.json", file=sys.stderr)
    sys.exit(1)

for role in ("planner-architect", "independent-critic-verifier"):
    entry = checkpoints.get(role, {})
    if entry.get("status") != "completed" or entry.get("iteration_id") != iter_id:
        print(f"[FAIL][verify-iteration] Missing completed checkpoint for {role} ({iter_id})", file=sys.stderr)
        sys.exit(1)

impl_ok = any(
    checkpoints.get(r, {}).get("status") == "completed"
    and checkpoints.get(r, {}).get("iteration_id") == iter_id
    for r in ("ui-design-architect", "fullstack-engineer")
)
if not impl_ok:
    print("[FAIL][verify-iteration] Neither ui-design-architect nor fullstack-engineer completed checkpoint", file=sys.stderr)
    sys.exit(1)

print(f"[OK][verify-iteration] Checkpoints verified for {iter_id}")
PY

python3 - <<'PY'
from pathlib import Path
import re
import sys

matrix_text = Path("frontend/js/ui/matrix.js").read_text()
css_text = Path("frontend/styles.css").read_text()

if "isLimit && beforeCreated" in matrix_text:
    print("[FAIL][verify-iteration] Found forbidden 'isLimit && beforeCreated' dimming in frontend/js/ui/matrix.js", file=sys.stderr)
    sys.exit(1)

match = re.search(r"function renderDurationDayCell\b[\s\S]*?^}", matrix_text, re.MULTILINE)
if match and "cursor-not-allowed" in match.group(0):
    block = match.group(0)
    # Only the `if (isFuture)` branch may use cursor-not-allowed
    future_branch = re.search(r"if\s*\(\s*isFuture\s*\)\s*\{[^}]*\}", block)
    without_future = block.replace(future_branch.group(0), "") if future_branch else block
    if "cursor-not-allowed" in without_future:
        print("[FAIL][verify-iteration] Found cursor-not-allowed on non-future duration cell in matrix.js", file=sys.stderr)
        sys.exit(1)

if re.search(r"\.(limit|time-limit)[^{]*\{[^}]*cursor\s*:\s*not-allowed", css_text):
    print("[FAIL][verify-iteration] Found cursor: not-allowed override on time_limit in styles.css", file=sys.stderr)
    sys.exit(1)

print("[OK][verify-iteration] Static CSS/JS row parity assertions passed.")
PY

.venv/bin/pytest -v
python3 .agents/hooks/design_audit_gate.py
