const BASE_URL = "https://g15.tail41ba90.ts.net:8000";
const OPEN_URL_ON_TAP = false;

const THEME = {
  bg: new Color("#0f172a"),
  surface: new Color("#1e293b"),
  text: new Color("#f8fafc"),
  muted: new Color("#94a3b8"),
  accent: new Color("#6366f1"),
  emerald: new Color("#10b981"),
  amber: new Color("#f59e0b"),
  danger: new Color("#f43f5e"),
  trackHex: "#1e293b",
  accentHex: "#6366f1",
  emeraldHex: "#10b981",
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

function createBaseWidget() {
  const w = new ListWidget();
  w.backgroundColor = THEME.bg;
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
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

function addHabitGridCard(parent, habit, cardWidth, cardHeight) {
  const card = parent.addStack();
  card.layoutHorizontally();
  card.centerAlignContent();
  card.setPadding(6, 9, 6, 9);
  card.backgroundColor = THEME.surface;
  card.cornerRadius = 10;
  card.size = new Size(cardWidth, cardHeight);

  const dotColor = habit.completed_today ? THEME.emerald : accentColor(habit.color);
  const indicator = card.addText(habit.completed_today ? "✓" : "○");
  indicator.font = Font.boldSystemFont(11);
  indicator.textColor = dotColor;

  card.addSpacer(5);

  const emoji = card.addText(String(habit.emoji || "•"));
  emoji.font = Font.systemFont(11);

  card.addSpacer(4);

  const streak = Number(habit.current_streak) || 0;
  const streakSuffix = habit.streak_unit === "weeks" ? "w" : "d";
  const badgeLabel = String(habit.display_badge || habit.book_range_label || "").trim();
  const maxNameLen = streak > 0 ? 12 : 15;

  if (badgeLabel) {
    const textStack = card.addStack();
    textStack.layoutVertically();
    textStack.spacing = 1;

    const name = textStack.addText(truncateText(habit.name, maxNameLen));
    name.font = Font.mediumSystemFont(11);
    name.textColor = habit.completed_today ? THEME.muted : THEME.text;
    name.lineLimit = 1;

    const sub = textStack.addText(badgeLabel);
    sub.font = Font.semiboldSystemFont(9);
    sub.textColor = habit.is_finished ? THEME.emerald : THEME.accent;
    sub.lineLimit = 1;
  } else {
    const name = card.addText(truncateText(habit.name, maxNameLen));
    name.font = Font.mediumSystemFont(11);
    name.textColor = habit.completed_today ? THEME.muted : THEME.text;
    name.lineLimit = 1;
  }

  card.addSpacer();

  if (streak > 0) {
    const streakLabel = card.addText(String(streak) + streakSuffix);
    streakLabel.font = Font.semiboldSystemFont(10);
    streakLabel.textColor = habit.completed_today ? THEME.emerald : THEME.accent;
    streakLabel.lineLimit = 1;
  }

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

function buildSingleHabitSmallWidget(habit, cacheMeta) {
  const w = createBaseWidget();
  if (OPEN_URL_ON_TAP) {
    w.url = BASE_URL;
  }
  w.setPadding(12, 12, 11, 12);

  const isDone = !!habit.completed_today;
  const statusColor = isDone ? THEME.emerald : accentColor(habit.color);

  // Header: Orbit label + Done/Pending pill
  const header = w.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();

  const brand = header.addText("Orbit");
  brand.font = Font.boldSystemFont(11);
  brand.textColor = THEME.muted;

  header.addSpacer();

  const statusPill = header.addStack();
  statusPill.layoutHorizontally();
  statusPill.centerAlignContent();
  statusPill.setPadding(2, 6, 2, 6);
  statusPill.backgroundColor = THEME.surface;
  statusPill.cornerRadius = 6;

  const statusText = statusPill.addText(isDone ? "✓ Done" : "○ Pending");
  statusText.font = Font.semiboldSystemFont(9);
  statusText.textColor = statusColor;
  statusText.lineLimit = 1;

  w.addSpacer(8);

  // Hero emoji + habit name
  const titleRow = w.addStack();
  titleRow.layoutHorizontally();
  titleRow.centerAlignContent();
  titleRow.spacing = 6;

  const emoji = titleRow.addText(String(habit.emoji || "•"));
  emoji.font = Font.systemFont(20);

  const name = titleRow.addText(truncateText(habit.name, 26));
  name.font = Font.boldSystemFont(13);
  name.textColor = THEME.text;
  name.lineLimit = 2;

  w.addSpacer(6);

  // Badge (if present)
  const badgeLabel = String(habit.display_badge || habit.book_range_label || "").trim();
  if (badgeLabel) {
    const badgeText = w.addText(badgeLabel);
    badgeText.font = Font.semiboldSystemFont(11);
    badgeText.textColor = habit.is_finished ? THEME.emerald : THEME.accent;
    badgeText.lineLimit = 1;
    w.addSpacer(4);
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

function buildWidget(data, isSmall, isLarge, cacheMeta, widgetParam) {
  const habits = Array.isArray(data.habits) ? data.habits : [];
  if (isSmall) {
    const targetHabit = findTargetHabit(habits, widgetParam);
    if (targetHabit) {
      return buildSingleHabitSmallWidget(targetHabit, cacheMeta);
    }
  }

  const w = createBaseWidget();
  if (OPEN_URL_ON_TAP) {
    w.url = BASE_URL;
  }
  if (isLarge) {
    w.setPadding(14, 15, 13, 15);
  } else {
    w.setPadding(isSmall ? 12 : 13, isSmall ? 12 : 16, isSmall ? 10 : 12, isSmall ? 12 : 16);
  }

  const todayCompleted = Number(data.today_completed) || 0;
  const todayTotal = Number(data.today_total) || 0;
  const todayPct = Math.max(0, Math.min(100, Number(data.today_pct) || 0));
  const isComplete = todayTotal > 0 && todayPct >= 100;
  const barHex = isComplete ? THEME.emeraldHex : THEME.accentHex;
  const kpiColor = isComplete ? THEME.emerald : THEME.text;
  const maxHabits = isLarge ? 12 : isSmall ? 3 : 6;
  const visibleHabits = habits.slice(0, maxHabits);

  // Header
  const header = w.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();

  const brand = header.addText("Orbit");
  brand.font = Font.boldSystemFont(isSmall ? 13 : 15);
  brand.textColor = THEME.text;

  if (!isSmall && data.date) {
    header.addSpacer(8);
    const dateText = header.addText(String(data.date));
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

  w.addSpacer(6);

  // Rounded pill progress bar
  const barWidth = isSmall ? 130 : 300;
  const barHeight = isLarge ? 8 : isSmall ? 7 : 8;
  const barImg = drawProgressBar(barWidth, barHeight, todayPct, barHex);
  const barEl = w.addImage(barImg);
  barEl.imageSize = new Size(barWidth, barHeight);
  barEl.cornerRadius = barHeight / 2;

  w.addSpacer(isLarge ? 10 : isSmall ? 7 : 8);

  // Habits list / 2-column grid (Large)
  if (visibleHabits.length === 0) {
    const empty = w.addText("No active habits yet");
    empty.font = Font.systemFont(isSmall ? 10 : 11);
    empty.textColor = THEME.muted;
  } else if (isLarge) {
    const gridStack = w.addStack();
    gridStack.layoutVertically();
    gridStack.spacing = 7;

    const cardWidth = 146;
    const cardHeight = 38;
    for (let i = 0; i < visibleHabits.length; i += 2) {
      const pairRow = gridStack.addStack();
      pairRow.layoutHorizontally();
      pairRow.spacing = 8;

      addHabitGridCard(pairRow, visibleHabits[i], cardWidth, cardHeight);

      if (i + 1 < visibleHabits.length) {
        addHabitGridCard(pairRow, visibleHabits[i + 1], cardWidth, cardHeight);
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

  // Footer
  const footer = w.addStack();
  footer.layoutHorizontally();
  footer.centerAlignContent();

  const topStreak = Number(data.top_streak) || 0;
  const topStreakUnit = data.top_streak_unit === "w" ? "w" : "d";
  const topHabit = String(data.top_streak_habit || "").trim();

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

const family = config.widgetFamily || "medium";
const isSmallWidget = family === "small";
const isLargeWidget = family === "large";
const rawParam =
  typeof args !== "undefined" && args && typeof args.widgetParameter === "string"
    ? args.widgetParameter.trim()
    : "";
let widget;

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
  try {
    widget = buildWidget(summary || {}, isSmallWidget, isLargeWidget, cacheMeta, rawParam);
  } catch (err) {
    console.error("Widget render failed: " + err);
    const rawMsg = err && err.message ? err.message : String(err);
    widget = buildErrorWidget(
      isSmallWidget,
      "RENDER ERROR",
      "Widget UI error",
      truncateText(rawMsg, 80)
    );
  }
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  // Swap to presentSmall() or presentMedium() to preview other widget sizes.
  await widget.presentLarge();
}
Script.complete();
