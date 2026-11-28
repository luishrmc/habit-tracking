---
name: session-resume
description: Reconstruct active project state in a new CLI session by running pre-flight audit and reading utils/memory/ and utils/plan/.
---

# Session Resume Skill

Activate this skill at the start of a new session or after context compaction.

## Procedure

1. **Pre-Flight Audit**:
   ```bash
   bash .agents/hooks/pre_task_audit.sh
   ```
2. **Read Memory & Plan in Order**:
   - `utils/memory/INDEX.md`
   - `utils/plan/STATUS.md`
   - `utils/memory/decisions.md`
   - `utils/memory/known-issues.md`
   - Any active `utils/memory/handoff/<task-id>.md`
   - Only the `utils/memory/modules/*.md` digests needed for the current task.
3. **Check Freshness**: If `memory_check.py` flags a `STALE` module digest, inspect the changed source files and refresh with `python3 .agents/hooks/memory_check.py --update <module>`.
4. **Report Status**: Summarize active milestone, next pending task, and any blockers before starting Gate 2.
