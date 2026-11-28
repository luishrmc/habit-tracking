#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOOK_PATH="$ROOT_DIR/.git/hooks/pre-commit"

cat > "$HOOK_PATH" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(git rev-parse --show-toplevel)"
exec bash "$ROOT_DIR/.gemini/hooks/verify-iteration.sh"
EOF

chmod +x "$ROOT_DIR/.gemini/hooks/verify-iteration.sh" "$HOOK_PATH"
echo "[OK] Installed .git/hooks/pre-commit -> .gemini/hooks/verify-iteration.sh"
