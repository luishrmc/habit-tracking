const BASE_URL = "https://g15.tail41ba90.ts.net:8000";

const THEME = {
  bg: new Color("#0f172a"),
  surface: new Color("#1e293b"),
  text: new Color("#f8fafc"),
  muted: new Color("#94a3b8"),
  accent: new Color("#6366f1"),
  emerald: new Color("#10b981"),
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

function buildErrorWidget(isSmall, message) {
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
  const badge = header.addText("OFFLINE");
  badge.font = Font.boldSystemFont(9);
  badge.textColor = THEME.danger;

  w.addSpacer(isSmall ? 6 : 8);

  const statusText = w.addText("Cannot reach Orbit");
  statusText.font = Font.semiboldSystemFont(isSmall ? 12 : 13);
  statusText.textColor = THEME.text;

  w.addSpacer(4);

  const urlText = w.addText(BASE_URL);
  urlText.font = Font.systemFont(isSmall ? 9 : 10);
  urlText.textColor = THEME.muted;
  urlText.lineLimit = isSmall ? 2 : 1;

  w.addSpacer(isSmall ? 6 : 8);

  const hint = w.addText(
    message || "Check that Tailscale is connected on 5G/Wi-Fi and the Orbit server is running."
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

function addHabitRow(parent, habit, isSmall, isLarge) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();

  if (isLarge) {
    row.setPadding(7, 10, 7, 10);
    row.backgroundColor = THEME.surface;
    row.cornerRadius = 10;
  }

  const indicatorSize = isLarge ? 13 : isSmall ? 10 : 11;
  const emojiSize = isLarge ? 13 : isSmall ? 10 : 11;
  const nameSize = isLarge ? 13 : isSmall ? 10 : 11;
  const streakSize = isLarge ? 11 : isSmall ? 9 : 10;

  const dotColor = habit.completed_today ? THEME.emerald : accentColor(habit.color);
  const indicatorText = habit.completed_today ? "✓" : "○";
  const isToggleable = habit.habit_type === "positive" && typeof row.addButton === "function";

  if (isToggleable) {
    const toggleBtn = row.addButton(indicatorText);
    toggleBtn.action = "toggle:" + habit.id;
    toggleBtn.font = Font.boldSystemFont(indicatorSize);
    toggleBtn.textColor = dotColor;
  } else {
    const indicator = row.addText(indicatorText);
    indicator.font = Font.boldSystemFont(indicatorSize);
    indicator.textColor = dotColor;
    row.url = BASE_URL;
  }

  row.addSpacer(isLarge ? 8 : isSmall ? 4 : 6);

  const emoji = row.addText(String(habit.emoji || "•"));
  emoji.font = Font.systemFont(emojiSize);

  row.addSpacer(isLarge ? 6 : isSmall ? 3 : 5);

  const name = row.addText(truncateText(habit.name, isSmall ? 14 : 24));
  name.font = Font.mediumSystemFont(nameSize);
  name.textColor = habit.completed_today ? THEME.muted : THEME.text;
  name.lineLimit = 1;

  row.addSpacer();

  const streak = Number(habit.current_streak) || 0;
  if (streak > 0) {
    const streakLabel = row.addText(String(streak) + "d");
    streakLabel.font = Font.semiboldSystemFont(streakSize);
    streakLabel.textColor = habit.completed_today ? THEME.emerald : THEME.accent;
  }
}

function buildWidget(data, isSmall, isLarge) {
  const w = createBaseWidget();
  if (isLarge) {
    w.setPadding(18, 18, 16, 18);
  } else {
    w.setPadding(isSmall ? 12 : 13, isSmall ? 12 : 16, isSmall ? 10 : 12, isSmall ? 12 : 16);
  }

  const todayCompleted = Number(data.today_completed) || 0;
  const todayTotal = Number(data.today_total) || 0;
  const todayPct = Math.max(0, Math.min(100, Number(data.today_pct) || 0));
  const isComplete = todayTotal > 0 && todayPct >= 100;
  const barHex = isComplete ? THEME.emeraldHex : THEME.accentHex;
  const kpiColor = isComplete ? THEME.emerald : THEME.text;
  const habits = Array.isArray(data.habits) ? data.habits : [];
  const maxHabits = isSmall ? 3 : 6;
  const visibleHabits = habits.slice(0, maxHabits);

  // Header
  const header = w.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();
  header.url = BASE_URL;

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
  const barHeight = isLarge ? 10 : isSmall ? 7 : 8;
  const barImg = drawProgressBar(barWidth, barHeight, todayPct, barHex);
  const barEl = w.addImage(barImg);
  barEl.imageSize = new Size(barWidth, barHeight);
  barEl.cornerRadius = barHeight / 2;

  w.addSpacer(isLarge ? 14 : isSmall ? 7 : 8);

  // Habits list
  if (visibleHabits.length === 0) {
    const empty = w.addText("No active habits yet");
    empty.font = Font.systemFont(isSmall ? 10 : 11);
    empty.textColor = THEME.muted;
  } else {
    const listStack = w.addStack();
    listStack.layoutVertically();
    listStack.spacing = isLarge ? 10 : isSmall ? 4 : 3;
    for (let i = 0; i < visibleHabits.length; i++) {
      addHabitRow(listStack, visibleHabits[i], isSmall, isLarge);
    }
  }

  w.addSpacer();

  // Footer
  const footer = w.addStack();
  footer.layoutHorizontally();
  footer.centerAlignContent();

  const topStreak = Number(data.top_streak) || 0;
  const topHabit = String(data.top_streak_habit || "").trim();

  if (topStreak > 0) {
    const footerMsg = isSmall
      ? "🔥 " + topStreak + "d best"
      : "🔥 " + topStreak + "d · " + truncateText(topHabit, 26);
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
  const updatedTime = formatLocalTime(new Date());
  const updatedLabel = isSmall ? updatedTime : "Updated " + updatedTime;
  const updatedText = footer.addText(updatedLabel);
  updatedText.font = Font.systemFont(isSmall ? 8 : 9);
  updatedText.textColor = THEME.muted;
  updatedText.lineLimit = 1;

  return w;
}

const family = config.widgetFamily || "medium";
const isSmallWidget = family === "small";
const isLargeWidget = family === "large";
let widget;

if (args.widgetAction && String(args.widgetAction).startsWith("toggle:")) {
  const habitId = parseInt(String(args.widgetAction).slice("toggle:".length), 10);
  if (Number.isInteger(habitId) && habitId > 0) {
    try {
      const postReq = new Request(BASE_URL + "/api/logs");
      postReq.method = "POST";
      postReq.timeoutInterval = 8;
      postReq.headers = {
        "Content-Type": "application/json",
        "Cache-Control": "no-cache",
      };
      postReq.body = JSON.stringify({ habit_id: habitId });
      await postReq.loadJSON();
    } catch (err) {
      console.error("Widget toggle failed: " + err);
    }
  }
}

try {
  const req = new Request(BASE_URL + "/api/widget/summary?_t=" + Date.now());
  req.timeoutInterval = 8;
  req.headers = { "Cache-Control": "no-cache", "Pragma": "no-cache" };
  const summary = await req.loadJSON();
  widget = buildWidget(summary || {}, isSmallWidget, isLargeWidget);
} catch (err) {
  widget = buildErrorWidget(
    isSmallWidget,
    "Check Tailscale on 5G/Wi-Fi and verify Orbit is running."
  );
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentMedium();
}
Script.complete();
