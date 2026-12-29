const BASE_URL = "https://g15.tail41ba90.ts.net:8000";
const OPEN_URL_ON_TAP = true;

function buildHabitDeepLink(habitId) {
  if (!OPEN_URL_ON_TAP) return null;
  if (habitId === undefined || habitId === null) return null;
  const trimmed = String(habitId).trim();
  if (!trimmed) return null;
  return BASE_URL + "/?habit=" + encodeURIComponent(trimmed);
}

function buildBadgesDeepLink() {
  if (!OPEN_URL_ON_TAP) return null;
  return BASE_URL + "/?open=badges";
}

const THEME = {
  bg: new Color("#0f172a"),
  surface: new Color("#1e293b"),
  surfaceSoft: new Color("#1e293b", 0.78),
  text: new Color("#f8fafc"),
  muted: new Color("#94a3b8"),
  accent: new Color("#6366f1"),
  emerald: new Color("#10b981"),
  amber: new Color("#f59e0b"),
  danger: new Color("#f43f5e"),
  sky: new Color("#38bdf8"),
  trackHex: "#1e293b",
  accentHex: "#6366f1",
  emeraldHex: "#10b981",
};

const VISUAL_STATUSES = {
  thriving: true,
  at_risk: true,
  cracking: true,
  broken: true,
  shielded: true,
};

const VISUAL_STATUS_COLORS = {
  thriving: "#34d399",
  at_risk: "#fbbf24",
  cracking: "#fb7185",
  broken: "#f43f5e",
  shielded: "#38bdf8",
};

const MEDAL_MATERIALS = {
  iron: { rim: "#64748b", face: "#1e293b", hi: "#94a3b8", wing: "#475569", inner: "#0f172a" },
  bronze: { rim: "#b45309", face: "#451a03", hi: "#f59e0b", wing: "#92400e", inner: "#1c120b" },
  copper: { rim: "#c2410c", face: "#431407", hi: "#fb923c", wing: "#9a3412", inner: "#1c0f0a" },
  silver: { rim: "#cbd5e1", face: "#334155", hi: "#f8fafc", wing: "#64748b", inner: "#0f172a" },
  gold: { rim: "#eab308", face: "#713f12", hi: "#fef08a", wing: "#ca8a04", inner: "#1a1407" },
  platinum: { rim: "#e2e8f0", face: "#475569", hi: "#f1f5f9", wing: "#94a3b8", inner: "#0f172a" },
  obsidian: { rim: "#6366f1", face: "#1e1b4b", hi: "#a5b4fc", wing: "#4338ca", inner: "#0b0a1f" },
  diamond: { rim: "#38bdf8", face: "#0c4a6e", hi: "#bae6fd", wing: "#0284c7", inner: "#081c2b" },
};

const TIER_TO_MATERIAL = {
  spark: "iron",
  seed: "bronze",
  momentum: "copper",
  groove: "silver",
  automatic: "gold",
  cemented: "platinum",
  anchored: "obsidian",
  permanent: "diamond",
};

const CREST_TIER_BRACKETS = {
  spark: 1,
  iron: 1,
  seed: 1,
  bronze: 1,
  momentum: 2,
  copper: 2,
  groove: 2,
  silver: 2,
  automatic: 3,
  gold: 3,
  cemented: 3,
  platinum: 3,
  anchored: 4,
  obsidian: 4,
  permanent: 4,
  diamond: 4,
};

const MEDAL_FALLBACK_MATERIAL = {
  rim: "#475569",
  face: "#1e293b",
  hi: "#64748b",
  wing: "#334155",
  inner: "#0f172a",
};

const ACCENT_MAP = {
  indigo: "#6366f1",
  emerald: "#10b981",
  amber: "#f59e0b",
  sky: "#0ea5e9",
  rose: "#f43f5e",
  teal: "#14b8a6",
  coral: "#f97316",
  violet: "#8b5cf6",
  cyan: "#06b6d4",
  lime: "#84cc16",
  fuchsia: "#d946ef",
  pink: "#ec4899",
  purple: "#8b5cf6",
};

function accentColor(name) {
  const hex = ACCENT_MAP[String(name || "").toLowerCase()] || THEME.accentHex;
  return new Color(hex);
}

function truncateText(value, maxLen) {
  const str = String(value || "");
  if (str.length <= maxLen) return str;
  return str.slice(0, Math.max(1, maxLen - 1)).trim() + "…";
}

function drawProgressBar(width, height, pct, fillHex) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const ctx = new DrawContext();
  ctx.size = new Size(width, height);
  ctx.opaque = false;
  ctx.respectScreenScale = true;

  const radius = height / 2;

  const trackPath = new Path();
  trackPath.addRoundedRect(new Rect(0, 0, width, height), radius, radius);
  ctx.addPath(trackPath);
  ctx.setFillColor(new Color(THEME.trackHex));
  ctx.fillPath();

  if (clamped > 0) {
    const minFillWidth = height;
    const rawFillWidth = (width * clamped) / 100;
    const fillWidth = Math.min(width, Math.max(minFillWidth, rawFillWidth));
    const fillPath = new Path();
    fillPath.addRoundedRect(new Rect(0, 0, fillWidth, height), radius, radius);
    ctx.addPath(fillPath);
    ctx.setFillColor(new Color(fillHex));
    ctx.fillPath();
  }

  return ctx.getImage();
}

function formatLocalTime(date) {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return h + ":" + m;
}

function normalizeVisualStatus(rawStatus) {
  const key = String(rawStatus || "").trim().toLowerCase();
  return VISUAL_STATUSES[key] ? key : "thriving";
}

function getVisualState(data) {
  if (!data || !data.visual_state || typeof data.visual_state !== "object") {
    return null;
  }
  return {
    status: normalizeVisualStatus(data.visual_state.status),
    missed_days: Number(data.visual_state.missed_days) || 0,
    completion_ratio_today: Number(data.visual_state.completion_ratio_today) || 0,
    headline: String(data.visual_state.headline || "").trim(),
  };
}

function getFeaturedBadges(data) {
  if (!data || !Array.isArray(data.featured_badges)) {
    return [];
  }
  return data.featured_badges;
}

function findBadgeForHabit(featuredBadges, habit) {
  if (!Array.isArray(featuredBadges) || !habit) return null;
  const targetId = Number(habit.id);
  if (!isFinite(targetId)) return null;
  for (let i = 0; i < featuredBadges.length; i++) {
    const b = featuredBadges[i];
    if (b && Number(b.habit_id) === targetId) {
      return b;
    }
  }
  return null;
}

const MATERIAL_RANK = {
  iron: 1,
  bronze: 2,
  copper: 3,
  silver: 4,
  gold: 5,
  platinum: 6,
  obsidian: 7,
  diamond: 8,
};

function isRestDay(habit, badge) {
  if (badge && badge.is_rest_today) return true;
  const badgeText = String((habit && (habit.display_badge || habit.book_range_label)) || "")
    .trim()
    .toLowerCase();
  return badgeText === "rest";
}

function getHabitCardTheme(habit, badge) {
  if (isRestDay(habit, badge)) {
    return {
      key: "rest",
      cue: "REST",
      cueText: "REST",
      bgColor: new Color("#0c2438", 0.88),
      borderColor: new Color("#38bdf8", 0.72),
      borderWidth: 1.2,
      cueColor: THEME.sky,
      cueBg: new Color("#38bdf8", 0.16),
      titleColor: THEME.text,
      nameColor: THEME.text,
      mutedColor: new Color("#7dd3fc", 0.88),
      medalAlpha: 0.95,
    };
  }
  if (habit && habit.completed_today) {
    return {
      key: "done",
      cue: "DONE",
      cueText: "DONE",
      bgColor: new Color("#0d2820", 0.86),
      borderColor: new Color("#10b981", 0.68),
      borderWidth: 1.2,
      cueColor: new Color("#34d399"),
      cueBg: new Color("#10b981", 0.18),
      titleColor: THEME.muted,
      nameColor: THEME.muted,
      mutedColor: new Color("#6ee7b7", 0.88),
      medalAlpha: 1,
    };
  }
  const state = String((badge && badge.state) || "").toLowerCase();
  if (state === "lost") {
    return {
      key: "lost",
      cue: "LOST",
      cueText: "LOST",
      bgColor: new Color("#141922", 0.88),
      borderColor: new Color("#475569", 0.78),
      borderWidth: 1.1,
      cueColor: THEME.muted,
      cueBg: new Color("#475569", 0.28),
      titleColor: new Color("#cbd5e1", 0.78),
      nameColor: new Color("#cbd5e1", 0.78),
      mutedColor: THEME.muted,
      medalAlpha: 0.62,
    };
  }
  if (state === "cracked") {
    return {
      key: "cracked",
      cue: "CRACK",
      cueText: "CRACK",
      bgColor: new Color("#271620", 0.88),
      borderColor: new Color("#fb7185", 0.74),
      borderWidth: 1.2,
      cueColor: new Color("#fb7185"),
      cueBg: new Color("#fb7185", 0.16),
      titleColor: THEME.text,
      nameColor: THEME.text,
      mutedColor: new Color("#fda4af", 0.88),
      medalAlpha: 0.92,
    };
  }
  return {
    key: "urgent",
    cue: "TODAY",
    cueText: "TODAY",
    bgColor: new Color("#211b15", 0.86),
    borderColor: new Color("#f59e0b", 0.68),
    borderWidth: 1.2,
    cueColor: new Color("#fbbf24"),
    cueBg: new Color("#f59e0b", 0.16),
    titleColor: THEME.text,
    nameColor: THEME.text,
    mutedColor: new Color("#fcd34d", 0.85),
    medalAlpha: 1,
  };
}

function shortenTierLabel(rawLabel) {
  const label = String(rawLabel || "").trim();
  if (!label) return "";
  if (label.toLowerCase() === "momentum") return "Mom.";
  return label;
}

function formatMedalProgressSubline(badge, habit) {
  if (isRestDay(habit, badge)) {
    return "Rest day active";
  }
  if (badge) {
    const state = String(badge.state || "active").toLowerCase();
    const comeback = Number(badge.comeback_progress) || 0;
    if (state === "lost" && comeback > 0) {
      return "Comeback " + comeback + "/3";
    }
    if (state === "lost") {
      return "Lost · complete to rebuild";
    }
    if (state === "cracked" && comeback > 0) {
      return "Comeback " + comeback + "/3";
    }
    const nextThreshold = Number(badge.next_threshold);
    const currentVal = Number(badge.current_value) || 0;
    const unit = badge.unit === "completions" ? "x" : "d";
    const nextLabel = shortenTierLabel(badge.next_tier_label);
    if (isFinite(nextThreshold) && nextThreshold > 0 && currentVal < nextThreshold) {
      if (nextLabel) {
        return currentVal + "/" + nextThreshold + unit + " → " + nextLabel;
      }
      return currentVal + "/" + nextThreshold + unit;
    }
    const tierLabel = String(badge.tier_label || "").trim();
    if (tierLabel) {
      const matRaw = String(badge.material || "Master").trim();
      const mat = matRaw.charAt(0).toUpperCase() + matRaw.slice(1);
      return tierLabel + " · " + mat;
    }
    const material = String(badge.material || "").trim();
    if (material) {
      return material.charAt(0).toUpperCase() + material.slice(1);
    }
  }
  const displayBadge = String(
    (habit && (habit.display_badge || habit.book_range_label)) || ""
  ).trim();
  if (displayBadge && displayBadge.toLowerCase() !== "rest") {
    return displayBadge;
  }
  const streak = Number(habit && habit.current_streak) || 0;
  const streakUnit = habit && habit.streak_unit === "weeks" ? "w" : "d";
  if (streak > 0) {
    return streak + streakUnit + " streak";
  }
  return "Start today";
}

function selectHighlightBadge(featuredBadges) {
  if (!Array.isArray(featuredBadges) || featuredBadges.length === 0) {
    return null;
  }

  let bestUpcoming = null;
  let bestRemaining = Infinity;
  let bestRatio = -1;

  let bestEarned = null;
  let bestRank = -1;
  let bestEarnedVal = -1;

  for (let i = 0; i < featuredBadges.length; i++) {
    const b = featuredBadges[i];
    if (!b || typeof b !== "object") continue;
    const state = String(b.state || "active").toLowerCase();
    const currentVal = Number(b.current_value) || 0;
    const nextThreshold = Number(b.next_threshold);

    if (
      state !== "lost" &&
      isFinite(nextThreshold) &&
      nextThreshold > 0 &&
      currentVal < nextThreshold
    ) {
      const remaining = nextThreshold - currentVal;
      const ratio = currentVal / nextThreshold;
      if (
        remaining < bestRemaining ||
        (remaining === bestRemaining && ratio > bestRatio)
      ) {
        bestUpcoming = b;
        bestRemaining = remaining;
        bestRatio = ratio;
      }
    }

    if (state !== "lost") {
      const matKey = String(b.material || "").trim().toLowerCase();
      const rank = MATERIAL_RANK[matKey] || 0;
      if (
        rank > bestRank ||
        (rank === bestRank && currentVal > bestEarnedVal)
      ) {
        bestEarned = b;
        bestRank = rank;
        bestEarnedVal = currentVal;
      }
    }
  }

  if (bestUpcoming) {
    const unit = bestUpcoming.unit === "completions" ? "x" : "d";
    const namePart = String(bestUpcoming.habit_name || "").trim();
    const nextLabel = shortenTierLabel(bestUpcoming.next_tier_label) || "next";
    const label = namePart
      ? "Next: " + truncateText(namePart, 12) + " · " + bestRemaining + unit + " to " + truncateText(nextLabel, 10)
      : "Next: " + bestRemaining + unit + " to " + truncateText(nextLabel, 12);
    return { label: label, badge: bestUpcoming };
  }

  if (bestEarned && (bestRank > 0 || bestEarned.tier_label)) {
    const matRaw = String(bestEarned.material || "").trim();
    const matLabel = matRaw
      ? matRaw.charAt(0).toUpperCase() + matRaw.slice(1)
      : String(bestEarned.tier_label || "Badge").trim();
    const val = Number(bestEarned.current_value) || 0;
    const unit = bestEarned.unit === "completions" ? "x" : "d";
    const label = val > 0 ? "Best: " + matLabel + " · " + val + unit : "Best: " + matLabel;
    return { label: label, badge: bestEarned };
  }

  return null;
}

function strokePolyline(ctx, points, hex, alpha, lineWidth) {
  if (!Array.isArray(points) || points.length < 2) return;
  const p = new Path();
  p.move(new Point(points[0][0], points[0][1]));
  for (let i = 1; i < points.length; i++) {
    p.addLine(new Point(points[i][0], points[i][1]));
  }
  ctx.addPath(p);
  ctx.setStrokeColor(new Color(hex, alpha));
  ctx.setLineWidth(lineWidth);
  ctx.strokePath();
}

function drawBands(ctx, width, height, hexes) {
  const bandCount = hexes.length;
  const bandH = height / bandCount;
  for (let i = 0; i < bandCount; i++) {
    ctx.setFillColor(new Color(hexes[i], 1));
    ctx.fillRect(new Rect(0, i * bandH, width, bandH + 1));
  }
}

function drawGlow(ctx, cx, cy, rx, ry, hex, alpha) {
  ctx.setFillColor(new Color(hex, alpha));
  ctx.fillEllipse(new Rect(cx - rx, cy - ry, rx * 2, ry * 2));
}

function drawBackgroundImage(status, width, height) {
  const w = Math.max(100, Math.min(676, Math.round(Number(width) || 676)));
  const h = Math.max(100, Math.min(708, Math.round(Number(height) || 708)));
  const mode = normalizeVisualStatus(status);
  const scale = Math.max(0.9, Math.min(2, Math.min(w, h) / 320));
  const cornerR = Math.round(Math.min(w, h) * 0.08);
  const inset = 1.5 * scale;

  const ctx = new DrawContext();
  ctx.size = new Size(w, h);
  ctx.opaque = true;
  ctx.respectScreenScale = false;

  if (mode === "thriving") {
    drawBands(ctx, w, h, ["#0b1324", "#0d1629", "#0e172a", "#0b1220"]);
    drawGlow(ctx, w * 0.9, h * 0.1, w * 0.48, h * 0.42, "#10b981", 0.14);
    drawGlow(ctx, w * 0.12, h * 0.88, w * 0.42, h * 0.36, "#06b6d4", 0.1);
    drawGlow(ctx, w * 0.55, h * 0.05, w * 0.34, h * 0.28, "#6366f1", 0.1);

    ctx.setStrokeColor(new Color("#34d399", 0.12));
    ctx.setLineWidth(1.5 * scale);
    ctx.strokeEllipse(new Rect(w * 0.62, -h * 0.18, w * 0.56, w * 0.56));
    ctx.setStrokeColor(new Color("#6366f1", 0.09));
    ctx.setLineWidth(1 * scale);
    ctx.strokeEllipse(new Rect(-w * 0.24, h * 0.64, w * 0.54, w * 0.54));
  } else if (mode === "at_risk") {
    drawBands(ctx, w, h, ["#141522", "#12131f", "#13131e", "#0f111a"]);
    drawGlow(ctx, w * 0.86, h * 0.14, w * 0.46, h * 0.38, "#f59e0b", 0.14);
    drawGlow(ctx, w * 0.2, h * 0.95, w * 0.55, h * 0.3, "#d97706", 0.08);

    const rim = new Path();
    rim.addRoundedRect(new Rect(inset, inset, w - inset * 2, h - inset * 2), cornerR, cornerR);
    ctx.addPath(rim);
    ctx.setStrokeColor(new Color("#f59e0b", 0.24));
    ctx.setLineWidth(2 * scale);
    ctx.strokePath();

    const barOffset = Math.max(1.5, 3 * scale);
    strokePolyline(ctx, [[0, h - barOffset], [w, h - barOffset]], "#fbbf24", 0.35, 3 * scale);
  } else if (mode === "cracking") {
    drawBands(ctx, w, h, ["#18141f", "#16121b", "#14131c", "#11121a"]);
    drawGlow(ctx, w * 0.9, h * 0.08, w * 0.42, h * 0.34, "#f43f5e", 0.09);
    drawGlow(ctx, w * 0.1, h * 0.9, w * 0.36, h * 0.3, "#f59e0b", 0.07);

    // Subtle hairline corner cracks (top-right and bottom-left)
    const trMain = [
      [w, h * 0.06],
      [w * 0.92, h * 0.13],
      [w * 0.89, h * 0.2],
      [w * 0.83, h * 0.26],
      [w * 0.8, h * 0.33],
    ];
    const trBranch = [
      [w * 0.89, h * 0.2],
      [w * 0.84, h * 0.19],
      [w * 0.78, h * 0.21],
    ];
    const blMain = [
      [0, h * 0.86],
      [w * 0.09, h * 0.81],
      [w * 0.14, h * 0.74],
      [w * 0.21, h * 0.72],
    ];

    strokePolyline(ctx, trMain, "#090b12", 0.85, 2.5 * scale);
    strokePolyline(ctx, trMain, "#fb7185", 0.52, 1.3 * scale);
    strokePolyline(ctx, trBranch, "#090b12", 0.8, 2 * scale);
    strokePolyline(ctx, trBranch, "#f59e0b", 0.42, 1.1 * scale);

    strokePolyline(ctx, blMain, "#090b12", 0.8, 2.2 * scale);
    strokePolyline(ctx, blMain, "#fb7185", 0.42, 1.1 * scale);

    const frame = new Path();
    frame.addRoundedRect(new Rect(inset, inset, w - inset * 2, h - inset * 2), cornerR, cornerR);
    ctx.addPath(frame);
    ctx.setStrokeColor(new Color("#64748b", 0.28));
    ctx.setLineWidth(1.5 * scale);
    ctx.strokePath();
  } else if (mode === "broken") {
    drawBands(ctx, w, h, ["#0f1117", "#111319", "#0e1015", "#0b0d12"]);
    drawGlow(ctx, w * 0.85, h * 0.12, w * 0.45, h * 0.36, "#9f1239", 0.12);
    drawGlow(ctx, w * 0.15, h * 0.88, w * 0.44, h * 0.36, "#334155", 0.18);

    // Heavier multi-branch corner cracks
    const c1 = [
      [w, h * 0.04],
      [w * 0.9, h * 0.11],
      [w * 0.86, h * 0.21],
      [w * 0.76, h * 0.29],
      [w * 0.71, h * 0.38],
    ];
    const c1b1 = [
      [w * 0.86, h * 0.21],
      [w * 0.79, h * 0.18],
      [w * 0.72, h * 0.21],
      [w * 0.66, h * 0.19],
    ];
    const c1b2 = [
      [w * 0.76, h * 0.29],
      [w * 0.78, h * 0.37],
      [w * 0.75, h * 0.43],
    ];
    const c2 = [
      [0, h * 0.16],
      [w * 0.08, h * 0.22],
      [w * 0.12, h * 0.3],
      [w * 0.19, h * 0.34],
    ];
    const c2b = [
      [w * 0.08, h * 0.22],
      [w * 0.14, h * 0.2],
      [w * 0.18, h * 0.23],
    ];
    const c3 = [
      [0, h * 0.88],
      [w * 0.1, h * 0.8],
      [w * 0.17, h * 0.76],
      [w * 0.23, h * 0.69],
      [w * 0.31, h * 0.66],
    ];
    const c3b = [
      [w * 0.17, h * 0.76],
      [w * 0.24, h * 0.8],
      [w * 0.28, h * 0.84],
    ];

    const heavy = [c1, c2, c3];
    const branches = [c1b1, c1b2, c2b, c3b];
    for (let i = 0; i < heavy.length; i++) {
      strokePolyline(ctx, heavy[i], "#05070b", 0.95, 3.8 * scale);
      strokePolyline(ctx, heavy[i], "#64748b", 0.72, 2 * scale);
      strokePolyline(ctx, heavy[i], "#f43f5e", 0.32, 1 * scale);
    }
    for (let i = 0; i < branches.length; i++) {
      strokePolyline(ctx, branches[i], "#05070b", 0.9, 2.8 * scale);
      strokePolyline(ctx, branches[i], "#64748b", 0.58, 1.4 * scale);
    }

    const border = new Path();
    border.addRoundedRect(new Rect(inset, inset, w - inset * 2, h - inset * 2), cornerR, cornerR);
    ctx.addPath(border);
    ctx.setStrokeColor(new Color("#334155", 0.55));
    ctx.setLineWidth(2 * scale);
    ctx.strokePath();
  } else {
    // shielded (Rest Day active — zero cracks)
    drawBands(ctx, w, h, ["#0c1a27", "#0c1722", "#0d1724", "#0b1420"]);
    drawGlow(ctx, w * 0.86, h * 0.14, w * 0.48, h * 0.4, "#38bdf8", 0.16);
    drawGlow(ctx, w * 0.16, h * 0.86, w * 0.42, h * 0.36, "#6366f1", 0.12);

    // Subtle frosted border tint
    const frost = new Path();
    frost.addRoundedRect(new Rect(inset, inset, w - inset * 2, h - inset * 2), cornerR, cornerR);
    ctx.addPath(frost);
    ctx.setStrokeColor(new Color("#38bdf8", 0.38));
    ctx.setLineWidth(2.5 * scale);
    ctx.strokePath();

    // Drawn shield emblem accent in top-right corner
    const sx = w * 0.84;
    const sy = h * 0.12;
    const sr = Math.min(w, h) * 0.085;
    const shield = new Path();
    shield.move(new Point(sx, sy - sr));
    shield.addLine(new Point(sx + sr * 0.82, sy - sr * 0.55));
    shield.addLine(new Point(sx + sr * 0.72, sy + sr * 0.28));
    shield.addLine(new Point(sx, sy + sr * 0.95));
    shield.addLine(new Point(sx - sr * 0.72, sy + sr * 0.28));
    shield.addLine(new Point(sx - sr * 0.82, sy - sr * 0.55));
    shield.closeSubpath();
    ctx.addPath(shield);
    ctx.setFillColor(new Color("#38bdf8", 0.09));
    ctx.fillPath();

    ctx.addPath(shield);
    ctx.setStrokeColor(new Color("#38bdf8", 0.28));
    ctx.setLineWidth(1.5 * scale);
    ctx.strokePath();

    ctx.setStrokeColor(new Color("#38bdf8", 0.12));
    ctx.setLineWidth(1 * scale);
    ctx.strokeEllipse(new Rect(sx - sr * 1.45, sy - sr * 1.45, sr * 2.9, sr * 2.9));
  }

  return ctx.getImage();
}

function buildPolygonPath(points) {
  const p = new Path();
  if (!Array.isArray(points) || points.length === 0) return p;
  p.move(new Point(points[0][0], points[0][1]));
  for (let i = 1; i < points.length; i++) {
    p.addLine(new Point(points[i][0], points[i][1]));
  }
  p.closeSubpath();
  return p;
}

function resolveCrestBracket(badge) {
  const tierKey = String((badge && badge.tier_id) || "").trim().toLowerCase();
  if (tierKey && CREST_TIER_BRACKETS[tierKey]) {
    return CREST_TIER_BRACKETS[tierKey];
  }
  const matKey = String((badge && badge.material) || "").trim().toLowerCase();
  if (matKey && CREST_TIER_BRACKETS[matKey]) {
    return CREST_TIER_BRACKETS[matKey];
  }
  return 1;
}

function resolveMedalPalette(badge) {
  const state = String((badge && badge.state) || "active").toLowerCase();
  if (state === "lost") {
    return MEDAL_FALLBACK_MATERIAL;
  }
  const matKey = String((badge && badge.material) || "").trim().toLowerCase();
  if (matKey && MEDAL_MATERIALS[matKey]) {
    return MEDAL_MATERIALS[matKey];
  }
  const tierKey = String((badge && badge.tier_id) || "").trim().toLowerCase();
  const mappedMat = TIER_TO_MATERIAL[tierKey];
  if (mappedMat && MEDAL_MATERIALS[mappedMat]) {
    return MEDAL_MATERIALS[mappedMat];
  }
  return MEDAL_FALLBACK_MATERIAL;
}

function shieldPoints(cx, cy, rx, topY, shoulderY, lowerY, bottomY) {
  return [
    [cx, topY],
    [cx + rx, shoulderY],
    [cx + rx * 0.92, lowerY],
    [cx, bottomY],
    [cx - rx * 0.92, lowerY],
    [cx - rx, shoulderY],
  ];
}

const MEDAL_IMAGE_CACHE = {};

function drawMedalImage(badge, size, fallbackEmoji) {
  const pixelSize = Math.max(24, Math.min(88, Math.round(Number(size) || 88)));
  const s = pixelSize;
  const emoji = String((badge && badge.emoji) || fallbackEmoji || "⭐").trim() || "⭐";
  const tierIdOrMaterial =
    badge && badge.tier_id !== undefined && badge.tier_id !== null && String(badge.tier_id).trim() !== ""
      ? String(badge.tier_id).trim().toLowerCase()
      : String((badge && badge.material) || "").trim().toLowerCase();
  const state = String((badge && badge.state) || "active").trim().toLowerCase();
  const isRest = Boolean(badge && badge.is_rest_today);
  const cacheKey = [emoji, tierIdOrMaterial, state, isRest ? "1" : "0", pixelSize].join("|");
  if (Object.prototype.hasOwnProperty.call(MEDAL_IMAGE_CACHE, cacheKey)) {
    return MEDAL_IMAGE_CACHE[cacheKey];
  }

  const isLost = state === "lost" && !isRest;
  const isCracked = state === "cracked" && !isRest;
  const bracket = resolveCrestBracket(badge);
  const palette = resolveMedalPalette(badge);
  const strokeUnit = Math.max(1, s / 44);
  const cx = s / 2;
  const cy = s * 0.51;

  const ctx = new DrawContext();
  ctx.size = new Size(s, s);
  ctx.opaque = false;
  ctx.respectScreenScale = false;

  // Rest-day cool-blue frosted bezel aura (zero cracks)
  if (isRest) {
    drawGlow(ctx, cx, cy, s * 0.44, s * 0.44, "#38bdf8", 0.24);
    ctx.setStrokeColor(new Color("#7dd3fc", 0.48));
    ctx.setLineWidth(1.4 * strokeUnit);
    ctx.strokeEllipse(new Rect(s * 0.08, s * 0.09, s * 0.84, s * 0.84));
  }

  // Tier-escalating side accents / wings
  const wingColor = isRest ? "#38bdf8" : (isLost ? "#334155" : palette.wing);
  const wingHi = isRest ? "#bae6fd" : (isLost ? "#64748b" : palette.hi);
  if (bracket === 2) {
    // Double-beveled crest side corner flanges
    const leftFlange = buildPolygonPath([
      [cx - s * 0.36, cy - s * 0.14],
      [cx - s * 0.45, cy - s * 0.08],
      [cx - s * 0.43, cy + s * 0.08],
      [cx - s * 0.34, cy + s * 0.12],
    ]);
    const rightFlange = buildPolygonPath([
      [cx + s * 0.36, cy - s * 0.14],
      [cx + s * 0.45, cy - s * 0.08],
      [cx + s * 0.43, cy + s * 0.08],
      [cx + s * 0.34, cy + s * 0.12],
    ]);
    ctx.addPath(leftFlange);
    ctx.setFillColor(new Color(wingColor, isLost ? 0.65 : 0.95));
    ctx.fillPath();
    ctx.addPath(leftFlange);
    ctx.setStrokeColor(new Color(wingHi, isLost ? 0.3 : 0.72));
    ctx.setLineWidth(0.9 * strokeUnit);
    ctx.strokePath();

    ctx.addPath(rightFlange);
    ctx.setFillColor(new Color(wingColor, isLost ? 0.65 : 0.95));
    ctx.fillPath();
    ctx.addPath(rightFlange);
    ctx.setStrokeColor(new Color(wingHi, isLost ? 0.3 : 0.72));
    ctx.setLineWidth(0.9 * strokeUnit);
    ctx.strokePath();
  } else if (bracket >= 3) {
    // Ornate winged side accents (Gold / Platinum / Obsidian / Diamond)
    const wingSpan = bracket === 4 ? 0.48 : 0.45;
    const leftUpperWing = buildPolygonPath([
      [cx - s * 0.28, cy - s * 0.18],
      [cx - s * wingSpan, cy - s * 0.28],
      [cx - s * (wingSpan - 0.04), cy - s * 0.06],
      [cx - s * 0.3, cy + s * 0.04],
    ]);
    const rightUpperWing = buildPolygonPath([
      [cx + s * 0.28, cy - s * 0.18],
      [cx + s * wingSpan, cy - s * 0.28],
      [cx + s * (wingSpan - 0.04), cy - s * 0.06],
      [cx + s * 0.3, cy + s * 0.04],
    ]);
    const wings = [leftUpperWing, rightUpperWing];
    if (bracket === 4) {
      wings.push(
        buildPolygonPath([
          [cx - s * 0.31, cy - s * 0.02],
          [cx - s * 0.47, cy + s * 0.02],
          [cx - s * 0.4, cy + s * 0.18],
          [cx - s * 0.27, cy + s * 0.18],
        ]),
        buildPolygonPath([
          [cx + s * 0.31, cy - s * 0.02],
          [cx + s * 0.47, cy + s * 0.02],
          [cx + s * 0.4, cy + s * 0.18],
          [cx + s * 0.27, cy + s * 0.18],
        ])
      );
    }
    for (let i = 0; i < wings.length; i++) {
      ctx.addPath(wings[i]);
      ctx.setFillColor(new Color(wingColor, isLost ? 0.55 : 0.96));
      ctx.fillPath();
      ctx.addPath(wings[i]);
      ctx.setStrokeColor(new Color(wingHi, isLost ? 0.28 : 0.85));
      ctx.setLineWidth(0.95 * strokeUnit);
      ctx.strokePath();
    }
  }

  // Outer beveled hexagon / pointed shield crest
  const topY = bracket === 4 ? cy - s * 0.36 : cy - s * 0.38;
  const rx = s * (bracket >= 3 ? 0.34 : 0.36);
  const shoulderY = cy - s * 0.2;
  const lowerY = cy + s * 0.14;
  const bottomY = cy + s * 0.4;

  const outerPts = shieldPoints(cx, cy, rx, topY, shoulderY, lowerY, bottomY);
  const outerPath = buildPolygonPath(outerPts);
  ctx.addPath(outerPath);
  ctx.setFillColor(new Color(isRest ? "#0ea5e9" : palette.rim, isLost ? 0.72 : 1));
  ctx.fillPath();

  // Metallic top-edge bevel highlight facets
  const topLeftBevel = buildPolygonPath([
    outerPts[0],
    outerPts[5],
    [cx - rx * 0.72, shoulderY + s * 0.03],
    [cx, topY + s * 0.075],
  ]);
  ctx.addPath(topLeftBevel);
  ctx.setFillColor(new Color(isRest ? "#e0f2fe" : palette.hi, isLost ? 0.25 : 0.65));
  ctx.fillPath();

  const topRightBevel = buildPolygonPath([
    outerPts[0],
    outerPts[1],
    [cx + rx * 0.72, shoulderY + s * 0.03],
    [cx, topY + s * 0.075],
  ]);
  ctx.addPath(topRightBevel);
  ctx.setFillColor(new Color(isRest ? "#bae6fd" : palette.hi, isLost ? 0.18 : 0.4));
  ctx.fillPath();

  // Crisp outer rim stroke
  ctx.addPath(outerPath);
  ctx.setStrokeColor(new Color(isRest ? "#7dd3fc" : palette.hi, isLost ? 0.35 : 0.88));
  ctx.setLineWidth(1.2 * strokeUnit);
  ctx.strokePath();

  // Inner dark plate polygon
  const innerPts = shieldPoints(
    cx,
    cy,
    rx * 0.76,
    topY + s * 0.075,
    shoulderY + s * 0.035,
    lowerY - s * 0.02,
    bottomY - s * 0.075
  );
  const innerPath = buildPolygonPath(innerPts);
  ctx.addPath(innerPath);
  ctx.setFillColor(new Color(isRest ? "#082032" : palette.inner, isLost ? 0.88 : 0.96));
  ctx.fillPath();

  // Subtle double-bevel contour on Bracket 2+
  if (bracket >= 2) {
    ctx.addPath(innerPath);
    ctx.setStrokeColor(new Color(isRest ? "#38bdf8" : palette.rim, isLost ? 0.3 : 0.72));
    ctx.setLineWidth(0.95 * strokeUnit);
    ctx.strokePath();
  }

  // Inner radiance ring on Bracket 3+ (Gold / Platinum / Obsidian / Diamond)
  if (bracket >= 3 && !isLost) {
    const ringR = s * 0.25;
    ctx.setStrokeColor(new Color(isRest ? "#7dd3fc" : palette.hi, 0.36));
    ctx.setLineWidth(1.0 * strokeUnit);
    ctx.strokeEllipse(new Rect(cx - ringR, cy - ringR, ringR * 2, ringR * 2));
  }

  // Bracket 1 top notch; Bracket 4 crown / gem spike
  if (bracket === 1) {
    const notch = buildPolygonPath([
      [cx, topY - s * 0.05],
      [cx + s * 0.055, topY + s * 0.025],
      [cx, topY + s * 0.07],
      [cx - s * 0.055, topY + s * 0.025],
    ]);
    ctx.addPath(notch);
    ctx.setFillColor(new Color(isRest ? "#bae6fd" : palette.hi, isLost ? 0.35 : 0.9));
    ctx.fillPath();
  } else if (bracket === 4) {
    const crown = buildPolygonPath([
      [cx, s * 0.03],
      [cx + s * 0.085, topY + s * 0.035],
      [cx, topY + s * 0.085],
      [cx - s * 0.085, topY + s * 0.035],
    ]);
    ctx.addPath(crown);
    ctx.setFillColor(new Color(isRest ? "#38bdf8" : palette.hi, isLost ? 0.4 : 0.98));
    ctx.fillPath();
    ctx.addPath(crown);
    ctx.setStrokeColor(new Color("#ffffff", isLost ? 0.2 : 0.75));
    ctx.setLineWidth(0.8 * strokeUnit);
    ctx.strokePath();
  }

  // Real habit emoji centered dead-on inside the crest plate
  const emojiFontSize = Math.max(12, Math.round(s * 0.38));
  ctx.setFont(Font.systemFont(emojiFontSize));
  ctx.setTextAlignedCenter();
  ctx.setTextColor(new Color(isLost ? "#94a3b8" : "#f8fafc", isLost ? 0.48 : 1));
  const boxH = Math.round(emojiFontSize * 1.25);
  const boxY = Math.round(cy - boxH * 0.5);
  ctx.drawTextInRect(emoji, new Rect(0, boxY, s, boxH));

  // Status overlays (strictly suppressed on Rest day)
  if (isCracked) {
    ctx.addPath(innerPath);
    ctx.setFillColor(new Color("#090d16", 0.24));
    ctx.fillPath();

    const crack = [
      [cx + s * 0.2, topY + s * 0.04],
      [cx + s * 0.05, cy - s * 0.1],
      [cx + s * 0.11, cy + s * 0.02],
      [cx - s * 0.06, cy + s * 0.18],
      [cx - s * 0.14, bottomY - s * 0.05],
    ];
    strokePolyline(ctx, crack, "#05070b", 0.92, 1.8 * strokeUnit);
    strokePolyline(ctx, crack, "#fb7185", 0.88, 0.85 * strokeUnit);
  } else if (isLost) {
    // Dimmed stone wash over center emoji
    ctx.addPath(innerPath);
    ctx.setFillColor(new Color("#0f172a", 0.42));
    ctx.fillPath();

    const crackA = [
      [cx - s * 0.24, shoulderY],
      [cx - s * 0.03, cy - s * 0.02],
      [cx + s * 0.06, cy + s * 0.08],
      [cx + s * 0.24, lowerY + s * 0.08],
    ];
    const crackB = [
      [cx + s * 0.22, shoulderY + s * 0.02],
      [cx + s * 0.02, cy + s * 0.02],
      [cx - s * 0.2, lowerY + s * 0.05],
    ];
    strokePolyline(ctx, crackA, "#05070b", 0.92, 1.8 * strokeUnit);
    strokePolyline(ctx, crackA, "#64748b", 0.78, 0.85 * strokeUnit);
    strokePolyline(ctx, crackB, "#05070b", 0.88, 1.5 * strokeUnit);
    strokePolyline(ctx, crackB, "#94a3b8", 0.55, 0.75 * strokeUnit);
  }

  const img = ctx.getImage();
  MEDAL_IMAGE_CACHE[cacheKey] = img;
  return img;
}

function formatMedalLabel(badge) {
  if (!badge) return "—";
  if (badge.is_rest_today) return "Rest";
  const state = String(badge.state || "active").toLowerCase();
  const comeback = Number(badge.comeback_progress) || 0;
  if (state === "lost") {
    return comeback > 0 ? "Lost " + comeback + "/3" : "Lost";
  }
  if (state === "cracked" && comeback > 0) {
    return comeback + "/3";
  }
  const tierLabel = String(badge.tier_label || "").trim();
  const unitSuffix = badge.unit === "completions" ? "" : "d";
  const currentVal = Number(badge.current_value) || 0;
  if (tierLabel) {
    if (currentVal > 0 && unitSuffix) {
      return truncateText(tierLabel + " " + currentVal + unitSuffix, 13);
    }
    return truncateText(tierLabel, 13);
  }
  const material = String(badge.material || "").trim();
  if (material) return truncateText(material, 13);
  const nextThreshold = Number(badge.next_threshold);
  if (isFinite(nextThreshold) && nextThreshold > 0) {
    return currentVal + "/" + nextThreshold;
  }
  return "—";
}

function medalLabelColor(badge) {
  if (!badge) return THEME.muted;
  if (badge.is_rest_today) return THEME.sky;
  const state = String(badge.state || "active").toLowerCase();
  if (state === "lost") return THEME.muted;
  if (state === "cracked") return THEME.danger;
  return THEME.text;
}

function addMedalShelf(parent, featuredBadges, habits) {
  const items = Array.isArray(featuredBadges) ? featuredBadges.slice(0, 4) : [];
  if (items.length === 0) return;

  const emojiByHabitId = {};
  if (Array.isArray(habits)) {
    for (let h = 0; h < habits.length; h++) {
      const habit = habits[h];
      if (habit && habit.id !== undefined && habit.id !== null && habit.emoji) {
        emojiByHabitId[String(habit.id)] = String(habit.emoji);
      }
    }
  }

  const shelf = parent.addStack();
  shelf.layoutHorizontally();
  shelf.centerAlignContent();
  shelf.setPadding(5, 8, 5, 8);
  shelf.backgroundColor = new Color("#0f172a", 0.58);
  shelf.cornerRadius = 10;
  shelf.spacing = 6;
  const badgesUrl = buildBadgesDeepLink();
  if (badgesUrl) {
    shelf.url = badgesUrl;
  }

  for (let i = 0; i < items.length; i++) {
    const badge = items[i];
    const slot = shelf.addStack();
    slot.layoutVertically();
    slot.centerAlignContent();
    slot.spacing = 2;

    const fallbackEmoji =
      badge && badge.habit_id !== undefined && badge.habit_id !== null
        ? emojiByHabitId[String(badge.habit_id)]
        : "";
    const iconImg = drawMedalImage(badge, 64, fallbackEmoji);
    const iconRow = slot.addStack();
    iconRow.layoutHorizontally();
    iconRow.addSpacer();
    const imgEl = iconRow.addImage(iconImg);
    imgEl.imageSize = new Size(26, 26);
    iconRow.addSpacer();

    const lblRow = slot.addStack();
    lblRow.layoutHorizontally();
    lblRow.addSpacer();
    const lbl = lblRow.addText(formatMedalLabel(badge));
    lbl.font = Font.semiboldSystemFont(8);
    lbl.textColor = medalLabelColor(badge);
    lbl.lineLimit = 1;
    lblRow.addSpacer();
  }
}

function buildBadgeByHabitId(featuredBadges) {
  const map = {};
  if (!Array.isArray(featuredBadges)) return map;
  for (let i = 0; i < featuredBadges.length; i++) {
    const b = featuredBadges[i];
    if (b && b.habit_id !== undefined && b.habit_id !== null) {
      map[String(b.habit_id)] = b;
    }
  }
  return map;
}

function getHabitPriorityRank(habit, badge) {
  if (isRestDay(habit, badge)) return 4;
  if (habit && habit.completed_today) return 3;
  const state = String((badge && badge.state) || "").trim().toLowerCase();
  if (state === "lost") return 0;
  if (state === "cracked") return 1;
  return 2;
}

function prioritizeHabitsForWidget(habits, badgeByHabitId) {
  if (!Array.isArray(habits) || habits.length === 0) return [];
  const indexed = [];
  for (let i = 0; i < habits.length; i++) {
    const h = habits[i];
    let badge = null;
    if (Array.isArray(badgeByHabitId)) {
      badge = findBadgeForHabit(badgeByHabitId, h);
    } else if (badgeByHabitId && typeof badgeByHabitId === "object" && h && h.id !== undefined && h.id !== null) {
      badge = badgeByHabitId[String(h.id)] || null;
    }
    indexed.push({
      habit: h,
      rank: getHabitPriorityRank(h, badge),
      index: i,
    });
  }
  indexed.sort(function (a, b) {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.index - b.index;
  });
  const sorted = [];
  for (let j = 0; j < indexed.length; j++) {
    sorted.push(indexed[j].habit);
  }
  return sorted;
}

function createBaseWidget(visualStatus, width, height) {
  const w = new ListWidget();
  w.backgroundColor = THEME.bg;
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
  if (visualStatus) {
    w.backgroundImage = drawBackgroundImage(visualStatus, width || 676, height || 708);
  }
  return w;
}

const CACHE_FILE_NAME = "orbit-widget-cache.json";

function getCachePath() {
  const fm = FileManager.local();
  return fm.joinPath(fm.documentsDirectory(), CACHE_FILE_NAME);
}

function saveCache(summary) {
  try {
    const fm = FileManager.local();
    const payload = { savedAt: Date.now(), summary: summary };
    fm.writeString(getCachePath(), JSON.stringify(payload));
  } catch (err) {
    console.error("Widget cache save failed: " + err);
  }
}

function loadCache() {
  try {
    const fm = FileManager.local();
    const path = getCachePath();
    if (!fm.fileExists(path)) return null;
    const raw = fm.readString(path);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.summary) return null;
    const savedAt = Number(parsed.savedAt);
    if (!isFinite(savedAt) || savedAt <= 0) return null;
    return { savedAt: savedAt, summary: parsed.summary };
  } catch (err) {
    console.error("Widget cache load failed: " + err);
    return null;
  }
}

function buildErrorWidget(isSmall, badgeText, headingText, detail) {
  const w = createBaseWidget();
  w.url = BASE_URL;
  w.setPadding(isSmall ? 12 : 14, isSmall ? 12 : 16, isSmall ? 12 : 14, isSmall ? 12 : 16);

  const header = w.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();
  const title = header.addText("Orbit");
  title.font = Font.boldSystemFont(isSmall ? 13 : 15);
  title.textColor = THEME.text;
  header.addSpacer();
  const badge = header.addText(badgeText || "OFFLINE");
  badge.font = Font.boldSystemFont(9);
  badge.textColor = THEME.danger;

  w.addSpacer(isSmall ? 6 : 8);

  const statusText = w.addText(headingText || "Cannot reach Orbit");
  statusText.font = Font.semiboldSystemFont(isSmall ? 12 : 13);
  statusText.textColor = THEME.text;

  w.addSpacer(4);

  const urlText = w.addText(BASE_URL);
  urlText.font = Font.systemFont(isSmall ? 9 : 10);
  urlText.textColor = THEME.muted;
  urlText.lineLimit = isSmall ? 2 : 1;

  w.addSpacer(isSmall ? 6 : 8);

  const hint = w.addText(
    detail || "Check that Tailscale is connected on 5G/Wi-Fi and the Orbit server is running."
  );
  hint.font = Font.systemFont(isSmall ? 9 : 10);
  hint.textColor = THEME.muted;
  hint.lineLimit = isSmall ? 3 : 2;

  w.addSpacer();

  const tapHint = w.addText("Tap to open Orbit");
  tapHint.font = Font.mediumSystemFont(9);
  tapHint.textColor = THEME.accent;

  return w;
}

function addHabitRow(parent, habit, isSmall) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  const habitUrl = habit ? buildHabitDeepLink(habit.id) : null;
  if (habitUrl) {
    row.url = habitUrl;
  }

  const indicatorSize = isSmall ? 10 : 11;
  const emojiSize = isSmall ? 10 : 11;
  const nameSize = isSmall ? 10 : 11;
  const streakSize = isSmall ? 9 : 10;

  const dotColor = habit.completed_today ? THEME.emerald : accentColor(habit.color);
  const indicatorText = habit.completed_today ? "✓" : "○";
  const indicator = row.addText(indicatorText);
  indicator.font = Font.boldSystemFont(indicatorSize);
  indicator.textColor = dotColor;

  row.addSpacer(isSmall ? 4 : 6);

  const emoji = row.addText(String(habit.emoji || "•"));
  emoji.font = Font.systemFont(emojiSize);

  row.addSpacer(isSmall ? 3 : 5);

  const badgeLabel = String(habit.display_badge || habit.book_range_label || "").trim();
  const displayName = !isSmall && badgeLabel
    ? truncateText(habit.name, 14) + " · " + badgeLabel
    : truncateText(habit.name, isSmall ? 14 : 24);
  const name = row.addText(displayName);
  name.font = Font.mediumSystemFont(nameSize);
  name.textColor = habit.completed_today ? THEME.muted : THEME.text;
  name.lineLimit = 1;

  row.addSpacer();

  const streak = Number(habit.current_streak) || 0;
  const streakSuffix = habit.streak_unit === "weeks" ? "w" : "d";
  if (streak > 0) {
    const streakLabel = row.addText(String(streak) + streakSuffix);
    streakLabel.font = Font.semiboldSystemFont(streakSize);
    streakLabel.textColor = habit.completed_today ? THEME.emerald : THEME.accent;
  }
}

function addHabitGridCard(parent, habit, cardWidth, cardHeight, badge, compact) {
  const theme = getHabitCardTheme(habit, badge);
  const medalBadge = badge || {
    habit_id: habit.id,
    theme: "orbit",
    material: null,
    state: "active",
    emoji: habit.emoji,
  };
  const isCompact = !!compact;
  const medalDisplay = isCompact ? 20 : 24;
  const medalPx = isCompact ? 48 : 56;

  const card = parent.addStack();
  card.layoutHorizontally();
  card.centerAlignContent();
  card.setPadding(isCompact ? 3 : 4, 6, isCompact ? 3 : 4, 6);
  card.backgroundColor = theme.bgColor;
  card.borderColor = theme.borderColor;
  card.borderWidth = theme.borderWidth;
  card.cornerRadius = isCompact ? 9 : 10;
  card.size = new Size(cardWidth, cardHeight);
  const habitUrl = habit ? buildHabitDeepLink(habit.id) : null;
  if (habitUrl) {
    card.url = habitUrl;
  }

  const medalEl = card.addImage(drawMedalImage(medalBadge, medalPx, habit.emoji));
  medalEl.imageSize = new Size(medalDisplay, medalDisplay);

  card.addSpacer(isCompact ? 5 : 6);

  const textStack = card.addStack();
  textStack.layoutVertically();
  textStack.spacing = isCompact ? 0.5 : 1;

  const topRow = textStack.addStack();
  topRow.layoutHorizontally();
  topRow.centerAlignContent();

  const name = topRow.addText(truncateText(habit.name, 11));
  name.font = Font.semiboldSystemFont(isCompact ? 9.5 : 10);
  name.textColor = theme.nameColor;
  name.lineLimit = 1;

  topRow.addSpacer();

  const cuePill = topRow.addStack();
  cuePill.layoutHorizontally();
  cuePill.centerAlignContent();
  cuePill.setPadding(1, 3, 1, 3);
  cuePill.backgroundColor = theme.cueBg;
  cuePill.cornerRadius = 4;

  const cueLbl = cuePill.addText(theme.cueText);
  cueLbl.font = Font.boldSystemFont(6);
  cueLbl.textColor = theme.cueColor;
  cueLbl.lineLimit = 1;

  const subText = formatMedalProgressSubline(badge, habit);
  const sub = textStack.addText(truncateText(subText, 19));
  sub.font = Font.mediumSystemFont(isCompact ? 7.5 : 8);
  sub.textColor = theme.mutedColor;
  sub.lineLimit = 1;

  return card;
}

function addMediumHabitCard(parent, habit, badge, cardWidth, cardHeight) {
  const theme = getHabitCardTheme(habit, badge);
  const medalBadge = badge || {
    habit_id: habit.id,
    theme: "orbit",
    material: null,
    state: "active",
    emoji: habit.emoji,
  };

  const card = parent.addStack();
  card.layoutHorizontally();
  card.centerAlignContent();
  card.setPadding(5, 7, 5, 7);
  card.backgroundColor = theme.bgColor;
  card.borderColor = theme.borderColor;
  card.borderWidth = theme.borderWidth;
  card.cornerRadius = 10;
  card.size = new Size(cardWidth, cardHeight);
  const habitUrl = habit ? buildHabitDeepLink(habit.id) : null;
  if (habitUrl) {
    card.url = habitUrl;
  }

  const medalEl = card.addImage(drawMedalImage(medalBadge, 56, habit.emoji));
  medalEl.imageSize = new Size(24, 24);

  card.addSpacer(6);

  const textStack = card.addStack();
  textStack.layoutVertically();
  textStack.spacing = 2;

  const topRow = textStack.addStack();
  topRow.layoutHorizontally();
  topRow.centerAlignContent();

  const name = topRow.addText(truncateText(habit.name, 11));
  name.font = Font.semiboldSystemFont(10);
  name.textColor = theme.nameColor;
  name.lineLimit = 1;

  topRow.addSpacer();

  const cuePill = topRow.addStack();
  cuePill.layoutHorizontally();
  cuePill.centerAlignContent();
  cuePill.setPadding(1, 4, 1, 4);
  cuePill.backgroundColor = theme.cueBg;
  cuePill.cornerRadius = 4;

  const cueLbl = cuePill.addText(theme.cueText);
  cueLbl.font = Font.boldSystemFont(6.5);
  cueLbl.textColor = theme.cueColor;
  cueLbl.lineLimit = 1;

  const subText = formatMedalProgressSubline(badge, habit);
  const sub = textStack.addText(truncateText(subText, 19));
  sub.font = Font.mediumSystemFont(8);
  sub.textColor = theme.mutedColor;
  sub.lineLimit = 1;

  return card;
}

function findTargetHabit(habits, rawParam) {
  if (!Array.isArray(habits) || !rawParam) return null;
  const trimmed = String(rawParam).trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  for (let i = 0; i < habits.length; i++) {
    const h = habits[i];
    if (!h) continue;
    if (h.id !== undefined && h.id !== null && String(h.id) === trimmed) {
      return h;
    }
  }
  for (let i = 0; i < habits.length; i++) {
    const h = habits[i];
    if (!h) continue;
    if (String(h.name || "").trim().toLowerCase() === lower) {
      return h;
    }
  }
  return null;
}

function addWidgetFooterTimestamp(footer, isSmall, cacheMeta) {
  const isCached = !!(cacheMeta && isFinite(Number(cacheMeta.savedAt)));
  if (isCached) {
    const cachedTime = formatLocalTime(new Date(Number(cacheMeta.savedAt)));
    const cachedLabel = isSmall ? "Cached · " + cachedTime : "Cached · " + cachedTime;
    const cachedText = footer.addText(cachedLabel);
    cachedText.font = Font.systemFont(isSmall ? 8 : 9);
    cachedText.textColor = THEME.amber;
    cachedText.lineLimit = 1;
  } else {
    const updatedTime = formatLocalTime(new Date());
    const updatedLabel = isSmall ? "Updated " + updatedTime : "Updated " + updatedTime;
    const updatedText = footer.addText(updatedLabel);
    updatedText.font = Font.systemFont(isSmall ? 8 : 9);
    updatedText.textColor = THEME.muted;
    updatedText.lineLimit = 1;
  }
}

function buildSingleHabitSmallWidget(habit, cacheMeta, visualState, featuredBadges) {
  const status = visualState ? visualState.status : "thriving";
  const w = createBaseWidget(status, 316, 316);
  if (OPEN_URL_ON_TAP) {
    w.url = buildHabitDeepLink(habit && habit.id) || BASE_URL + "/";
  }
  w.setPadding(12, 12, 11, 12);

  const isDone = !!habit.completed_today;
  const matchedBadge = findBadgeForHabit(featuredBadges, habit);
  const cardTheme = getHabitCardTheme(habit, matchedBadge);
  const smallCueLabel = cardTheme.key === "cracked" ? "CRACKING" : cardTheme.cueText;
  const medalBadge = matchedBadge || {
    habit_id: habit.id,
    theme: "orbit",
    material: null,
    state: "active",
    emoji: habit.emoji,
  };

  // Header: Orbit label + status text on left, large crisp ranked crest top-right
  const header = w.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();

  const headerLeft = header.addStack();
  headerLeft.layoutVertically();
  headerLeft.spacing = 2;

  const brand = headerLeft.addText("Orbit");
  brand.font = Font.boldSystemFont(11);
  brand.textColor = THEME.muted;

  const statusPill = headerLeft.addStack();
  statusPill.layoutHorizontally();
  statusPill.centerAlignContent();
  statusPill.setPadding(1, 5, 1, 5);
  statusPill.backgroundColor = cardTheme.cueBg;
  statusPill.cornerRadius = 5;

  const statusText = statusPill.addText(smallCueLabel);
  statusText.font = Font.boldSystemFont(8);
  statusText.textColor = cardTheme.cueColor;
  statusText.lineLimit = 1;

  header.addSpacer();

  const medalImg = drawMedalImage(medalBadge, 88, habit.emoji);
  const medalEl = header.addImage(medalImg);
  medalEl.imageSize = new Size(38, 38);

  w.addSpacer(6);

  // Habit name (hero crest already displays the habit's real emoji)
  const titleRow = w.addStack();
  titleRow.layoutHorizontally();
  titleRow.centerAlignContent();
  titleRow.spacing = 4;

  const name = titleRow.addText(truncateText(habit.name, 26));
  name.font = Font.boldSystemFont(13);
  name.textColor = THEME.text;
  name.lineLimit = 2;

  w.addSpacer(6);

  // Concise medal progress sub-line
  const progressLine = formatMedalProgressSubline(matchedBadge, habit);
  const badgeLabel = String(habit.display_badge || habit.book_range_label || "").trim();
  if (matchedBadge) {
    const progressEl = w.addText(truncateText(progressLine, 24));
    progressEl.font = Font.semiboldSystemFont(10);
    progressEl.textColor = cardTheme.mutedColor;
    progressEl.lineLimit = 1;
    w.addSpacer(3);
  } else if (badgeLabel) {
    const badgeText = w.addText(badgeLabel);
    badgeText.font = Font.semiboldSystemFont(11);
    badgeText.textColor = habit.is_finished ? THEME.emerald : THEME.accent;
    badgeText.lineLimit = 1;
    w.addSpacer(3);
  }

  // Streak line with proper d/w unit
  const streak = Number(habit.current_streak) || 0;
  const streakSuffix = habit.streak_unit === "weeks" ? "w" : "d";
  const streakMsg = streak > 0
    ? "🔥 " + streak + streakSuffix + " streak"
    : isDone
      ? "Logged today"
      : "Not done yet";
  const streakEl = w.addText(streakMsg);
  streakEl.font = Font.mediumSystemFont(11);
  streakEl.textColor = streak > 0 ? (isDone ? THEME.emerald : THEME.text) : THEME.muted;
  streakEl.lineLimit = 1;

  w.addSpacer();

  // Compact footer timestamp
  const footer = w.addStack();
  footer.layoutHorizontally();
  footer.centerAlignContent();
  footer.addSpacer();
  addWidgetFooterTimestamp(footer, true, cacheMeta);

  return w;
}

function buildMediumWidget(safeData, cacheMeta, visualState, featuredBadges) {
  const habits = Array.isArray(safeData.habits) ? safeData.habits : [];
  const visualStatus = visualState ? visualState.status : "thriving";
  const statusHex = VISUAL_STATUS_COLORS[visualStatus] || "#94a3b8";
  const badgeByHabitId = buildBadgeByHabitId(featuredBadges);
  const prioritizedHabits = prioritizeHabitsForWidget(habits, badgeByHabitId);

  const w = createBaseWidget(visualStatus, 676, 316);
  if (OPEN_URL_ON_TAP) {
    w.url = BASE_URL + "/";
  }
  w.setPadding(10, 12, 9, 12);

  const todayCompleted = Number(safeData.today_completed) || 0;
  const todayTotal = Number(safeData.today_total) || 0;
  const todayPct = Math.max(0, Math.min(100, Number(safeData.today_pct) || 0));
  const isComplete = todayTotal > 0 && todayPct >= 100;
  const kpiColor = isComplete ? THEME.emerald : THEME.text;
  const visibleHabits = prioritizedHabits.slice(0, 4);
  const overflowCount = Math.max(0, habits.length - visibleHabits.length);

  // Compact single-row header: Orbit + urgent status pill + overflow chip + KPI ratio
  const header = w.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();
  const badgesUrl = buildBadgesDeepLink();
  if (badgesUrl) {
    header.url = badgesUrl;
  }

  const brand = header.addText("Orbit");
  brand.font = Font.boldSystemFont(13);
  brand.textColor = THEME.text;

  if (visualState && visualState.headline) {
    header.addSpacer(6);
    const pill = header.addStack();
    pill.layoutHorizontally();
    pill.centerAlignContent();
    pill.setPadding(2, 6, 2, 6);
    pill.backgroundColor = new Color(statusHex, 0.16);
    pill.cornerRadius = 6;
    if (badgesUrl) {
      pill.url = badgesUrl;
    }

    const dot = pill.addText("●");
    dot.font = Font.systemFont(6);
    dot.textColor = new Color(statusHex);

    pill.addSpacer(3);

    const pillText = pill.addText(truncateText(visualState.headline, overflowCount > 0 ? 22 : 30));
    pillText.font = Font.semiboldSystemFont(8.5);
    pillText.textColor = new Color(statusHex);
    pillText.lineLimit = 1;
  }

  header.addSpacer();

  if (overflowCount > 0) {
    const morePill = header.addStack();
    morePill.layoutHorizontally();
    morePill.centerAlignContent();
    morePill.setPadding(2, 5, 2, 5);
    morePill.backgroundColor = new Color("#334155", 0.55);
    morePill.cornerRadius = 5;

    const moreText = morePill.addText("+" + overflowCount + " more");
    moreText.font = Font.semiboldSystemFont(7.5);
    moreText.textColor = THEME.muted;
    moreText.lineLimit = 1;

    header.addSpacer(6);
  }

  const kpi = header.addText(todayCompleted + "/" + todayTotal);
  kpi.font = Font.boldSystemFont(12);
  kpi.textColor = kpiColor;

  w.addSpacer(7);

  // 2x2 per-habit visual cards (up to 4 habits)
  if (visibleHabits.length === 0) {
    const empty = w.addText("No active habits yet");
    empty.font = Font.systemFont(11);
    empty.textColor = THEME.muted;
  } else {
    const gridStack = w.addStack();
    gridStack.layoutVertically();
    gridStack.spacing = 6;

    const cardWidth = 148;
    const cardHeight = 40;
    for (let i = 0; i < visibleHabits.length; i += 2) {
      const pairRow = gridStack.addStack();
      pairRow.layoutHorizontally();
      pairRow.spacing = 8;

      const leftHabit = visibleHabits[i];
      const leftBadge = findBadgeForHabit(featuredBadges, leftHabit);
      addMediumHabitCard(pairRow, leftHabit, leftBadge, cardWidth, cardHeight);

      if (i + 1 < visibleHabits.length) {
        const rightHabit = visibleHabits[i + 1];
        const rightBadge = findBadgeForHabit(featuredBadges, rightHabit);
        addMediumHabitCard(pairRow, rightHabit, rightBadge, cardWidth, cardHeight);
      } else {
        const placeholder = pairRow.addStack();
        placeholder.layoutHorizontally();
        placeholder.size = new Size(cardWidth, cardHeight);
        placeholder.addSpacer();
      }
    }
  }

  w.addSpacer();

  // Slim single-line footer: medal highlight + timestamp
  const footer = w.addStack();
  footer.layoutHorizontally();
  footer.centerAlignContent();

  const highlight = selectHighlightBadge(featuredBadges);
  if (highlight && highlight.label) {
    const hlText = footer.addText(truncateText(highlight.label, 34));
    hlText.font = Font.semiboldSystemFont(9);
    hlText.textColor = THEME.muted;
    hlText.lineLimit = 1;
  } else {
    const topStreak = Number(safeData.top_streak) || 0;
    const topStreakUnit = safeData.top_streak_unit === "w" ? "w" : "d";
    const topHabit = String(safeData.top_streak_habit || "").trim();
    const fallbackMsg = topStreak > 0
      ? "🔥 " + topStreak + topStreakUnit + " · " + truncateText(topHabit, 22)
      : "Start a streak today";
    const fText = footer.addText(fallbackMsg);
    fText.font = Font.mediumSystemFont(9);
    fText.textColor = isComplete ? THEME.emerald : THEME.muted;
    fText.lineLimit = 1;
  }

  footer.addSpacer();
  addWidgetFooterTimestamp(footer, false, cacheMeta);

  return w;
}

function buildWidget(data, isSmall, isLarge, cacheMeta, widgetParam) {
  const safeData = data && typeof data === "object" ? data : {};
  const habits = Array.isArray(safeData.habits) ? safeData.habits : [];
  const visualState = getVisualState(safeData);
  const visualStatus = visualState ? visualState.status : "thriving";
  const featuredBadges = getFeaturedBadges(safeData);

  if (isSmall) {
    const targetHabit = findTargetHabit(habits, widgetParam);
    if (targetHabit) {
      return buildSingleHabitSmallWidget(targetHabit, cacheMeta, visualState, featuredBadges);
    }
  }

  if (!isSmall && !isLarge) {
    return buildMediumWidget(safeData, cacheMeta, visualState, featuredBadges);
  }

  const bgWidth = isLarge ? 676 : 316;
  const bgHeight = isLarge ? 708 : 316;
  const w = createBaseWidget(visualStatus, bgWidth, bgHeight);
  if (OPEN_URL_ON_TAP) {
    w.url = BASE_URL + "/";
  }
  if (isLarge) {
    w.setPadding(12, 14, 10, 14);
  } else {
    w.setPadding(isSmall ? 12 : 13, isSmall ? 12 : 16, isSmall ? 10 : 12, isSmall ? 12 : 16);
  }

  const todayCompleted = Number(safeData.today_completed) || 0;
  const todayTotal = Number(safeData.today_total) || 0;
  const todayPct = Math.max(0, Math.min(100, Number(safeData.today_pct) || 0));
  const isComplete = todayTotal > 0 && todayPct >= 100;
  const barHex = isComplete ? THEME.emeraldHex : THEME.accentHex;
  const kpiColor = isComplete ? THEME.emerald : THEME.text;
  const badgeByHabitId = buildBadgeByHabitId(featuredBadges);
  const prioritizedHabits = prioritizeHabitsForWidget(habits, badgeByHabitId);
  const isDenseLarge = isLarge && habits.length >= 7;
  const maxHabits = isLarge ? (isDenseLarge ? 10 : 6) : isSmall ? 3 : 6;
  const visibleHabits = prioritizedHabits.slice(0, maxHabits);
  const overflowCount = Math.max(0, habits.length - visibleHabits.length);

  // Header
  const header = w.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();

  const brand = header.addText("Orbit");
  brand.font = Font.boldSystemFont(isSmall ? 13 : 15);
  brand.textColor = THEME.text;

  if (!isSmall && safeData.date) {
    header.addSpacer(8);
    const dateText = header.addText(String(safeData.date));
    dateText.font = Font.systemFont(10);
    dateText.textColor = THEME.muted;
  }

  header.addSpacer();

  const kpiText = isSmall
    ? todayCompleted + "/" + todayTotal
    : todayCompleted + "/" + todayTotal + " · " + todayPct + "%";
  const kpi = header.addText(kpiText);
  kpi.font = Font.boldSystemFont(12);
  kpi.textColor = kpiColor;

  if (isSmall) {
    const pctLine = w.addText(todayPct + "% done");
    pctLine.font = Font.systemFont(9);
    pctLine.textColor = isComplete ? THEME.emerald : THEME.muted;
  }

  // Compact visual-state headline pill on Large widget
  if (isLarge && visualState && visualState.headline) {
    w.addSpacer(4);
    const statusHex = VISUAL_STATUS_COLORS[visualState.status] || "#94a3b8";
    const headlinePill = w.addStack();
    headlinePill.layoutHorizontally();
    headlinePill.centerAlignContent();
    headlinePill.setPadding(2, 7, 2, 7);
    headlinePill.backgroundColor = new Color(statusHex, 0.14);
    headlinePill.cornerRadius = 6;
    const badgesUrl = buildBadgesDeepLink();
    if (badgesUrl) {
      headlinePill.url = badgesUrl;
    }

    const headlineDot = headlinePill.addText("●");
    headlineDot.font = Font.systemFont(7);
    headlineDot.textColor = new Color(statusHex);

    headlinePill.addSpacer(4);

    const headlineText = headlinePill.addText(truncateText(visualState.headline, 44));
    headlineText.font = Font.semiboldSystemFont(9);
    headlineText.textColor = new Color(statusHex);
    headlineText.lineLimit = 1;
  }

  w.addSpacer(isLarge ? 5 : 6);

  // Rounded pill progress bar
  const barWidth = isSmall ? 130 : 300;
  const barHeight = isLarge ? 7 : isSmall ? 7 : 8;
  const barImg = drawProgressBar(barWidth, barHeight, todayPct, barHex);
  const barEl = w.addImage(barImg);
  barEl.imageSize = new Size(barWidth, barHeight);
  barEl.cornerRadius = barHeight / 2;

  w.addSpacer(isLarge ? 8 : isSmall ? 7 : 8);

  // Habits list / 2-column grid (Large)
  if (visibleHabits.length === 0) {
    const empty = w.addText("No active habits yet");
    empty.font = Font.systemFont(isSmall ? 10 : 11);
    empty.textColor = THEME.muted;
  } else if (isLarge) {
    const gridStack = w.addStack();
    gridStack.layoutVertically();
    gridStack.spacing = isDenseLarge ? 4 : 7;

    const cardWidth = 148;
    const cardHeight = isDenseLarge ? 32 : 42;
    for (let i = 0; i < visibleHabits.length; i += 2) {
      const pairRow = gridStack.addStack();
      pairRow.layoutHorizontally();
      pairRow.spacing = 8;

      addHabitGridCard(
        pairRow,
        visibleHabits[i],
        cardWidth,
        cardHeight,
        findBadgeForHabit(featuredBadges, visibleHabits[i]),
        isDenseLarge
      );

      if (i + 1 < visibleHabits.length) {
        addHabitGridCard(
          pairRow,
          visibleHabits[i + 1],
          cardWidth,
          cardHeight,
          findBadgeForHabit(featuredBadges, visibleHabits[i + 1]),
          isDenseLarge
        );
      } else {
        const placeholder = pairRow.addStack();
        placeholder.layoutHorizontally();
        placeholder.size = new Size(cardWidth, cardHeight);
        placeholder.addSpacer();
      }
    }
  } else {
    const listStack = w.addStack();
    listStack.layoutVertically();
    listStack.spacing = isSmall ? 4 : 3;
    for (let i = 0; i < visibleHabits.length; i++) {
      addHabitRow(listStack, visibleHabits[i], isSmall);
    }
  }

  w.addSpacer();

  // Slim Medal Shelf footer on Large widget (up to 4 featured badges)
  if (isLarge && featuredBadges.length > 0) {
    addMedalShelf(w, featuredBadges, habits);
    w.addSpacer(4);
  }

  // Footer
  const footer = w.addStack();
  footer.layoutHorizontally();
  footer.centerAlignContent();

  if (overflowCount > 0 && isLarge) {
    const moreChip = footer.addStack();
    moreChip.layoutHorizontally();
    moreChip.centerAlignContent();
    moreChip.setPadding(2, 6, 2, 6);
    moreChip.backgroundColor = new Color("#334155", 0.6);
    moreChip.cornerRadius = 6;

    const moreLbl = moreChip.addText("+" + overflowCount + " more in Orbit");
    moreLbl.font = Font.semiboldSystemFont(8);
    moreLbl.textColor = THEME.muted;
    moreLbl.lineLimit = 1;
  } else {
    const topStreak = Number(safeData.top_streak) || 0;
    const topStreakUnit = safeData.top_streak_unit === "w" ? "w" : "d";
    const topHabit = String(safeData.top_streak_habit || "").trim();

    if (topStreak > 0) {
      const footerMsg = isSmall
        ? "🔥 " + topStreak + topStreakUnit + " best"
        : "🔥 " + topStreak + topStreakUnit + " · " + truncateText(topHabit, 26);
      const fText = footer.addText(footerMsg);
      fText.font = Font.mediumSystemFont(isSmall ? 9 : 10);
      fText.textColor = isComplete ? THEME.emerald : THEME.muted;
      fText.lineLimit = 1;
    } else {
      const fText = footer.addText("Start a streak today");
      fText.font = Font.mediumSystemFont(isSmall ? 9 : 10);
      fText.textColor = THEME.muted;
      fText.lineLimit = 1;
    }
  }

  footer.addSpacer();
  const isCached = !!(cacheMeta && isFinite(Number(cacheMeta.savedAt)));
  if (isCached) {
    const cachedTime = formatLocalTime(new Date(Number(cacheMeta.savedAt)));
    const cachedLabel = isSmall ? "C " + cachedTime : "Cached · " + cachedTime;
    const cachedText = footer.addText(cachedLabel);
    cachedText.font = Font.systemFont(isSmall ? 8 : 9);
    cachedText.textColor = THEME.amber;
    cachedText.lineLimit = 1;
  } else {
    const updatedTime = formatLocalTime(new Date());
    const updatedLabel = isSmall ? updatedTime : "Updated " + updatedTime;
    const updatedText = footer.addText(updatedLabel);
    updatedText.font = Font.systemFont(isSmall ? 8 : 9);
    updatedText.textColor = THEME.muted;
    updatedText.lineLimit = 1;
  }

  return w;
}

function resolveWidgetFamily(rawFamily) {
  if (rawFamily === "small") return "small";
  if (rawFamily === "medium") return "medium";
  if (rawFamily === "large") return "large";
  if (rawFamily === "extraLarge") return "large";
  return "large";
}

function buildRenderErrorFallbackWidget(err) {
  const w = new ListWidget();
  w.backgroundColor = new Color("#0f172a");
  w.setPadding(12, 12, 12, 12);
  const rawMsg = err && err.message ? err.message : String(err || "Unknown error");
  const shortMsg = truncateText(rawMsg, 120);
  const msgText = w.addText("Habit Orbit — Render Error: " + shortMsg);
  msgText.font = Font.semiboldSystemFont(11);
  msgText.textColor = new Color("#f8fafc");
  return w;
}

let widget;

try {
  const rawFamily =
    typeof config !== "undefined" && config && config.widgetFamily
      ? String(config.widgetFamily).trim()
      : "large";
  const family = resolveWidgetFamily(rawFamily);
  const isSmallWidget = family === "small";
  const isLargeWidget = family === "large";
  const rawParam =
    typeof args !== "undefined" && args && typeof args.widgetParameter === "string"
      ? args.widgetParameter.trim()
      : "";

  let summary = null;
  let cacheMeta = null;
  let fetchFailed = false;
  let req = null;

  try {
    req = new Request(BASE_URL + "/api/widget/summary?_t=" + Date.now());
    req.timeoutInterval = 8;
    req.headers = { "Cache-Control": "no-cache", "Pragma": "no-cache" };
    summary = await req.loadJSON();
    saveCache(summary);
  } catch (err) {
    console.error("Widget fetch failed: " + err);
    const cached = loadCache();
    if (cached && cached.summary) {
      summary = cached.summary;
      cacheMeta = { savedAt: cached.savedAt };
    } else {
      fetchFailed = true;
      const statusCode =
        req && req.response && req.response.statusCode ? req.response.statusCode : null;
      const rawMsg = err && err.message ? err.message : String(err);
      const detail = statusCode
        ? "HTTP " + statusCode + " — " + truncateText(rawMsg, 72)
        : truncateText(rawMsg, 80);
      widget = buildErrorWidget(isSmallWidget, "OFFLINE", "Cannot reach Orbit", detail);
    }
  }

  if (!fetchFailed) {
    widget = buildWidget(summary || {}, isSmallWidget, isLargeWidget, cacheMeta, rawParam);
  }
} catch (err) {
  console.error("Widget render failed: " + err);
  widget = buildRenderErrorFallbackWidget(err);
}

if (typeof config !== "undefined" && config && config.runsInWidget) {
  Script.setWidget(widget);
} else {
  // Swap to presentSmall() or presentMedium() to preview other widget sizes.
  await widget.presentLarge();
}
Script.complete();
