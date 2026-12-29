#!/usr/bin/env python3
"""memory_check.py: enforce hot-path line budgets and optional SHA-256 module digests."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = json.loads((ROOT / ".agents" / "manifest.json").read_text())
LIMITS = MANIFEST["limits"]
MEMORY_DIR = ROOT / "utils" / "memory"
PLAN_DIR = ROOT / "utils" / "plan"


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check_line_budget(path: Path, max_lines: int) -> str | None:
    if not path.exists():
        return None
    count = len(path.read_text().splitlines())
    if count > max_lines:
        return f"{path.relative_to(ROOT)} exceeds line budget ({count} > {max_lines})"
    return None


def parse_sources(digest_text: str) -> list[tuple[str, str]]:
    pattern = re.compile(r"^\s*-\s+([^\s]+)\s+sha256=([0-9a-f]{64})\s*$", re.MULTILINE)
    return [(m.group(1), m.group(2)) for m in pattern.finditer(digest_text)]


def update_module_digest(module_name: str) -> int:
    digest_path = MEMORY_DIR / "modules" / f"{module_name}.md"
    if not digest_path.exists():
        print(f"[ERROR] Module digest not found: {digest_path}", file=sys.stderr)
        return 2

    text = digest_path.read_text()

    def repl(match: re.Match[str]) -> str:
        rel_path = match.group(1)
        target = ROOT / rel_path
        if not target.exists():
            return match.group(0)
        return f"  - {rel_path} sha256={sha256_file(target)}"

    updated = re.sub(
        r"^\s*-\s+([^\s]+)\s+sha256=([0-9a-f]{64}|pending)\s*$",
        repl,
        text,
        flags=re.MULTILINE,
    )
    digest_path.write_text(updated)
    print(f"[OK][memory-check] Updated SHA-256 hashes in {digest_path.relative_to(ROOT)}.")
    return 0


def run_checks(check_digests: bool = False) -> int:
    errors: list[str] = []

    hot_paths = [
        (ROOT / "AGENTS.md", LIMITS.get("agents_max_lines", 110)),
        (MEMORY_DIR / "INDEX.md", LIMITS.get("index_max_lines", 40)),
        (PLAN_DIR / "STATUS.md", LIMITS.get("status_max_lines", 25)),
        (MEMORY_DIR / "known-issues.md", LIMITS.get("known_issues_max_lines", 60)),
    ]
    for path, limit in hot_paths:
        err = check_line_budget(path, limit)
        if err:
            errors.append(err)

    for digest in sorted((MEMORY_DIR / "modules").glob("*.md")):
        err = check_line_budget(digest, LIMITS.get("digest_max_lines", 60))
        if err:
            errors.append(err)
        if check_digests:
            for rel_src, recorded_hash in parse_sources(digest.read_text()):
                src_path = ROOT / rel_src
                if not src_path.exists():
                    errors.append(f"{digest.relative_to(ROOT)}: missing source {rel_src}")
                elif sha256_file(src_path) != recorded_hash:
                    errors.append(f"STALE digest {digest.relative_to(ROOT)} for {rel_src}")

    if errors:
        for item in errors:
            print(f"[FAIL][memory-check] {item}", file=sys.stderr)
        return 1

    label = "hot-path budgets and module digests" if check_digests else "hot-path line budgets"
    print(f"[OK][memory-check] All {label} passed.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate or update utils/memory line budgets and digests.")
    parser.add_argument("--update", metavar="MODULE", help="Refresh SHA-256 hashes for a module digest.")
    parser.add_argument("--check-digests", action="store_true", help="Also verify SHA-256 digests in modules/*.md.")
    args = parser.parse_args()

    if args.update:
        return update_module_digest(args.update)
    return run_checks(check_digests=args.check_digests)


if __name__ == "__main__":
    sys.exit(main())
