---
name: memory-protocol
description: Governs reading and maintaining persistent technical memory in utils/memory/ (INDEX.md, decisions.md, known-issues.md, modules, handoffs, episodes).
---

# Memory Protocol Skill

## Layout & Line Budgets (`.agents/manifest.json`)

- `utils/memory/INDEX.md` (`<= 40` lines): Active module map, handoff index, and last compaction date.
- `utils/memory/decisions.md`: Append-only `ADR-NNN` architectural decisions.
- `utils/memory/known-issues.md` (`<= 100` lines): Bugs, tool quirks, and verified mitigations.
- `utils/memory/modules/<module>.md` (`<= 60` lines): Module interface digest with `sha256=` source hashes.
- `utils/memory/handoff/<task-id>.md` (`<= 50` lines): Intra-task state (`objective`, `changes`, `gates`, `next_action`). Move to `handoff/done/` on completion.
- `utils/memory/episodes/<task-id>.md`: Automated failure/iteration log written by `loop_guard.py`.

## Verification

```bash
python3 .agents/hooks/memory_check.py --update <module>
python3 .agents/hooks/memory_check.py
```
