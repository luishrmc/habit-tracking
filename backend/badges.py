"""Pure automaticity badge engine, 3-stage decay math, comeback loop, and visual state."""

from __future__ import annotations

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

from backend.models import (
    calculate_clean_streaks,
    calculate_streaks,
    parse_local_date,
)

BadgeState = Literal["active", "cracked", "lost"]
BadgeTheme = Literal["read", "run", "sleep", "hygiene", "orbit"]
OrbitVisualStatus = Literal["thriving", "at_risk", "cracking", "broken", "shielded"]


@dataclass(frozen=True)
class TierSpec:
    """Single rung on the 8-tier automaticity ladder."""

    tier_id: str
    material: str
    label: str
    threshold: int


TIER_LADDER: tuple[TierSpec, ...] = (
    TierSpec("spark", "Iron", "Spark", 3),
    TierSpec("seed", "Bronze", "Seed", 7),
    TierSpec("momentum", "Copper", "Momentum", 21),
    TierSpec("groove", "Silver", "Groove", 42),
    TierSpec("automatic", "Gold", "Automatic", 66),
    TierSpec("cemented", "Platinum", "Cemented", 106),
    TierSpec("anchored", "Obsidian", "Anchored", 180),
    TierSpec("permanent", "Diamond", "Permanent", 254),
)

TIER_BY_ID: dict[str, TierSpec] = {tier.tier_id: tier for tier in TIER_LADDER}
TIER_INDEX: dict[str, int] = {tier.tier_id: idx for idx, tier in enumerate(TIER_LADDER)}

COMEBACK_TIER_ID = "comeback"
COMEBACK_MATERIAL = "Comeback"
COMEBACK_LABEL = "Comeback"
COMEBACK_THRESHOLD = 3


def tier_rank_for_id(tier_id: str) -> int:
    """Return descending sort rank: permanent (8) highest -> spark (1) lowest, comeback (0)."""
    if tier_id in TIER_INDEX:
        return TIER_INDEX[tier_id] + 1
    if tier_id == COMEBACK_TIER_ID:
        return 0
    return -1


def tier_label_for_id(tier_id: str) -> str:
    """Return the human-readable label for an automaticity tier ID or comeback pin."""
    if tier_id == COMEBACK_TIER_ID:
        return COMEBACK_LABEL
    spec = TIER_BY_ID.get(tier_id)
    if spec is not None:
        return spec.label
    return tier_id.title()


def qualifying_tiers_for_badge(badge: EvaluatedBadge) -> list[TierSpec]:
    """Return all automaticity tiers up to and including best_tier_id and tier_id."""
    max_idx = -1
    for tid in (badge.best_tier_id, badge.tier_id):
        if tid and tid in TIER_INDEX:
            max_idx = max(max_idx, TIER_INDEX[tid])
    if max_idx < 0:
        return []
    return list(TIER_LADDER[: max_idx + 1])


def compute_tier_earned_cycles(
    *,
    habit_type: str,
    tier_id: str,
    threshold: int,
    completed_dates: Iterable[str],
    ref_date: date,
    rest_dates: Iterable[str] | None = None,
    slip_dates: Iterable[str] | None = None,
    start_date_str: str | None = None,
) -> int:
    """Deterministically count how many distinct earned cycles qualified for tier_id."""
    if habit_type == "scheduled":
        return 1

    rest_set = _parse_dates_le(rest_dates, ref_date)

    if habit_type == "clean_streak":
        slip_set = _parse_dates_le(slip_dates, ref_date)
        try:
            start = parse_local_date(start_date_str) if start_date_str else ref_date
        except ValueError:
            start = ref_date
        if start > ref_date:
            return 1
        runs: list[int] = []
        running = 0
        had_prior_slip = False
        comebacks = 0
        cursor = start
        while cursor <= ref_date:
            if cursor in rest_set:
                pass
            elif cursor in slip_set:
                if running > 0:
                    runs.append(running)
                    if had_prior_slip and running >= COMEBACK_THRESHOLD:
                        comebacks += 1
                running = 0
                had_prior_slip = True
            else:
                running += 1
            cursor += timedelta(days=1)
        if running > 0:
            runs.append(running)
            if had_prior_slip and running >= COMEBACK_THRESHOLD:
                comebacks += 1
        if tier_id == COMEBACK_TIER_ID:
            return max(1, comebacks)
        return max(1, sum(1 for length in runs if length >= threshold))

    comp_set = _parse_dates_le(completed_dates, ref_date)
    if not comp_set:
        return 1

    sorted_comp = sorted(comp_set)
    runs_with_gaps: list[tuple[int, int]] = []
    run_len = 1
    prior_gap = 0
    for idx in range(1, len(sorted_comp)):
        prev_day = sorted_comp[idx - 1]
        cur_day = sorted_comp[idx]
        gap = 0
        probe = prev_day + timedelta(days=1)
        while probe < cur_day:
            if probe not in rest_set:
                gap += 1
            probe += timedelta(days=1)
        if gap == 0:
            run_len += 1
        else:
            runs_with_gaps.append((prior_gap, run_len))
            prior_gap = gap
            run_len = 1
    runs_with_gaps.append((prior_gap, run_len))

    if tier_id == COMEBACK_TIER_ID:
        comebacks = sum(
            1
            for gap_before, length in runs_with_gaps
            if gap_before >= 3 and length >= COMEBACK_THRESHOLD
        )
        return max(1, comebacks)

    return max(1, sum(1 for _gap, length in runs_with_gaps if length >= threshold))

_THEME_RULES: tuple[tuple[BadgeTheme, tuple[str, ...], tuple[str, ...]], ...] = (
    (
        "read",
        ("read", "book", "page", "study", "learn", "journal", "write"),
        ("📚", "📖", "📕", "✍️", "📝"),
    ),
    (
        "run",
        (
            "run",
            "jog",
            "walk",
            "gym",
            "workout",
            "lift",
            "exercise",
            "stretch",
            "yoga",
            "bike",
            "cycle",
            "swim",
            "pushup",
            "cardio",
            "fitness",
        ),
        ("🏃", "🏋️", "🚴", "🏊", "🧘", "💪", "🚶"),
    ),
    (
        "sleep",
        ("sleep", "bed", "nap", "rest", "wind down", "lights out", "wake"),
        ("😴", "🛏️", "🌙", "⏰"),
    ),
    (
        "hygiene",
        (
            "floss",
            "brush",
            "teeth",
            "tooth",
            "shower",
            "skincare",
            "face",
            "hygiene",
            "water",
            "hydrate",
            "vitamin",
            "meds",
        ),
        ("🪥", "🦷", "🚿", "🧴", "💧", "💊"),
    ),
)

_THEME_PATTERNS: tuple[tuple[BadgeTheme, re.Pattern[str], tuple[str, ...]], ...] = tuple(
    (
        theme,
        re.compile(r"(?<!\w)(?:" + "|".join(re.escape(k) for k in keywords) + r")", re.IGNORECASE),
        emojis,
    )
    for theme, keywords, emojis in _THEME_RULES
)


@dataclass(frozen=True)
class EvaluatedVisualState:
    """Pure visual integrity state across all active habits for a given day."""

    status: OrbitVisualStatus
    missed_days: int
    completion_ratio_today: float
    headline: str


@dataclass(frozen=True)
class EvaluatedBadge:
    """Pure computed badge snapshot for a single habit."""

    habit_id: int
    name: str
    emoji: str
    color: str
    habit_type: str
    theme: BadgeTheme
    tier_id: str | None
    material: str | None
    tier_label: str | None
    best_tier_id: str | None
    best_material: str | None
    best_tier_label: str | None
    next_tier_id: str | None
    next_tier_label: str | None
    current_value: int
    best_value: int
    next_threshold: int | None
    progress_pct: int
    unit: Literal["days", "completions"]
    state: BadgeState
    missed_days: int
    comeback_progress: int
    is_rest_today: bool


@dataclass(frozen=True)
class EvaluatedBadgesSummary:
    """Aggregate counters across evaluated badges."""

    total_habits: int
    earned_count: int
    active_count: int
    cracked_count: int
    lost_count: int
    highest_tier_id: str | None
    highest_material: str | None
    highest_tier_label: str | None


def infer_badge_theme(name: str, emoji: str, habit_type: str) -> BadgeTheme:
    """Deterministically map a habit to one of the 5 visual badge themes."""
    if habit_type == "book":
        return "read"
    safe_name = name or ""
    safe_emoji = emoji or ""
    for theme, pattern, emojis in _THEME_PATTERNS:
        if any(em in safe_emoji for em in emojis):
            return theme
        if pattern.search(safe_name):
            return theme
    return "orbit"


def tier_for_value(value: int) -> TierSpec | None:
    """Return the highest tier whose threshold is <= value, or None if below Spark."""
    matched: TierSpec | None = None
    for tier in TIER_LADDER:
        if value >= tier.threshold:
            matched = tier
        else:
            break
    return matched


def next_tier_for_value(value: int) -> tuple[TierSpec | None, int, int]:
    """Return (next_tier, next_threshold, progress_pct) for a progress value."""
    max_threshold = TIER_LADDER[-1].threshold
    if value >= max_threshold:
        return None, max_threshold, 100
    for tier in TIER_LADDER:
        if value < tier.threshold:
            pct = max(0, min(100, round((max(0, value) / tier.threshold) * 100)))
            return tier, tier.threshold, pct
    return None, max_threshold, 100


def _drop_one_tier(tier: TierSpec | None) -> TierSpec | None:
    if tier is None:
        return None
    idx = TIER_INDEX[tier.tier_id]
    if idx <= 0:
        return None
    return TIER_LADDER[idx - 1]


def _parse_dates_le(raw_dates: Iterable[str] | None, ref_date: date) -> set[date]:
    if not raw_dates:
        return set()
    parsed_set: set[date] = set()
    for raw in raw_dates:
        try:
            parsed = parse_local_date(raw)
        except ValueError:
            continue
        if parsed <= ref_date:
            parsed_set.add(parsed)
    return parsed_set


def _count_missed_non_rest_days(
    comp_dates: set[date],
    rest_dates: set[date],
    ref_date: date,
) -> int:
    """Count consecutive non-rest missed days ending at ref_date after the last completion."""
    if not comp_dates:
        return 0
    last_completed = max(comp_dates)
    missed = 0
    cursor = ref_date
    while cursor > last_completed:
        if cursor not in rest_dates and cursor not in comp_dates:
            missed += 1
        cursor -= timedelta(days=1)
    return missed


def _count_clean_missed_days(
    slip_dates: set[date],
    rest_dates: set[date],
    ref_date: date,
) -> int:
    """Count consecutive non-rest slip days ending at ref_date."""
    missed = 0
    cursor = ref_date
    while True:
        if cursor in rest_dates:
            cursor -= timedelta(days=1)
            continue
        if cursor in slip_dates:
            missed += 1
            cursor -= timedelta(days=1)
            continue
        break
    return missed


def _had_prior_break_before_streak(
    comp_dates: set[date],
    rest_dates: set[date],
    ref_date: date,
    current_streak: int,
) -> bool:
    """Return True if a >=3 non-rest missed-day gap occurred immediately before the active run."""
    if current_streak <= 0 or current_streak > 3 or not comp_dates:
        return False
    # Walk back over the active streak (skipping rest days) to find the first day of this run.
    counted = 0
    cursor = ref_date
    if cursor not in comp_dates and cursor not in rest_dates:
        return False
    earliest_comp = min(comp_dates)
    while cursor >= earliest_comp and counted < current_streak:
        if cursor in rest_dates:
            cursor -= timedelta(days=1)
            continue
        if cursor in comp_dates:
            counted += 1
            run_start = cursor
            cursor -= timedelta(days=1)
            continue
        break
    else:
        run_start = cursor + timedelta(days=1)

    if counted == 0:
        return False

    prior_comp = [d for d in comp_dates if d < run_start]
    if not prior_comp:
        return False

    gap_days = 0
    probe = run_start - timedelta(days=1)
    prev_last = max(prior_comp)
    while probe > prev_last:
        if probe not in rest_dates and probe not in comp_dates:
            gap_days += 1
        probe -= timedelta(days=1)
    return gap_days >= 3


def _compute_comeback_progress(
    *,
    habit_type: str,
    state: BadgeState,
    best_tier: TierSpec | None,
    current_value: int,
    comp_dates: set[date],
    slip_dates: set[date],
    rest_dates: set[date],
    ref_date: date,
) -> int:
    """Compute comeback recovery progress (0..3 consecutive completions after a lost break)."""
    if best_tier is None or state != "active":
        return 0
    if current_value < 1 or current_value > 3:
        return 0
    if habit_type == "scheduled":
        return 0
    if habit_type == "clean_streak":
        if any(d <= ref_date for d in slip_dates):
            return current_value
        return 0
    if _had_prior_break_before_streak(comp_dates, rest_dates, ref_date, current_value):
        return current_value
    return 0


def evaluate_habit_badge(
    *,
    habit_id: int,
    name: str,
    emoji: str,
    color: str,
    habit_type: str,
    completed_dates: Iterable[str],
    ref_date: date,
    rest_dates: Iterable[str] | None = None,
    slip_dates: Iterable[str] | None = None,
    start_date_str: str | None = None,
    weekly_target: int = 1,
) -> EvaluatedBadge:
    """Evaluate a single habit's automaticity badge, decay state, and comeback progress."""
    theme = infer_badge_theme(name, emoji, habit_type)
    comp_set = _parse_dates_le(completed_dates, ref_date)
    rest_set = _parse_dates_le(rest_dates, ref_date)
    slip_set = _parse_dates_le(slip_dates, ref_date)

    comp_strs = {d.isoformat() for d in comp_set}
    rest_strs = {d.isoformat() for d in rest_set}
    slip_strs = {d.isoformat() for d in slip_set}
    is_rest_today = ref_date in rest_set

    unit: Literal["days", "completions"] = "days"
    if habit_type == "scheduled":
        unit = "completions"
        current_value = len(comp_set)
        best_value = current_value
        week_start = ref_date - timedelta(days=ref_date.weekday())
        week_comp = sum(1 for d in comp_set if week_start <= d <= ref_date)
        week_rest = sum(1 for d in rest_set if week_start <= d <= ref_date)
        eff_target = max(0, max(1, weekly_target) - week_rest)
        if eff_target == 0 or week_comp >= eff_target:
            missed_days = 0
        else:
            missed_days = _count_missed_non_rest_days(comp_set, rest_set, ref_date)
    elif habit_type == "clean_streak":
        effective_start = start_date_str or ref_date.isoformat()
        streaks = calculate_clean_streaks(
            effective_start, slip_strs, ref_date, rest_dates=rest_strs
        )
        current_value = streaks.current
        best_value = streaks.best
        missed_days = _count_clean_missed_days(slip_set, rest_set, ref_date)
    else:
        streaks = calculate_streaks(comp_strs, ref_date, rest_dates=rest_strs)
        current_value = streaks.current
        best_value = streaks.best
        missed_days = _count_missed_non_rest_days(comp_set, rest_set, ref_date)

    if missed_days == 0:
        state: BadgeState = "active"
    elif missed_days <= 2:
        state = "cracked"
    else:
        state = "lost"

    best_tier = tier_for_value(best_value)
    current_tier_raw = tier_for_value(current_value)

    if state == "lost":
        effective_tier = _drop_one_tier(best_tier)
    elif state == "cracked":
        effective_tier = current_tier_raw or best_tier
    else:
        effective_tier = current_tier_raw

    next_tier, next_threshold, progress_pct = next_tier_for_value(current_value)
    comeback_progress = _compute_comeback_progress(
        habit_type=habit_type,
        state=state,
        best_tier=best_tier,
        current_value=current_value,
        comp_dates=comp_set,
        slip_dates=slip_set,
        rest_dates=rest_set,
        ref_date=ref_date,
    )

    return EvaluatedBadge(
        habit_id=habit_id,
        name=name,
        emoji=emoji,
        color=color,
        habit_type=habit_type,
        theme=theme,
        tier_id=effective_tier.tier_id if effective_tier else None,
        material=effective_tier.material if effective_tier else None,
        tier_label=effective_tier.label if effective_tier else None,
        best_tier_id=best_tier.tier_id if best_tier else None,
        best_material=best_tier.material if best_tier else None,
        best_tier_label=best_tier.label if best_tier else None,
        next_tier_id=next_tier.tier_id if next_tier else None,
        next_tier_label=next_tier.label if next_tier else None,
        current_value=current_value,
        best_value=best_value,
        next_threshold=next_threshold,
        progress_pct=progress_pct,
        unit=unit,
        state=state,
        missed_days=missed_days,
        comeback_progress=comeback_progress,
        is_rest_today=is_rest_today,
    )


def compute_visual_state(
    badges: Sequence[EvaluatedBadge],
    today_completed: int,
    today_total: int,
    rested_today_count: int,
) -> EvaluatedVisualState:
    """Compute top-level Orbit integrity visual state from evaluated badges and today's progress."""
    if today_total > 0:
        completion_ratio_today = round(today_completed / today_total, 4)
    elif rested_today_count > 0:
        completion_ratio_today = 1.0
    else:
        completion_ratio_today = 0.0

    missed_days = max((b.missed_days for b in badges if not b.is_rest_today), default=0)

    if today_total == 0 and rested_today_count > 0:
        status: OrbitVisualStatus = "shielded"
        headline = "Shielded — rest day active"
    elif missed_days >= 3:
        status = "broken"
        headline = f"Orbit broken — {missed_days} missed days"
    elif missed_days >= 1:
        status = "cracking"
        suffix = "s" if missed_days != 1 else ""
        headline = f"Orbit cracking — {missed_days} missed day{suffix}"
    elif today_total > 0 and today_completed < today_total:
        remaining = today_total - today_completed
        suffix = "s" if remaining != 1 else ""
        status = "at_risk"
        headline = f"{remaining} habit{suffix} remaining today"
    else:
        status = "thriving"
        headline = "All systems in orbit"

    return EvaluatedVisualState(
        status=status,
        missed_days=missed_days,
        completion_ratio_today=completion_ratio_today,
        headline=headline,
    )


def summarize_badges(badges: Sequence[EvaluatedBadge]) -> EvaluatedBadgesSummary:
    """Compute aggregate summary counts and highest earned tier across all badges."""
    earned_count = sum(1 for b in badges if b.best_tier_id is not None)
    active_count = sum(1 for b in badges if b.state == "active")
    cracked_count = sum(1 for b in badges if b.state == "cracked")
    lost_count = sum(1 for b in badges if b.state == "lost")

    highest_tier: TierSpec | None = None
    for b in badges:
        if b.best_tier_id is None:
            continue
        candidate = TIER_BY_ID.get(b.best_tier_id)
        if candidate is None:
            continue
        if highest_tier is None or candidate.threshold > highest_tier.threshold:
            highest_tier = candidate

    return EvaluatedBadgesSummary(
        total_habits=len(badges),
        earned_count=earned_count,
        active_count=active_count,
        cracked_count=cracked_count,
        lost_count=lost_count,
        highest_tier_id=highest_tier.tier_id if highest_tier else None,
        highest_material=highest_tier.material if highest_tier else None,
        highest_tier_label=highest_tier.label if highest_tier else None,
    )


def select_featured_badges(
    badges: Sequence[EvaluatedBadge],
    limit: int = 4,
) -> list[EvaluatedBadge]:
    """Select top featured badges sorted by highest tier desc, earned first, value desc, id asc."""

    def _sort_key(b: EvaluatedBadge) -> tuple[int, int, int, int]:
        tier_id = b.tier_id or b.best_tier_id
        threshold = TIER_BY_ID[tier_id].threshold if tier_id and tier_id in TIER_BY_ID else -1
        earned_rank = 0 if b.tier_id is not None else 1
        return (-threshold, earned_rank, -b.current_value, b.habit_id)

    return sorted(badges, key=_sort_key)[:limit]
