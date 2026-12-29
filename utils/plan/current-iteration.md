# Current Iteration Contract — M12 Polish / Hygiene Pass (I35): GCal Cleanup Audit + Widget Code Hygiene

- **iteration_id**: `iter-2026-12-29-38`
- **phase**: M12 Polish / Hygiene Pass (I35)
- **status**: Planned (ready for `fullstack-engineer` → `independent-critic-verifier`)

## Scope & Strict Boundaries

- **In Scope**:
  - `backend/main.py` (conditional `gcal_event_id` clearing on archive/un-sync + include archived habits during `POST /api/gcal/sync` cleanup)
  - `backend/gcal_sync.py` (guard `reconcile_all_habits` so archived rows never re-create/update remote events)
  - `tests/test_gcal.py` (targeted tests for archive, permanent delete, un-sync, disconnected retention, manual reconcile cleanup of archived habits, and remote `404`/`410`)
  - `mobile/scriptable/habit-widget.js` (single-line redundant ternary cleanup in `drawMedalImage`)
- **Out of Scope / Locked**:
  - Zero changes to `backend/database.py`.
  - Zero changes to `frontend/`.
  - `WidgetHabitItem` strictly locked at **13 top-level keys**.
  - Do NOT touch the 9 unstaged `Gemini 4 Hydrogen -> Helium` harness files.

---

## 1. Audit Findings

### 1.1 Google Calendar Cleanup Paths

| Path | Current Behavior | Verdict |
|---|---|---|
| **Archive** (`DELETE /api/habits/{id}`, `permanent=false`) | `backend/main.py:1100-1102` calls `gcal_sync.delete_habit_event(str(old_event_id))` then **unconditionally** calls `_set_habit_gcal_event_id(conn, habit_id, None)` even when `delete_habit_event` returns `False` (disconnected/offline/API error). | **Real gap** — wipes local `gcal_event_id` when remote delete failed, permanently orphaning the remote event. |
| **Hard delete** (`DELETE /api/habits/{id}?permanent=true`) | `backend/main.py:1091-1096` calls `gcal_sync.delete_habit_event(str(old_event_id))` best-effort and deletes the row from SQLite. Fail-soft: local delete succeeds even when disconnected or on `404`/`410`. | **OK** — no change needed (row is gone after commit). |
| **Un-sync** (`PATCH /api/habits/{id}`, `sync_to_calendar: True -> False`) | `backend/main.py:1037-1039` calls `gcal_sync.delete_habit_event(str(old_event_id))` then **unconditionally** calls `_set_habit_gcal_event_id(conn, habit_id, None)` even when `delete_habit_event` returns `False`. (`PATCH` rejects already-archived habits with `404`.) | **Real gap** — same orphan-event bug as archive when GCal is disconnected or returns a transient error. |
| **Manual re-sync** (`POST /api/gcal/sync`) | `backend/main.py:2995` calls `_fetch_habits_with_logs(conn, category=None)` (`archived_at IS NULL`). Archived habits with a lingering `gcal_event_id` are never reconciled. Additionally, `backend/gcal_sync.py:299` computes `wants_sync` without checking `archived_at`. | **Real gap** — lingering remote events on archived habits are never cleaned up on manual re-sync. |
| **Remote `404` / `410` idempotency & fail-soft** | `delete_habit_event` (`backend/gcal_sync.py:249-271`) treats `404` and `410` as success (`_set_last_error(None); return True`), returns `False` when disconnected or on other errors, and never raises. `sync_habit_event` (`backend/gcal_sync.py:225-246`) recreates events on `404`/`410` during `update` and returns `None` on errors without raising. | **OK** — no change needed. |

### 1.2 Widget Code Hygiene (`mobile/scriptable/habit-widget.js`)

Lines `703-705` inside `drawMedalImage`:
```js
  const palette = isRest
    ? resolveMedalPalette(badge)
    : resolveMedalPalette(badge);
```
Both branches of the ternary are identical.

---

## 2. Minimal Contracted Changes

### 2.1 `backend/main.py`
1. In `_build_gcal_habit_row(row)` (`backend/main.py:203-212`):
   - Add `"archived_at": row["archived_at"]` to the returned dict.
2. In `update_habit` (`backend/main.py:1037-1039`, un-sync branch):
   - Only clear `gcal_event_id` when `delete_habit_event` returns `True`:
     ```python
     if not wants_sync and old_event_id:
         if gcal_sync.delete_habit_event(str(old_event_id)):
             _set_habit_gcal_event_id(conn, habit_id, None)
     ```
3. In `delete_or_archive_habit` (`backend/main.py:1100-1102`, archive branch):
   - Only clear `gcal_event_id` when `delete_habit_event` returns `True`:
     ```python
     if old_event_id:
         if gcal_sync.delete_habit_event(str(old_event_id)):
             _set_habit_gcal_event_id(conn, habit_id, None)
     ```
4. In `trigger_gcal_sync` (`backend/main.py:2995`):
   - Pass `include_archived=True` to `_fetch_habits_with_logs(conn, category=None, include_archived=True)`.

### 2.2 `backend/gcal_sync.py`
1. In `reconcile_all_habits` (`backend/gcal_sync.py:299`):
   - Treat archived rows as `wants_sync = False` so lingering `gcal_event_id`s are deleted (and never re-created or updated):
     ```python
     is_archived = bool(row.get("archived_at"))
     wants_sync = (not is_archived) and bool(row.get("sync_to_calendar")) and bool(row.get("reminder_time"))
     ```

### 2.3 `mobile/scriptable/habit-widget.js`
1. Replace lines `703-705` in `drawMedalImage`:
   ```js
     const palette = resolveMedalPalette(badge);
   ```

---

## 3. Targeted Tests to Add (`tests/test_gcal.py`)

Add targeted mocked tests covering:
1. **Archive while connected**: `DELETE /api/habits/{id}` deletes the remote event from `_FakeCalendarService` and clears `gcal_event_id` (`archived_only=true` shows `gcal_event_id is None`).
2. **Permanent delete while connected**: `DELETE /api/habits/{id}?permanent=true` deletes the remote event from `_FakeCalendarService` and removes the DB row.
3. **Un-sync while disconnected (fail-soft retention)**: `PATCH /api/habits/{id}` with `sync_to_calendar=False` when `_build_service` returns `None` returns HTTP `200`, keeps `sync_to_calendar is False`, and **retains** `gcal_event_id` locally so a later sync can clean up the remote event.
4. **Archive while disconnected + manual `POST /api/gcal/sync` cleanup**:
   - Archive a synced habit while `_build_service` returns `None`: returns HTTP `200`, retains `gcal_event_id` locally while archived.
   - Reconnect `_build_service` and call `POST /api/gcal/sync`: reports `deleted == 1`, `created == 0`, `updated == 0`, `errors == 0`, removes the remote event, and clears `gcal_event_id` on the archived habit (does not recreate it).
5. **Remote `404` and `410` idempotency**:
   - Verify `delete_habit_event` returns `True` (and clears `_last_error`) for **both** HTTP `404` and HTTP `410` (currently only `410` is tested).

## 4. Verification Commands

- `.venv/bin/pytest tests/test_gcal.py -v`
- `.venv/bin/pytest -v`
- `node --check mobile/scriptable/habit-widget.js`
- `node tests/test_widget.mjs` (if present; confirm in verifier step)
