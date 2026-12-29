#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

STATE_FILE="utils/memory/iteration-state.json"
if [[ ! -f "$STATE_FILE" ]]; then
    echo "[FAIL][verify-gate] Missing $STATE_FILE" >&2
    exit 1
fi

on_fail() {
    local code=$?
    if [[ -n "${LOOP_TASK:-}" ]]; then
        python3 .agents/hooks/loop_guard.py tick "$LOOP_TASK" "verify_gate" || true
    fi
    exit "$code"
}
trap on_fail ERR

if [[ -n "${BOUNDARY_AGENT:-}" ]]; then
    echo "[OK][verify-gate] Running boundary_guard.py for ${BOUNDARY_AGENT}..."
    python3 .agents/hooks/boundary_guard.py check --agent "$BOUNDARY_AGENT"
fi

python3 - "$STATE_FILE" <<'PY'
import json
import sys
from pathlib import Path

state = json.loads(Path(sys.argv[1]).read_text())
iter_id = state.get("iteration_id")
checkpoints = state.get("checkpoints", {})
if not iter_id:
    print("[FAIL][verify-gate] Missing iteration_id in iteration-state.json", file=sys.stderr)
    sys.exit(1)

def done(role_names):
    return any(
        checkpoints.get(r, {}).get("status") == "completed"
        and checkpoints.get(r, {}).get("iteration_id") == iter_id
        for r in role_names
    )

if not done(("planner", "planner-architect")):
    print(f"[FAIL][verify-gate] Missing completed checkpoint for planner ({iter_id})", file=sys.stderr)
    sys.exit(1)
if not done(("builder", "ui-design-architect", "fullstack-engineer")):
    print(f"[FAIL][verify-gate] Missing completed checkpoint for builder ({iter_id})", file=sys.stderr)
    sys.exit(1)
if not done(("critic", "independent-critic-verifier")):
    print(f"[FAIL][verify-gate] Missing completed checkpoint for critic ({iter_id})", file=sys.stderr)
    sys.exit(1)

print(f"[OK][verify-gate] Checkpoints verified for {iter_id}")
PY

python3 - <<'PY'
from pathlib import Path
import re
import sys

for path in Path("frontend").rglob("*"):
    if path.suffix in {".html", ".js", ".css"}:
        txt = path.read_text(errors="ignore")
        if "<datalist" in txt.lower() or 'autocomplete="on"' in txt.lower():
            print(f"[FAIL][verify-gate] Banned <datalist> or autocomplete=\"on\" in {path}. Fix: remove it and use autocomplete=\"off\".", file=sys.stderr)
            sys.exit(1)
        if path.suffix == ".js" and "toISOString" in txt:
            print(f"[FAIL][verify-gate] Banned toISOString() in {path}. Fix: use local YYYY-MM-DD helpers in frontend/js/dates.js.", file=sys.stderr)
            sys.exit(1)

html_text = Path("frontend/index.html").read_text()
for inp in re.finditer(r"<input\b([^>]*)>", html_text):
    if 'autocomplete="off"' not in inp.group(1):
        print(f"[FAIL][verify-gate] <input> missing autocomplete=\"off\" in frontend/index.html: <input{inp.group(1)}>", file=sys.stderr)
        sys.exit(1)

css_path = Path("frontend/styles.css")
if css_path.exists():
    ctxt = css_path.read_text()
    for rule in re.finditer(r"([^{}]+)\{([^}]*)\}", ctxt):
        sel, body = rule.group(1).lower(), rule.group(2).lower()
        if any(k in sel for k in ("button", ".btn", ".orbit-segmented", ".orbit-today")):
            if re.search(r"background(?:-color)?\s*:\s*(?:#fff\b|#ffffff\b|white\b|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))", body):
                print(f"[FAIL][verify-gate] Light/white button background in {css_path}: {sel.strip()}", file=sys.stderr)
                sys.exit(1)

for btn in re.finditer(r"<button\b([^>]*)>", html_text):
    attrs = btn.group(1)
    if re.search(r"bg-white\b|bg-brand-(?:50|800|900|950)\b", attrs):
        print(f"[FAIL][verify-gate] Light/undefined bg class on <button> in frontend/index.html: {attrs}", file=sys.stderr)
        sys.exit(1)

print("[OK][verify-gate] Static form-styling, button-contrast, and local-date assertions passed.")
PY

echo "[OK][verify-gate] Running pytest..."
.venv/bin/pytest -q

echo "[OK][verify-gate] Running test_frontend_interactions.mjs..."
node tests/test_frontend_interactions.mjs

echo "[OK][verify-gate] Running test_scriptable_widget.mjs..."
node tests/test_scriptable_widget.mjs

echo "[OK][verify-gate] Running design_audit_gate.py..."
python3 .agents/hooks/design_audit_gate.py

echo "[OK][verify-gate] Running memory_check.py..."
python3 .agents/hooks/memory_check.py

if [[ "${RUN_E2E:-0}" == "1" ]]; then
    echo "[OK][verify-gate] Running Playwright E2E smoke test..."
    node tests/e2e/smoke.spec.mjs
fi

echo "[OK][verify-gate] All Harness v2 gates passed."
