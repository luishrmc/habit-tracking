# Iteration Plan: `iter-2026-12-25-14` (M6 / I14 — Post-Test Mobile Fixes, Category Delete & Full Modal Audit)

## Root Causes Diagnosed (Live iPhone 12 Safari/PWA Post-I13 `f1a77e6`)
1. **Bug 1 (`Rate | Streaks | Time` tabs stack `#rateChartPane` on top):**
   - `#rateChartPane` in `frontend/index.html` still had Tailwind class `flex` alongside `data-chart-pane="rate"`. Because **Tailwind Play CDN injects its `<style>` sheet after `styles.css`**, `.flex` (`display: flex`) overrode `[data-chart-pane] { display: none; }` at equal `(0,1,0)` specificity! `#streaksChartPane` and `#timeEvolutionPane` did not have `.flex`, so they switched below the permanently visible `#rateChartPane`.
2. **Bug 2 (Edit / New Habit modal too small & stuck on iPhone 12):**
   - `#habitModal` inner card lacked `max-h-[calc(100dvh-2rem)]`, `flex flex-col`, and a scrollable body (`flex-1 min-h-0 overflow-y-auto overscroll-contain`), causing the tall form to clip off-screen with the iOS keyboard open and no reachable `Save`/`Cancel` footer. Background body scrolling was also unlocked.
3. **Bug 3 (iOS Safari auto-zoom on New Category & other inputs):**
   - `#newCategoryNameInput`, `#inlineCategoryInput`, and all habit/modal inputs/selects used `text-xs` (12px) or `text-sm` (14px). On iOS Safari, focusing any control with computed `font-size < 16px` triggers automatic zoom-in.
4. **Bug 4 (No way to delete a category):**
   - `backend/main.py` had `GET /api/categories` and `POST /api/categories`, with no `DELETE /api/categories/{category_id}` route or UI control.

## Scoped Changes
### A. Backend & Tests (`fullstack-engineer`)
1. **`backend/main.py`**:
   - Add `DELETE /api/categories/{category_id}`:
     - `404` if category does not exist.
     - `400` if it is the last remaining category (`"Cannot delete the last remaining category."`).
     - Safely reassign all habits (active and archived) whose `LOWER(category) = LOWER(cat_name)` to the first remaining category (`ORDER BY id ASC`).
     - Return `{"deleted_id": int, "name": str, "reassigned_to": str, "reassigned_count": int}`.
2. **`tests/test_api.py`**:
   - Add `test_delete_category_reassigns_habits_and_blocks_last` testing:
     - deleting a category with active & archived habits reassigns them cleanly (zero deleted habits).
     - deleting nonexistent category returns `404`.
     - attempting to delete the last remaining category returns `400`.

### B. Frontend (`ui-design-architect`)
1. **`frontend/styles.css`**:
   - Fix `[data-chart-pane]` specificity with `section [data-chart-pane][data-visible="false"] { display: none !important; }` (under `@media (max-width: 1023px)` so desktop `@media (min-width: 1024px)` side-by-side layout stays cleanly controlled).
   - Add mobile anti-zoom rule (`@media (max-width: 639px) { input, select, textarea, .orbit-dropdown-trigger { font-size: 16px !important; } }`) — **no** `user-scalable=no` hack.
2. **`frontend/index.html`**:
   - Remove bare `flex` from `#rateChartPane` (`data-chart-pane="rate"` handles `display: flex`).
   - Upgrade `#habitModal`, `#archivedModal`, and `#categoryModal` to mobile-safe `flex flex-col max-h-[calc(100dvh-2rem)] sm:max-h-[90vh]` shells with non-scrolling header (`shrink-0`), scrollable body (`flex-1 min-h-0 overflow-y-auto overscroll-contain`), and sticky footer (`shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]`).
   - Upgrade `#categoryModal` to **"Categories"** management modal containing `#categoryManageList` (list with delete buttons) above the `#addCategoryForm` create form.
   - Ensure `#habitModal`, `#archivedModal`, `#categoryModal` all use `z-50` cleanly above `#pomodoroPlayer` (`z-40`).
   - Make modal close `×` buttons thumb-friendly (`p-2 touch-manipulation`).
3. **`frontend/js/api.js`**:
   - Add `deleteCategory(categoryId)` calling `DELETE /api/categories/${categoryId}`.
4. **`frontend/js/ui/modal.js` & `frontend/js/ui/archived_modal.js`**:
   - Lock/unlock `document.body.classList.toggle('overflow-hidden', anyOpen)` cleanly via a shared helper or consistent open/close calls so background scroll never stays stuck.
5. **`frontend/js/main.js`**:
   - Wire `renderCategoryManageList()` inside `openCategoryModal()` and after category create/delete.
   - Wire `handleDeleteCategory(categoryId, categoryName)` with `confirm()` explicitly stating habits will be safely moved (never deleted).
   - Reset `state.categoryFilter = 'All'` if the currently filtered category is deleted, then call `refreshDashboard()`.
   - Update `+ Category (N/5)` pill label to `Categories (N/5)` (always clickable even at 5/5 so users can open the modal to **delete** categories when full!).
   - Close modals on Escape key and backdrop tap reliably, restoring body scroll.

## Verification Gates
- `node --check` on every modified JS file (`api.js`, `modal.js`, `archived_modal.js`, `main.js`).
- Inline Node/DOM smoke check asserting:
  - `#rateChartPane` does NOT have Tailwind bare `flex` class overriding `[data-chart-pane]`.
  - `[data-chart-pane]` rules enforce strictly 1 visible pane on `<1024px` (`rate`, `streaks`, `time`).
  - Anti-zoom `@media (max-width: 639px)` rule sets `font-size: 16px` on inputs/selects/textareas and no `user-scalable=no` exists.
- `bash .gemini/hooks/verify-iteration.sh` (exit `0`).
- `docker compose up -d --build` + live HTTPS probes (`/` and `/api/widget/summary`).
- Independent `critic-agent` adversarial review before committing.
