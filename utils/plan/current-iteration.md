# Current Iteration Contract — M11.1 (I31)

- **iteration_id**: `iter-2026-12-26-31`
- **Milestone**: M11.1 (I31) — Dynamic Orbit Integrity, Automaticity Badge Engine & Web Trophy Case
- **Cache-Buster Token**: `?v=i31` (replaces `?v=i30` uniformly across `frontend/index.html`, every local ES module import in `frontend/js/**/*.js`, and `tests/test_frontend_interactions.mjs`)
- **Base State**: `M10.3` (`iter-2026-12-26-30`, `?v=i30`) with `I28.1` board polish preserved.

## Hard Constraints (Zero Tolerance)

1. **Zero `backend/database.py` changes / zero `DROP TABLE` / zero schema migrations.** The badge engine is 100% pure and computed on read from existing `habits`, `completions`, and `habit_log_meta` rows.
2. **Zero M10.2 leakage.** Do not introduce `fetchReview`, `#reviewCard`, `/api/review`, `renderReviewCard`, `set-review-period`, `yRating`, `ReviewResponse`, `CompletedReviewItem`, or `DailyRatingPoint`.
3. **Strict `WidgetHabitItem` 13-key lock.** Every item in `GET /api/widget/summary` `habits[]` MUST contain **exactly** these 13 top-level keys: `id`, `name`, `emoji`, `color`, `habit_type`, `completed_today`, `current_streak`, `streak_unit`, `display_badge`, `book_range_label`, `pages_read`, `total_pages`, `is_finished`. Only add optional top-level `visual_state` and `featured_badges` (max 4) on `WidgetSummaryResponse`.
4. **Do NOT edit `mobile/scriptable/habit-widget.js`** in this iteration.
5. **Leave the 9 unstaged `Gemini 4 Hydrogen -> Helium` harness files untouched.**
6. **Preserve I28.1 Weekly Check-in Board polish.** Zero badge/medal clutter inside `#habitMatrixBody` rows or `#habitMobileCards` cards.
7. **Local YYYY-MM-DD dates only.** Reject future dates where applicable; reuse `parse_local_date` / `resolve_reference_date` / `get_week_dates`.

---

## 1. Backend — `backend/badges.py` (New, Pure, Zero DB Writes)

Create `backend/badges.py` with pure dataclasses/functions and no SQLite or FastAPI imports.

### 1.1 8-Tier Automaticity Ladder

Ordered ascending by threshold (`TIER_LADDER`):

| # | `tier_id` | `material` | `label` | `threshold` |
|---|---|---|---|---|
| 1 | `spark` | `Iron` | `Spark` | `3` |
| 2 | `seed` | `Bronze` | `Seed` | `7` |
| 3 | `momentum` | `Copper` | `Momentum` | `21` |
| 4 | `groove` | `Silver` | `Groove` | `42` |
| 5 | `automatic` | `Gold` | `Automatic` | `66` |
| 6 | `cemented` | `Platinum` | `Cemented` | `106` |
| 7 | `anchored` | `Obsidian` | `Anchored` | `180` |
| 8 | `permanent` | `Diamond` | `Permanent` | `254` |

### 1.2 Theme Mapping

`infer_badge_theme(name: str, emoji: str, habit_type: str) -> Literal["read", "run", "sleep", "hygiene", "orbit"]`

Case-insensitive keyword + emoji matching in priority order (deterministic):
- `"read"`: `habit_type == "book"`, or keywords (`read`, `book`, `page`, `study`, `learn`, `journal`, `write`), or emojis (`📚`, `📖`, `📕`, `✍️`, `📝`)
- `"run"`: keywords (`run`, `jog`, `walk`, `gym`, `workout`, `lift`, `exercise`, `stretch`, `yoga`, `bike`, `cycle`, `swim`, `pushup`, `cardio`, `fitness`), or emojis (`🏃`, `🏋️`, `🚴`, `🏊`, `🧘`, `💪`, `🚶`)
- `"sleep"`: keywords (`sleep`, `bed`, `nap`, `rest`, `wind down`, `lights out`, `wake`), or emojis (`😴`, `🛏️`, `🌙`, `⏰`)
- `"hygiene"`: keywords (`floss`, `brush`, `teeth`, `tooth`, `shower`, `skincare`, `face`, `hygiene`, `water`, `hydrate`, `vitamin`, `meds`), or emojis (`🪥`, `🦷`, `🚿`, `🧴`, `💧`, `💊`)
- `"orbit"`: fallback default for everything else.

### 1.3 Progress Counting, 3-Stage Decay & Comeback Loop

For each active habit as of `ref_date` (all dates `<= ref_date`):
- **Rest-day neutrality (M10.3)**: Dates in `rest_dates` never count as missed days, never increment progress, and never trigger `cracked` or `lost` decay.
- **Progress count**:
  - For `scheduled`: count unique scheduled completions (`len({d for d in completed_dates if d <= ref_date})`).
  - For `positive`, `book`, `milestone`, `counter`, `checklist`, `rating`: consecutive non-rest completion days (`calculate_streaks(completed_dates, ref_date, rest_dates)` -> `current` / `best`).
  - For `clean_streak`: consecutive clean non-rest days (`calculate_clean_streaks(start_date, slip_dates, ref_date, rest_dates)` -> `current` / `best`).
- **Best & Current Tier**:
  - `best_tier`: highest tier whose `threshold <= best_progress` (or `None` if `< 3`).
  - `current_tier`: highest tier whose `threshold <= active_progress` (or `None` if `< 3`).
  - `next_tier` / `next_threshold` / `progress_pct`: next unearned tier above `active_progress` (for `permanent`, `next_tier = None`, `next_threshold = 254`, `progress_pct = 100`).
- **3-Stage Decay (`state`)**:
  - Compute `missed_days`: count of consecutive non-rest missed days looking backward from `ref_date` (excluding future dates; for `clean_streak`, count consecutive slip days ending at `ref_date` excluding rest days; for `scheduled`, count consecutive missed non-rest days only when not yet met for the week and past last completion, or `0` when current week target is already met).
  - If `rest_dates` covers `ref_date`, today is shielded (does not increment `missed_days`).
  - `state`:
    - `"active"`: `missed_days == 0`
    - `"cracked"`: `1 <= missed_days <= 2`
    - `"lost"`: `missed_days >= 3`
- **Comeback Loop (`comeback_progress`: `0..3`)**:
  - `best_tier` is **always preserved** even when `state` is `"cracked"` or `"lost"`.
  - When a habit previously had `best_tier` earned and experienced a break (`missed_days > 0` previously) and is rebuilding, `comeback_progress = min(3, current_recovery_streak)` where `0..3` tracks consecutive non-rest completions since the break (`3` completes the comeback and restores `"active"`). When fully active with no pending comeback, `comeback_progress = 0`.

### 1.4 Top-Level `visual_state`

`compute_visual_state(habits_eval, today_completed: int, today_total: int, rested_today_count: int) -> VisualState`:
- `completion_ratio_today`: `round(today_completed / today_total, 4)` if `today_total > 0` else `1.0` if `rested_today_count > 0` else `0.0`.
- `missed_days`: max `missed_days` across active non-rested habits (or `0` if none).
- `status` (`Literal["thriving", "at_risk", "cracking", "broken", "shielded"]`):
  - `"shielded"`: `today_total == 0 and rested_today_count > 0` (all active habits rested today).
  - `"broken"`: `missed_days >= 3`.
  - `"cracking"`: `1 <= missed_days <= 2`.
  - `"at_risk"`: `missed_days == 0` and `today_total > 0` and `today_completed < today_total`.
  - `"thriving"`: `missed_days == 0` and (`today_total == 0` or `today_completed >= today_total`).
- `headline`: concise human-readable status string (e.g. `"All systems in orbit"`, `"Shielded — rest day active"`, `"2 habits remaining today"`, `"Orbit cracking — 1–2 missed days"`, `"Orbit broken — 3+ missed days"`).

---

## 2. Backend — `backend/models.py` & `backend/main.py`

### 2.1 Pydantic Schemas in `backend/models.py`
Add (zero changes to existing `WidgetHabitItem` fields — keep strictly 13 keys):
- `BadgeState = Literal["active", "cracked", "lost"]`
- `BadgeTheme = Literal["read", "run", "sleep", "hygiene", "orbit"]`
- `OrbitVisualStatus = Literal["thriving", "at_risk", "cracking", "broken", "shielded"]`
- `VisualState`: `status: OrbitVisualStatus`, `missed_days: int`, `completion_ratio_today: float`, `headline: str`
- `BadgeItem`:
  - `habit_id: int`
  - `name: str`
  - `emoji: str`
  - `color: str`
  - `habit_type: HabitType`
  - `theme: BadgeTheme`
  - `tier_id: str | None = None`
  - `material: str | None = None`
  - `tier_label: str | None = None`
  - `best_tier_id: str | None = None`
  - `best_material: str | None = None`
  - `best_tier_label: str | None = None`
  - `next_tier_id: str | None = None`
  - `next_tier_label: str | None = None`
  - `current_value: int`
  - `best_value: int`
  - `next_threshold: int | None = None`
  - `progress_pct: int`
  - `unit: Literal["days", "completions"]`
  - `state: BadgeState`
  - `missed_days: int`
  - `comeback_progress: int = Field(default=0, ge=0, le=3)`
  - `is_rest_today: bool = False`
- `BadgesSummaryResponse`: `total_habits: int`, `earned_count: int`, `active_count: int`, `cracked_count: int`, `lost_count: int`, `highest_tier_id: str | None = None`, `highest_material: str | None = None`, `highest_tier_label: str | None = None`
- `BadgesResponse`: `date: str`, `visual_state: VisualState`, `summary: BadgesSummaryResponse`, `badges: list[BadgeItem]`
- Update `WidgetSummaryResponse` ONLY with two optional top-level fields:
  - `visual_state: VisualState | None = None`
  - `featured_badges: list[BadgeItem] = Field(default_factory=list)` (capped at 4)

### 2.2 Routes in `backend/main.py`
- Add shared helper `_evaluate_badges(conn, ref_date)` reusing `_fetch_habits_with_logs`, `_fetch_slip_meta_by_habit`, and `_fetch_rest_dates_by_habit`.
- Add `GET /api/badges` (`today: str | None = Query(default=None)`):
  - Returns `BadgesResponse`.
  - Sets headers: `Cache-Control: no-store, no-cache, must-revalidate`, `Pragma: no-cache`, `Expires: 0`.
- Update `GET /api/widget/summary`:
  - Populate top-level `visual_state` and `featured_badges` (top 4 sorted by highest tier threshold desc, earned first, `current_value` desc, `habit_id` asc).
  - Keep `WidgetHabitItem` instantiation strictly at its existing 13 keys.
  - Keep `Cache-Control: no-store, no-cache, must-revalidate` header.

---

## 3. Frontend — Web Trophy Case & `?v=i31`

### 3.1 `frontend/index.html`
- Add compact **Badges** button in the top `<header>` action bar (`id="openBadgesBtn"`, `data-action="open-badges"`, Lucide `award` icon + `<span class="hidden sm:inline">Badges</span>`). Zero changes inside `#habitMatrixBody` or `#habitMobileCards`.
- Add `#badgesModal` matching the `#habitActionModal` / `#archivedModal` `100dvh` scrollable modal pattern:
  - `id="badgesModal"`, `class="fixed inset-0 z-50 hidden items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-sm overflow-hidden"`
  - Inner panel with `max-h-[calc(100dvh-1.5rem)] sm:max-h-[85vh] flex flex-col overflow-hidden`
  - Header with title `Orbit Trophy Case`, subtitle, close button (`data-action="close-badges"`)
  - Scrollable body containing `#badgesVisualState`, `#badgesSummaryBar`, and `#badgesList`
  - Footer with `Close` button (`data-action="close-badges"`)
- Bump local refs to `?v=i31`: `styles.css?v=i31` and `js/main.js?v=i31`.

### 3.2 `frontend/js/api.js`
- Export `fetchBadges(today)`: `return apiFetch(\`/api/badges?today=${encodeURIComponent(today)}\`);`

### 3.3 `frontend/js/ui/badges_modal.js` (New ES Module)
- Import `{ escapeHtml } from './toast.js?v=i31'` (1 local import — keeps module pure & lightweight).
- Export `renderBadgesModal(data)`, `openBadgesModal()`, `closeBadgesModal()`.
- Renders:
  - `visual_state` banner (status pill for `thriving | at_risk | cracking | broken | shielded`, `headline`, today ratio %, missed days cue).
  - Compact summary counts (Earned, Active, Cracked, Lost, Highest Tier).
  - Per-habit medal cards showing theme badge, material/tier label, best tier preserved badge, progress bar to `next_threshold` (`progress_pct%`), decay state pill (`active | cracked | lost`), and comeback progress (`comeback_progress/3`) when applicable.
- Strictly uses `--orbit-*` tokens for card/pill/banner surfaces and borders (no raw browser defaults).

### 3.4 `frontend/js/main.js`
- Import `fetchBadges` from `./api.js?v=i31`.
- Import `{ closeBadgesModal, openBadgesModal, renderBadgesModal } from './ui/badges_modal.js?v=i31'`.
- Wire `open-badges` (opens modal + fetches `fetchBadges(todayKey)` + calls `renderBadgesModal(data)`), `close-badges`, Escape key, backdrop click, and include `'badgesModal'` in `syncBodyScrollLock()`.
- Bump all existing 11 local ES module imports to `?v=i31` (total 12 imports in `main.js`).

### 3.5 `frontend/styles.css`
- Add `--orbit-*` trophy case classes: `.orbit-badge-card`, `.orbit-badge-state`, `.orbit-visual-banner`, `.orbit-badge-progress`, `.orbit-badge-progress-fill` using existing dark surface/border/accent variables.

### 3.6 Uniform `?v=i31` Cache-Buster Inventory
- `frontend/index.html`: **2** local refs (`styles.css?v=i31`, `js/main.js?v=i31`)
- `frontend/js/**/*.js`: **13** JS files, **23** local ES module imports:
  - `main.js`: **12** imports (existing 11 + `./ui/badges_modal.js?v=i31`)
  - `ui/archived_modal.js`: **3** imports
  - `ui/matrix.js`: **3** imports
  - `ui/modal.js`: **4** imports
  - `ui/badges_modal.js`: **1** import (`./toast.js?v=i31`)

---

## 4. Verification & Tests

### 4.1 `tests/test_badges.py` (New)
- Test all 8 tiers of the Automaticity Ladder (`spark` 3, `seed` 7, `momentum` 21, `groove` 42, `automatic` 66, `cemented` 106, `anchored` 180, `permanent` 254).
- Test theme inference (`read`, `run`, `sleep`, `hygiene`, `orbit` fallback).
- Test `scheduled` habits counting scheduled completions.
- Test 3-stage decay (`active`, `cracked` at 1–2 missed non-rest days, `lost` at 3+ missed non-rest days), `best_tier` preservation, and `comeback_progress` (`0..3`).
- Test M10.3 `rest_day` neutrality (does not decay, `shielded` `visual_state` when all active habits are rested today).
- Test `GET /api/badges` returns `200`, `Cache-Control: no-store`, valid `visual_state`, `summary`, and `badges`.
- Test `GET /api/widget/summary` returns `Cache-Control: no-store`, top-level `visual_state` & `featured_badges` (<= 4), AND strictly locks every `habits[]` item to **13 keys**.

### 4.2 `tests/test_frontend_interactions.mjs`
- Update `?v=i30` imports and Check #6 assertions to `?v=i31`.
- Register `#openBadgesBtn`, `#badgesModal`, `#badgesVisualState`, `#badgesSummaryBar`, `#badgesList` mocks and mock `fetch('/api/badges?...')`.
- Keep Checks #1–#11 passing (Check #9 dynamically validates **2** HTML refs + **23** local ES module imports across **13** JS files at `?v=i31`).
- Add **Check #12**: clicking `open-badges` fetches `/api/badges`, opens `#badgesModal`, renders `visual_state` + medal tier/progress + comeback/decay pill, and `close-badges` hides `#badgesModal`. Confirm Weekly Check-in Board rows/cards contain zero badge-modal clutter.
- Run gates:
  - `.venv/bin/pytest -v`
  - `node tests/test_frontend_interactions.mjs`
  - `node --check` on changed JS modules + `mobile/scriptable/habit-widget.js`
  - `python3 .agents/hooks/design_audit_gate.py`
