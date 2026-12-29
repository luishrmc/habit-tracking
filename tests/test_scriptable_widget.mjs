import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const SCRIPT_PATH = path.resolve(process.cwd(), "mobile/scriptable/habit-widget.js");
const SOURCE = fs.readFileSync(SCRIPT_PATH, "utf8");

let passed = 0;

async function runTest(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

function collectTexts(node, out = []) {
  if (!node) return out;
  if (node.kind === "text") {
    out.push(node.value);
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectTexts(child, out);
    }
  }
  return out;
}

function collectImages(node, out = []) {
  if (!node) return out;
  if (node.kind === "image") {
    out.push(node);
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectImages(child, out);
    }
  }
  return out;
}

function collectStacks(node, out = []) {
  if (!node) return out;
  if (node.kind === "stack") {
    out.push(node);
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectStacks(child, out);
    }
  }
  return out;
}

function makeHarness({
  widgetFamily = "large",
  widgetParameter = "",
  runsInWidget = true,
  responseSummary = null,
  fetchError = null,
  cachedPayload = null,
  drawContextError = null,
} = {}) {
  const drawContexts = [];
  const fileStore = new Map();
  const consoleErrors = [];
  let setWidgetArg = null;
  let completed = false;
  let presented = null;

  const CACHE_KEY = "/docs/orbit-widget-cache.json";
  if (cachedPayload !== null) {
    fileStore.set(CACHE_KEY, JSON.stringify(cachedPayload));
  }

  class Color {
    constructor(hex, alpha = 1) {
      this.hex = String(hex);
      this.alpha = alpha;
    }
  }

  class Font {
    constructor(weight, size) {
      this.weight = weight;
      this.size = size;
    }
    static boldSystemFont(size) {
      return new Font("bold", size);
    }
    static semiboldSystemFont(size) {
      return new Font("semibold", size);
    }
    static mediumSystemFont(size) {
      return new Font("medium", size);
    }
    static systemFont(size) {
      return new Font("regular", size);
    }
  }

  class Point {
    constructor(x, y) {
      this.x = x;
      this.y = y;
    }
  }

  class Size {
    constructor(width, height) {
      this.width = width;
      this.height = height;
    }
  }

  class Rect {
    constructor(x, y, width, height) {
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
    }
  }

  class Path {
    constructor() {
      this.ops = [];
    }
    move(pt) {
      this.ops.push({ op: "move", pt });
    }
    addLine(pt) {
      this.ops.push({ op: "line", pt });
    }
    addQuadCurve(control, end) {
      this.ops.push({ op: "quad", control, end });
    }
    addRoundedRect(rect, rx, ry) {
      this.ops.push({ op: "roundedRect", rect, rx, ry });
    }
    addEllipse(rect) {
      this.ops.push({ op: "ellipse", rect });
    }
    closeSubpath() {
      this.ops.push({ op: "close" });
    }
  }

  class DrawContext {
    constructor() {
      if (drawContextError) {
        throw drawContextError;
      }
      this.size = new Size(0, 0);
      this.opaque = false;
      this.respectScreenScale = false;
      this.currentPath = null;
      this.currentFill = null;
      this.currentStroke = null;
      this.currentLineWidth = 1;
      this.currentFont = null;
      this.currentTextColor = null;
      this.textAlignedCenter = false;
      this.ops = [];
      this.strokes = [];
      this.fills = [];
      this.textDraws = [];
      drawContexts.push(this);
    }
    setFont(font) {
      this.currentFont = font;
      this.ops.push({ op: "setFont", font });
    }
    setTextColor(color) {
      this.currentTextColor = color;
      this.ops.push({ op: "setTextColor", color });
    }
    setTextAlignedCenter() {
      this.textAlignedCenter = true;
      this.ops.push({ op: "setTextAlignedCenter" });
    }
    drawTextInRect(text, rect) {
      this.textDraws.push({
        text: String(text),
        rect,
        font: this.currentFont,
        color: this.currentTextColor,
        centered: this.textAlignedCenter,
      });
      this.ops.push({ op: "drawTextInRect", text: String(text), rect });
    }
    addPath(p) {
      this.currentPath = p;
      this.ops.push({ op: "addPath", path: p });
    }
    setFillColor(color) {
      this.currentFill = color;
      this.ops.push({ op: "setFillColor", color });
    }
    setStrokeColor(color) {
      this.currentStroke = color;
      this.ops.push({ op: "setStrokeColor", color });
    }
    setLineWidth(width) {
      this.currentLineWidth = width;
      this.ops.push({ op: "setLineWidth", width });
    }
    fillRect(rect) {
      this.fills.push({ kind: "rect", rect, color: this.currentFill });
      this.ops.push({ op: "fillRect", rect, color: this.currentFill });
    }
    fillEllipse(rect) {
      this.fills.push({ kind: "ellipse", rect, color: this.currentFill });
      this.ops.push({ op: "fillEllipse", rect, color: this.currentFill });
    }
    strokeEllipse(rect) {
      this.strokes.push({ kind: "ellipse", rect, color: this.currentStroke, lineWidth: this.currentLineWidth });
      this.ops.push({ op: "strokeEllipse", rect, color: this.currentStroke, lineWidth: this.currentLineWidth });
    }
    fillPath() {
      this.fills.push({ kind: "path", path: this.currentPath, color: this.currentFill });
      this.ops.push({ op: "fillPath", path: this.currentPath, color: this.currentFill });
    }
    strokePath() {
      this.strokes.push({ kind: "path", path: this.currentPath, color: this.currentStroke, lineWidth: this.currentLineWidth });
      this.ops.push({ op: "strokePath", path: this.currentPath, color: this.currentStroke, lineWidth: this.currentLineWidth });
    }
    getImage() {
      return {
        kind: "drawnImage",
        width: this.size.width,
        height: this.size.height,
        ctx: this,
      };
    }
  }

  class WidgetNode {
    constructor(kind) {
      this.kind = kind;
      this.children = [];
    }
    addStack() {
      const s = new WidgetNode("stack");
      s.layout = "vertical";
      s.setPadding = () => {};
      s.layoutHorizontally = () => { s.layout = "horizontal"; };
      s.layoutVertically = () => { s.layout = "vertical"; };
      s.centerAlignContent = () => {};
      this.children.push(s);
      return s;
    }
    addText(value) {
      const t = { kind: "text", value: String(value), lineLimit: 0 };
      this.children.push(t);
      return t;
    }
    addImage(image) {
      const img = { kind: "image", image, imageSize: null, cornerRadius: 0 };
      this.children.push(img);
      return img;
    }
    addSpacer(length) {
      const sp = { kind: "spacer", length };
      this.children.push(sp);
      return sp;
    }
    setPadding() {}
  }

  class ListWidget extends WidgetNode {
    constructor() {
      super("widget");
      this.backgroundColor = null;
      this.backgroundImage = null;
      this.refreshAfterDate = null;
      this.url = null;
    }
    async presentLarge() { presented = "large"; }
    async presentMedium() { presented = "medium"; }
    async presentSmall() { presented = "small"; }
  }

  const FileManager = {
    local() {
      return {
        documentsDirectory: () => "/docs",
        joinPath: (dir, name) => `${dir}/${name}`,
        fileExists: (p) => fileStore.has(p),
        readString: (p) => (fileStore.has(p) ? fileStore.get(p) : null),
        writeString: (p, str) => { fileStore.set(p, String(str)); },
      };
    },
  };

  class Request {
    constructor(url) {
      this.url = url;
      this.timeoutInterval = 0;
      this.headers = {};
      this.response = { statusCode: 200 };
    }
    async loadJSON() {
      if (fetchError) {
        throw fetchError;
      }
      return responseSummary;
    }
  }

  const Script = {
    setWidget(w) { setWidgetArg = w; },
    complete() { completed = true; },
  };

  const sandbox = {
    ListWidget,
    DrawContext,
    Path,
    Color,
    Font,
    Point,
    Size,
    Rect,
    FileManager,
    Request,
    Script,
    config: { widgetFamily, runsInWidget },
    args: { widgetParameter },
    console: {
      log: () => {},
      warn: () => {},
      error: (...parts) => { consoleErrors.push(parts.join(" ")); },
    },
    Date,
    Number,
    String,
    Array,
    Object,
    JSON,
    Math,
    isFinite,
  };

  const context = vm.createContext(sandbox);
  const wrapped = `(async () => {\n${SOURCE}\n})()`;
  const script = new vm.Script(wrapped, { filename: "habit-widget.js" });

  return {
    async run() {
      await script.runInContext(context);
      return {
        widget: setWidgetArg,
        completed,
        presented,
        drawContexts,
        consoleErrors,
        fileStore,
      };
    },
  };
}

function makeHabits(count = 14) {
  const habits = [];
  for (let i = 1; i <= count; i++) {
    habits.push({
      id: 100 + i,
      name: i === 2 ? "Morning Run" : `Habit ${i}`,
      emoji: i === 2 ? "🏃" : "✨",
      color: i % 2 === 0 ? "emerald" : "indigo",
      completed_today: i % 3 === 0,
      current_streak: i * 2,
      streak_unit: i % 4 === 0 ? "weeks" : "days",
    });
  }
  return habits;
}

function makeSummary(overrides = {}) {
  return {
    date: "2026-12-26",
    today_completed: 4,
    today_total: 10,
    today_pct: 40,
    top_streak: 24,
    top_streak_unit: "d",
    top_streak_habit: "Morning Run",
    habits: makeHabits(6),
    visual_state: {
      status: "thriving",
      missed_days: 0,
      completion_ratio_today: 0.4,
      headline: "Momentum strong — 4/10 done",
    },
    featured_badges: [
      {
        habit_id: 101,
        theme: "read",
        material: "gold",
        state: "active",
        tier_label: "Gold",
        unit: "days",
        current_value: 30,
      },
      {
        habit_id: 102,
        theme: "run",
        material: "platinum",
        state: "active",
        tier_label: "Platinum",
        unit: "days",
        current_value: 60,
      },
    ],
    ...overrides,
  };
}

await runTest("Static JSC safety checks", () => {
  assert.equal(/fetch\s*\(/.test(SOURCE), false, "Must not use fetch(");
  assert.equal(/toISOString\s*\(/.test(SOURCE), false, "Must not use toISOString(");
  assert.equal(/\bwindow\./.test(SOURCE), false, "Must not use window.");
  assert.equal(/\bdocument\./.test(SOURCE), false, "Must not use document.");
  assert.equal(/\bLinearGradient\b/.test(SOURCE), false, "Must not use LinearGradient");
  assert.equal(/\?\./.test(SOURCE), false, "Must not use optional chaining ?.");
  assert.equal(/\?\?/.test(SOURCE), false, "Must not use nullish coalescing ??");

  const baseUrlMatches = SOURCE.match(/^\s*const\s+BASE_URL\s*=/gm) || [];
  assert.equal(baseUrlMatches.length, 1, "Must declare exactly one const BASE_URL =");
  assert.equal(
    /const\s+OPEN_URL_ON_TAP\s*=\s*true\s*;/.test(SOURCE),
    true,
    "Must set OPEN_URL_ON_TAP = true"
  );
});

await runTest("All 5 visual_state statuses render backgroundImage with expected strokes", async () => {
  const crackColors = new Set(["#fb7185", "#f43f5e", "#05070b", "#090b12"]);
  const strokeCounts = {};

  for (const status of ["thriving", "at_risk", "cracking", "broken", "shielded"]) {
    const res = await makeHarness({
      widgetFamily: "large",
      responseSummary: makeSummary({
        visual_state: {
          status,
          missed_days: status === "broken" ? 4 : status === "cracking" ? 2 : 0,
          completion_ratio_today: 0.4,
          headline: `Status: ${status}`,
        },
      }),
    }).run();

    assert.equal(res.consoleErrors.length, 0, `${status} had console errors: ${res.consoleErrors.join("; ")}`);
    assert.equal(res.completed, true, `${status} did not call Script.complete()`);
    assert.ok(res.widget.backgroundImage, `${status} must assign backgroundImage`);

    const bgCtx = res.widget.backgroundImage.ctx;
    const pathStrokes = bgCtx.strokes.filter((s) => s.kind === "path");
    strokeCounts[status] = pathStrokes.length;

    if (status === "cracking" || status === "broken") {
      assert.ok(pathStrokes.length > 0, `${status} must call strokePath for cracks`);
      const hasCrackStroke = pathStrokes.some(
        (s) => s.color && crackColors.has(s.color.hex.toLowerCase())
      );
      assert.equal(hasCrackStroke, true, `${status} must draw crack stroke colors`);
    }

    if (status === "shielded") {
      const hasCrackColor = pathStrokes.some(
        (s) => s.color && crackColors.has(s.color.hex.toLowerCase())
      );
      assert.equal(hasCrackColor, false, "shielded must draw zero crack-colored strokes");

      const hasOpenPolylineCrack = pathStrokes.some((s) => {
        if (!s.path) return false;
        const lineOps = s.path.ops.filter((o) => o.op === "line");
        const isClosed = s.path.ops.some((o) => o.op === "close");
        return !isClosed && lineOps.length >= 2;
      });
      assert.equal(hasOpenPolylineCrack, false, "shielded must draw zero fracture/crack polylines");
    }
  }

  assert.ok(
    strokeCounts.broken > strokeCounts.cracking,
    "broken must draw more crack stroke paths than cracking"
  );
});

await runTest("Large 2-column widget caps dense habits at 10, renders headline & overflow chip, caps Medal Shelf at 4", async () => {
  const badges = [
    { habit_id: 101, theme: "read", tier_id: "seed", material: "bronze", state: "active", tier_label: "Seed", unit: "days", current_value: 7 },
    { habit_id: 102, theme: "run", tier_id: "groove", material: "silver", state: "active", tier_label: "Groove", unit: "days", current_value: 14 },
    { habit_id: 103, theme: "sleep", tier_id: "automatic", material: "gold", state: "active", tier_label: "Auto", unit: "days", current_value: 30 },
    { habit_id: 104, theme: "hygiene", tier_id: "cemented", material: "platinum", state: "active", tier_label: "Cemented", unit: "days", current_value: 60 },
    { habit_id: 105, theme: "orbit", tier_id: "anchored", material: "obsidian", state: "active", tier_label: "Anchored", unit: "days", current_value: 90 },
    { habit_id: 106, theme: "read", tier_id: "permanent", material: "diamond", state: "active", tier_label: "Permanent", unit: "days", current_value: 180 },
  ];

  const headline = "On fire — keep the orbit spinning";
  const res = await makeHarness({
    widgetFamily: "large",
    responseSummary: makeSummary({
      habits: makeHabits(14),
      visual_state: { status: "thriving", missed_days: 0, completion_ratio_today: 0.7, headline },
      featured_badges: badges,
    }),
  }).run();

  assert.equal(res.consoleErrors.length, 0, `large 14-habit had console errors: ${res.consoleErrors.join("; ")}`);
  const texts = collectTexts(res.widget);
  assert.ok(texts.includes(headline), "Large widget must render visual_state.headline");
  assert.ok(texts.includes("+4 more in Orbit"), "Large widget with 14 habits must render '+4 more in Orbit'");

  // Count rendered habit card medal images (20x20 in dense large mode)
  const cardMedals = collectImages(res.widget).filter(
    (img) => img.imageSize && img.imageSize.width === 20 && img.imageSize.height === 20
  );
  assert.equal(cardMedals.length, 10, "Large dense widget must cap at 10 habit cards");

  const shelfMedals = collectImages(res.widget).filter(
    (img) => img.imageSize && img.imageSize.width === 26 && img.imageSize.height === 26
  );
  assert.equal(shelfMedals.length, 4, "Medal Shelf footer must cap at 4 medals");
});

await runTest("Small single-habit widget matches by exact ID and case-insensitive name, with orbit fallback", async () => {
  // Match by exact ID
  const byId = await makeHarness({
    widgetFamily: "small",
    widgetParameter: "102",
    responseSummary: makeSummary(),
  }).run();

  const idTexts = collectTexts(byId.widget);
  assert.ok(idTexts.includes("Morning Run"), "Small widget must match habit by exact ID");
  const idMedals = collectImages(byId.widget).filter(
    (img) => img.imageSize && img.imageSize.width === 38 && img.imageSize.height === 38
  );
  assert.equal(idMedals.length, 1, "Small widget must draw 38x38 top-right medal");
  const platinumRim = idMedals[0].image.ctx.fills.some(
    (f) => f.color && f.color.hex.toLowerCase() === "#e2e8f0"
  );
  assert.equal(platinumRim, true, "Matched platinum badge must draw platinum rim");
  assert.ok(
    idMedals[0].image.ctx.textDraws.some((d) => d.text === "🏃" && d.centered === true),
    "Matched small medal must draw real habit emoji centered via drawTextInRect"
  );

  // Match by case-insensitive name
  const byName = await makeHarness({
    widgetFamily: "small",
    widgetParameter: "  mOrNiNg rUn  ",
    responseSummary: makeSummary(),
  }).run();
  assert.ok(collectTexts(byName.widget).includes("Morning Run"), "Small widget must match habit by case-insensitive name");

  // Fallback orbit medal when habit is not in featured_badges
  const fallback = await makeHarness({
    widgetFamily: "small",
    widgetParameter: "105",
    responseSummary: makeSummary(),
  }).run();
  assert.ok(collectTexts(fallback.widget).includes("Habit 5"), "Fallback habit must render");
  const fbMedals = collectImages(fallback.widget).filter(
    (img) => img.imageSize && img.imageSize.width === 38 && img.imageSize.height === 38
  );
  assert.equal(fbMedals.length, 1, "Fallback single-habit widget must still draw 38x38 medal");
  const fbCtx = fbMedals[0].image.ctx;
  const usesFallbackRim = fbCtx.fills.some((f) => f.color && f.color.hex.toLowerCase() === "#475569");
  assert.equal(usesFallbackRim, true, "Fallback medal must use fallback rim material");
  assert.ok(
    fbCtx.textDraws.some((d) => d.text === "✨" && d.centered === true),
    "Fallback medal must still draw habit emoji centered via drawTextInRect"
  );
});

await runTest("All 5 medal themes and badge states render cleanly with expected overlays and labels", async () => {
  const badges = [
    { habit_id: 101, theme: "read", material: "gold", state: "active", tier_label: "Gold", unit: "days", current_value: 30 },
    { habit_id: 102, theme: "run", material: "silver", state: "cracked", comeback_progress: 2, tier_label: "Silver", unit: "days", current_value: 14 },
    { habit_id: 103, theme: "sleep", material: "bronze", state: "lost", comeback_progress: 2, tier_label: "Bronze", unit: "days", current_value: 0 },
    { habit_id: 104, theme: "hygiene", material: "copper", state: "active", is_rest_today: true, tier_label: "Copper", unit: "days", current_value: 10 },
  ];

  const res = await makeHarness({
    widgetFamily: "large",
    responseSummary: makeSummary({ featured_badges: badges }),
  }).run();

  const texts = collectTexts(res.widget);
  assert.ok(texts.includes("2/3"), "cracked comeback_progress: 2 must render '2/3'");
  assert.ok(texts.includes("Lost 2/3"), "lost comeback_progress: 2 must render 'Lost 2/3'");
  assert.ok(texts.includes("Rest"), "is_rest_today: true must render 'Rest'");

  const medalImages = collectImages(res.widget).filter(
    (img) => img.imageSize && img.imageSize.width === 26 && img.imageSize.height === 26
  );
  assert.equal(medalImages.length, 4);

  // Cracked medal (index 1) has rose crack stroke #fb7185
  const crackedHasOverlay = medalImages[1].image.ctx.strokes.some(
    (s) => s.color && s.color.hex.toLowerCase() === "#fb7185"
  );
  assert.equal(crackedHasOverlay, true, "cracked medal must draw #fb7185 crack overlay");

  // Lost medal (index 2) has #64748b and #94a3b8 crack strokes
  const lostColors = new Set(
    medalImages[2].image.ctx.strokes.filter((s) => s.color).map((s) => s.color.hex.toLowerCase())
  );
  assert.equal(lostColors.has("#64748b"), true, "lost medal must draw #64748b crack stroke");
  assert.equal(lostColors.has("#94a3b8"), true, "lost medal must draw #94a3b8 crack stroke");

  // Rest medal (index 3) draws zero crack strokes
  const restCrackColors = new Set(["#fb7185", "#f43f5e", "#05070b"]);
  const restHasCrack = medalImages[3].image.ctx.strokes.some(
    (s) => s.color && restCrackColors.has(s.color.hex.toLowerCase())
  );
  assert.equal(restHasCrack, false, "Rest medal must draw zero crack strokes");

  // Also render orbit theme explicitly via small widget fallback
  const orbitRes = await makeHarness({
    widgetFamily: "small",
    widgetParameter: "106",
    responseSummary: makeSummary({ featured_badges: badges }),
  }).run();
  assert.equal(orbitRes.consoleErrors.length, 0);
  const orbitMedals = collectImages(orbitRes.widget).filter(
    (img) => img.imageSize && img.imageSize.width === 38 && img.imageSize.height === 38
  );
  assert.equal(orbitMedals.length, 1, "orbit theme medal must draw cleanly");
});

await runTest("Medium widget renders 676x316 canvas across all 5 statuses, caps cards at 4, draws 24x24 medals, and renders highlight footer", async () => {
  const headline = "2 habits left today";
  for (const status of ["thriving", "at_risk", "cracking", "broken", "shielded"]) {
    const res = await makeHarness({
      widgetFamily: "medium",
      responseSummary: makeSummary({
        habits: makeHabits(7),
        today_completed: 5,
        today_total: 7,
        visual_state: {
          status,
          missed_days: status === "broken" ? 3 : status === "cracking" ? 1 : 0,
          completion_ratio_today: 5 / 7,
          headline,
        },
        featured_badges: [
          {
            habit_id: 101,
            habit_name: "Habit 1",
            theme: "read",
            material: "bronze",
            state: "active",
            tier_label: "Bronze",
            unit: "days",
            current_value: 2,
            next_threshold: 3,
            next_tier_label: "Spark",
          },
          {
            habit_id: 102,
            habit_name: "Morning Run",
            theme: "run",
            material: "gold",
            state: "active",
            tier_label: "Gold",
            unit: "days",
            current_value: 30,
          },
        ],
      }),
    }).run();

    assert.equal(res.consoleErrors.length, 0, `medium ${status} had console errors: ${res.consoleErrors.join("; ")}`);
    assert.equal(res.completed, true, `medium ${status} did not call Script.complete()`);
    assert.ok(res.widget.backgroundImage, `medium ${status} must assign backgroundImage`);
    assert.equal(res.widget.backgroundImage.width, 676, `medium ${status} canvas width must be 676`);
    assert.equal(res.widget.backgroundImage.height, 316, `medium ${status} canvas height must be 316`);

    const texts = collectTexts(res.widget);
    assert.ok(texts.includes("Orbit"), `medium ${status} must render Orbit header`);
    assert.ok(texts.includes(headline), `medium ${status} must render visual_state.headline`);
    assert.ok(texts.includes("5/7"), `medium ${status} must render KPI ratio`);
    assert.ok(texts.includes("+3 more"), `medium ${status} must render '+3 more' overflow chip`);
    assert.ok(texts.includes("Habit 1"), `medium ${status} must include 1st urgent habit`);
    assert.equal(texts.includes("Habit 6"), false, `medium ${status} must cap at 4 habits`);
    assert.equal(texts.includes("Habit 7"), false, `medium ${status} must cap at 4 habits`);

    const medals = collectImages(res.widget).filter(
      (img) => img.imageSize && img.imageSize.width === 24 && img.imageSize.height === 24
    );
    assert.equal(medals.length, 4, `medium ${status} must draw 4 24x24 ranked crest medals`);

    assert.ok(
      texts.some((t) => t.startsWith("Next:")),
      `medium ${status} must render 'Next:' highlight footer when upcoming badge exists`
    );
  }

  // Verify 'Best:' highlight footer when all badges are earned with no upcoming threshold
  const bestRes = await makeHarness({
    widgetFamily: "medium",
    responseSummary: makeSummary({
      habits: makeHabits(4),
      featured_badges: [
        {
          habit_id: 101,
          theme: "read",
          material: "platinum",
          state: "active",
          tier_label: "Platinum",
          unit: "days",
          current_value: 60,
        },
        {
          habit_id: 102,
          theme: "run",
          material: "gold",
          state: "active",
          tier_label: "Gold",
          unit: "days",
          current_value: 30,
        },
      ],
    }),
  }).run();

  const bestTexts = collectTexts(bestRes.widget);
  assert.ok(
    bestTexts.some((t) => t.startsWith("Best:")),
    "medium widget must render 'Best:' highlight footer when no upcoming threshold exists"
  );
});

await runTest("Per-habit status cards differentiate DONE, TODAY, CRACK, LOST, and REST on medium and large", async () => {
  const mixedHabits = [
    { id: 201, name: "Read", emoji: "📚", color: "indigo", completed_today: true, current_streak: 5, streak_unit: "days" },
    { id: 202, name: "Walk", emoji: "🚶", color: "amber", completed_today: false, current_streak: 2, streak_unit: "days" },
    { id: 203, name: "Stretch", emoji: "🧘", color: "rose", completed_today: false, current_streak: 14, streak_unit: "days" },
    { id: 204, name: "Journal", emoji: "📓", color: "sky", completed_today: false, current_streak: 0, streak_unit: "days" },
    { id: 205, name: "Gym", emoji: "🏋️", color: "emerald", completed_today: false, current_streak: 10, streak_unit: "days", display_badge: "Rest" },
  ];
  const mixedBadges = [
    { habit_id: 201, theme: "read", material: "bronze", state: "active", tier_label: "Bronze", unit: "days", current_value: 5, next_threshold: 7, next_tier_label: "Silver" },
    { habit_id: 202, theme: "run", material: "iron", state: "active", tier_label: "Iron", unit: "days", current_value: 2, next_threshold: 3, next_tier_label: "Spark" },
    { habit_id: 203, theme: "hygiene", material: "silver", state: "cracked", comeback_progress: 1, tier_label: "Silver", unit: "days", current_value: 14 },
    { habit_id: 204, theme: "sleep", material: "bronze", state: "lost", comeback_progress: 2, tier_label: "Bronze", unit: "days", current_value: 0 },
    { habit_id: 205, theme: "orbit", material: "gold", state: "active", is_rest_today: true, tier_label: "Gold", unit: "days", current_value: 10 },
  ];

  // Large displays all 5 status cards simultaneously
  const largeRes = await makeHarness({
    widgetFamily: "large",
    responseSummary: makeSummary({ habits: mixedHabits, featured_badges: mixedBadges }),
  }).run();

  const largeTexts = collectTexts(largeRes.widget);
  for (const cue of ["DONE", "TODAY", "CRACK", "LOST", "REST"]) {
    assert.ok(largeTexts.includes(cue), `large widget must render cue '${cue}'`);
  }

  const largeBorderHexes = new Set(
    collectStacks(largeRes.widget)
      .filter((s) => s.borderColor && s.borderColor.hex)
      .map((s) => s.borderColor.hex.toLowerCase())
  );
  for (const hex of ["#10b981", "#f59e0b", "#fb7185", "#475569", "#38bdf8"]) {
    assert.equal(largeBorderHexes.has(hex), true, `large widget must render border color ${hex}`);
  }

  // Medium displays first 4 (DONE, TODAY, CRACK, LOST), and REST when in top 4
  const medRes1 = await makeHarness({
    widgetFamily: "medium",
    responseSummary: makeSummary({ habits: mixedHabits, featured_badges: mixedBadges }),
  }).run();
  const medTexts1 = collectTexts(medRes1.widget);
  for (const cue of ["DONE", "TODAY", "CRACK", "LOST"]) {
    assert.ok(medTexts1.includes(cue), `medium widget must render cue '${cue}'`);
  }
  const medBorders1 = new Set(
    collectStacks(medRes1.widget)
      .filter((s) => s.borderColor && s.borderColor.hex)
      .map((s) => s.borderColor.hex.toLowerCase())
  );
  for (const hex of ["#10b981", "#f59e0b", "#fb7185", "#475569"]) {
    assert.equal(medBorders1.has(hex), true, `medium widget must render border color ${hex}`);
  }

  const medRes2 = await makeHarness({
    widgetFamily: "medium",
    responseSummary: makeSummary({
      habits: [mixedHabits[4], mixedHabits[0], mixedHabits[1], mixedHabits[2]],
      featured_badges: mixedBadges,
    }),
  }).run();
  assert.ok(collectTexts(medRes2.widget).includes("REST"), "medium widget must render cue 'REST'");
  const medBorders2 = new Set(
    collectStacks(medRes2.widget)
      .filter((s) => s.borderColor && s.borderColor.hex)
      .map((s) => s.borderColor.hex.toLowerCase())
  );
  assert.equal(medBorders2.has("#38bdf8"), true, "medium widget must render REST border color #38bdf8");
});

await runTest("Next-medal progress sublines and Small single-habit urgent cues render accurately", async () => {
  const habits = [
    { id: 301, name: "Spark Habit", emoji: "⚡", color: "emerald", completed_today: true, current_streak: 2, streak_unit: "days" },
    { id: 302, name: "Mom Habit", emoji: "🚀", color: "indigo", completed_today: false, current_streak: 14, streak_unit: "days" },
    { id: 303, name: "Crack Habit", emoji: "🩹", color: "rose", completed_today: false, current_streak: 10, streak_unit: "days" },
    { id: 304, name: "Lost Habit", emoji: "🌑", color: "sky", completed_today: false, current_streak: 0, streak_unit: "days" },
    { id: 305, name: "Rest Habit", emoji: "🛡️", color: "sky", completed_today: false, current_streak: 7, streak_unit: "days", display_badge: "Rest" },
    { id: 306, name: "Max Habit", emoji: "💎", color: "violet", completed_today: true, current_streak: 180, streak_unit: "days" },
  ];
  const badges = [
    { habit_id: 301, theme: "run", material: "iron", state: "active", tier_label: "Iron", unit: "days", current_value: 2, next_threshold: 3, next_tier_label: "Spark" },
    { habit_id: 302, theme: "read", material: "silver", state: "active", tier_label: "Silver", unit: "days", current_value: 14, next_threshold: 21, next_tier_label: "Momentum" },
    { habit_id: 303, theme: "hygiene", material: "gold", state: "cracked", comeback_progress: 2, tier_label: "Gold", unit: "days", current_value: 10 },
    { habit_id: 304, theme: "sleep", material: "bronze", state: "lost", comeback_progress: 2, tier_label: "Bronze", unit: "days", current_value: 0 },
    { habit_id: 305, theme: "orbit", material: "copper", state: "active", is_rest_today: true, tier_label: "Copper", unit: "days", current_value: 7 },
    { habit_id: 306, theme: "orbit", material: "diamond", state: "active", tier_label: "Legend", unit: "days", current_value: 180 },
  ];

  // Large checks all progress sublines produced by formatMedalProgressSubline
  const largeRes = await makeHarness({
    widgetFamily: "large",
    responseSummary: makeSummary({ habits, featured_badges: badges }),
  }).run();
  const largeTexts = collectTexts(largeRes.widget);
  assert.ok(largeTexts.includes("2/3d → Spark"), "Must render '2/3d → Spark'");
  assert.ok(largeTexts.includes("14/21d → Mom."), "Must render '14/21d → Mom.'");
  assert.ok(largeTexts.includes("Comeback 2/3"), "Must render 'Comeback 2/3'");
  assert.ok(largeTexts.includes("Legend · Diamond"), "Must render earned max tier 'Legend · Diamond'");
  assert.ok(largeTexts.includes("Rest day active"), "Must render 'Rest day active'");

  // Small single-habit widget emits matching cue for each state
  const cases = [
    { param: "301", cue: "DONE", subline: "2/3d → Spark" },
    { param: "302", cue: "TODAY", subline: "14/21d → Mom." },
    { param: "303", cue: "CRACKING", subline: "Comeback 2/3" },
    { param: "304", cue: "LOST", subline: "Comeback 2/3" },
    { param: "305", cue: "REST", subline: "Rest day active" },
  ];
  for (const tc of cases) {
    const res = await makeHarness({
      widgetFamily: "small",
      widgetParameter: tc.param,
      responseSummary: makeSummary({ habits, featured_badges: badges }),
    }).run();
    const texts = collectTexts(res.widget);
    assert.ok(texts.includes(tc.cue), `Small widget (${tc.param}) must emit cue '${tc.cue}'`);
    assert.ok(texts.includes(tc.subline), `Small widget (${tc.param}) must emit subline '${tc.subline}'`);
  }
});

await runTest("Legacy cached payload missing visual_state and featured_badges renders on Small, Medium, and Large", async () => {
  const legacy = {
    savedAt: Date.now() - 60_000,
    summary: {
      date: "2026-12-25",
      today_completed: 2,
      today_total: 4,
      today_pct: 50,
      top_streak: 7,
      top_streak_unit: "d",
      top_streak_habit: "Morning Run",
      habits: makeHabits(4),
    },
  };

  for (const cfg of [
    { widgetFamily: "large", widgetParameter: "" },
    { widgetFamily: "medium", widgetParameter: "" },
    { widgetFamily: "small", widgetParameter: "" },
    { widgetFamily: "small", widgetParameter: "102" },
  ]) {
    const res = await makeHarness({
      widgetFamily: cfg.widgetFamily,
      widgetParameter: cfg.widgetParameter,
      fetchError: new Error("Network offline"),
      cachedPayload: legacy,
    }).run();

    assert.equal(res.completed, true, `legacy ${cfg.widgetFamily} (${cfg.widgetParameter}) must complete`);
    assert.ok(res.widget.backgroundImage, `legacy ${cfg.widgetFamily} must assign backgroundImage`);
    const texts = collectTexts(res.widget);
    assert.ok(
      texts.some((t) => t.startsWith("Cached · ") || t.startsWith("C ")),
      `legacy ${cfg.widgetFamily} must display cached timestamp`
    );
  }
});

await runTest("Background and medal DrawContext dimensions, scale flags, and emoji-safe medal memoization", async () => {
  const expectedBg = [
    { widgetFamily: "small", width: 316, height: 316 },
    { widgetFamily: "medium", width: 676, height: 316 },
    { widgetFamily: "large", width: 676, height: 708 },
    { widgetFamily: "extraLarge", width: 676, height: 708 },
  ];

  for (const tc of expectedBg) {
    const res = await makeHarness({
      widgetFamily: tc.widgetFamily,
      responseSummary: makeSummary(),
    }).run();

    assert.equal(res.consoleErrors.length, 0, `${tc.widgetFamily} had console errors`);
    assert.ok(res.widget.backgroundImage, `${tc.widgetFamily} must assign backgroundImage`);
    assert.equal(res.widget.backgroundImage.width, tc.width, `${tc.widgetFamily} bg width must be ${tc.width}`);
    assert.equal(res.widget.backgroundImage.height, tc.height, `${tc.widgetFamily} bg height must be ${tc.height}`);

    const bgCtx = res.widget.backgroundImage.ctx;
    assert.equal(bgCtx.opaque, true, `${tc.widgetFamily} bg DrawContext.opaque must be true`);
    assert.equal(bgCtx.respectScreenScale, false, `${tc.widgetFamily} bg DrawContext.respectScreenScale must be false`);

    const medalCtxs = res.drawContexts.filter((c) => c !== bgCtx && c.size.width === c.size.height);
    for (const mCtx of medalCtxs) {
      assert.ok(mCtx.size.width <= 88, `${tc.widgetFamily} medal width must be <= 88`);
      assert.ok(mCtx.size.height <= 88, `${tc.widgetFamily} medal height must be <= 88`);
      assert.equal(mCtx.respectScreenScale, false, `${tc.widgetFamily} medal respectScreenScale must be false`);
    }
  }

  // Duplicate medals with IDENTICAL (emoji, tier_id, state, is_rest_today, pixelSize) reuse cached DrawContext images
  const dupHabits = Array.from({ length: 6 }, (_, i) => ({
    id: 400 + i,
    name: `Dup ${i + 1}`,
    emoji: "🔥",
    color: "indigo",
    completed_today: false,
    current_streak: 30,
    streak_unit: "days",
  }));
  const dupBadges = dupHabits.map((h) => ({
    habit_id: h.id,
    theme: "read",
    tier_id: "automatic",
    material: "gold",
    state: "active",
    is_rest_today: false,
    tier_label: "Automatic",
    unit: "days",
    current_value: 30,
  }));
  const dupRes = await makeHarness({
    widgetFamily: "large",
    responseSummary: makeSummary({ habits: dupHabits, featured_badges: dupBadges }),
  }).run();

  const dupBgCtx = dupRes.widget.backgroundImage.ctx;
  const renderedCardMedals = collectImages(dupRes.widget).filter(
    (img) => img.imageSize && img.imageSize.width === 24 && img.imageSize.height === 24
  );
  const dupCardMedalCtxs = dupRes.drawContexts.filter(
    (c) => c !== dupBgCtx && c.size.width === 56 && c.size.height === 56
  );
  assert.equal(renderedCardMedals.length, 6, "expected 6 rendered duplicate card medals");
  assert.equal(
    dupCardMedalCtxs.length,
    1,
    `expected 1 memoized 56x56 DrawContext for identical duplicate medals, got ${dupCardMedalCtxs.length}`
  );
  assert.equal(dupCardMedalCtxs[0].respectScreenScale, false);

  // Different emojis with identical (tier_id, state, is_rest_today, pixelSize) must NOT collide
  const diffEmojiHabits = ["📚", "🏃", "🧘", "💧", "🛌", "🎸"].map((emoji, i) => ({
    id: 500 + i,
    name: `Distinct ${i + 1}`,
    emoji,
    color: "emerald",
    completed_today: false,
    current_streak: 30,
    streak_unit: "days",
  }));
  const diffEmojiBadges = diffEmojiHabits.map((h) => ({
    habit_id: h.id,
    theme: "orbit",
    tier_id: "automatic",
    material: "gold",
    state: "active",
    is_rest_today: false,
    tier_label: "Automatic",
    unit: "days",
    current_value: 30,
  }));
  const diffRes = await makeHarness({
    widgetFamily: "large",
    responseSummary: makeSummary({ habits: diffEmojiHabits, featured_badges: diffEmojiBadges }),
  }).run();
  const diffBgCtx = diffRes.widget.backgroundImage.ctx;
  const diffCardMedalCtxs = diffRes.drawContexts.filter(
    (c) => c !== diffBgCtx && c.size.width === 56 && c.size.height === 56
  );
  assert.equal(
    diffCardMedalCtxs.length,
    6,
    `expected 6 distinct 56x56 DrawContexts when emojis differ, got ${diffCardMedalCtxs.length}`
  );
  const drawnEmojis = diffCardMedalCtxs.map((c) => {
    const d = c.textDraws.find((td) => td.centered);
    return d ? d.text : null;
  });
  for (const emoji of ["📚", "🏃", "🧘", "💧", "🛌", "🎸"]) {
    assert.ok(drawnEmojis.includes(emoji), `expected emoji '${emoji}' to be drawn via drawTextInRect`);
  }
});

await runTest("All 8 automaticity tier crest styles render with escalating structure, emoji fallback, and status overlays", async () => {
  const tiers = [
    { id: "spark", material: "iron", emoji: "⚡" },
    { id: "seed", material: "bronze", emoji: "🌱" },
    { id: "momentum", material: "copper", emoji: "🔥" },
    { id: "groove", material: "silver", emoji: "🎯" },
    { id: "automatic", material: "gold", emoji: "🏆" },
    { id: "cemented", material: "platinum", emoji: "🛡️" },
    { id: "anchored", material: "obsidian", emoji: "⚓" },
    { id: "permanent", material: "diamond", emoji: "💎" },
  ];

  const fillCounts = {};
  for (const tier of tiers) {
    const habit = {
      id: 600 + tiers.indexOf(tier),
      name: `${tier.id} habit`,
      emoji: tier.emoji,
      color: "indigo",
      completed_today: true,
      current_streak: 30,
      streak_unit: "days",
    };
    const badge = {
      habit_id: habit.id,
      tier_id: tier.id,
      material: tier.material,
      state: "active",
      is_rest_today: false,
      tier_label: tier.id,
      unit: "days",
      current_value: 30,
    };
    const res = await makeHarness({
      widgetFamily: "small",
      widgetParameter: String(habit.id),
      responseSummary: makeSummary({ habits: [habit], featured_badges: [badge] }),
    }).run();

    assert.equal(res.consoleErrors.length, 0, `${tier.id} crest had console errors`);
    const medals = collectImages(res.widget).filter(
      (img) => img.imageSize && img.imageSize.width === 38 && img.imageSize.height === 38
    );
    assert.equal(medals.length, 1, `${tier.id} small widget must render 1 38x38 crest`);
    const ctx = medals[0].image.ctx;
    assert.ok(ctx.size.width <= 88 && ctx.size.height <= 88, `${tier.id} crest DrawContext must be <= 88x88`);
    assert.equal(ctx.respectScreenScale, false, `${tier.id} crest must set respectScreenScale = false`);
    assert.ok(
      ctx.textDraws.some((d) => d.text === tier.emoji && d.centered === true),
      `${tier.id} crest must draw real emoji '${tier.emoji}' centered via drawTextInRect`
    );
    fillCounts[tier.id] = ctx.fills.length;
  }

  // Higher bracket crests add wings, inner bevels, and crowns => strictly more fill ops
  assert.ok(fillCounts.momentum > fillCounts.spark, "Bracket 2 (momentum) must draw more geometry than Bracket 1 (spark)");
  assert.ok(fillCounts.anchored > fillCounts.automatic, "Bracket 4 (anchored) must draw more geometry than Bracket 3 (automatic)");
  assert.ok(fillCounts.permanent > fillCounts.seed, "Bracket 4 (permanent) must draw more geometry than Bracket 1 (seed)");

  // Missing emoji falls back to "⭐"
  const missingHabit = {
    id: 699,
    name: "No Emoji",
    color: "indigo",
    completed_today: false,
    current_streak: 5,
    streak_unit: "days",
  };
  const missingRes = await makeHarness({
    widgetFamily: "small",
    widgetParameter: "699",
    responseSummary: makeSummary({ habits: [missingHabit], featured_badges: [] }),
  }).run();
  const missingMedals = collectImages(missingRes.widget).filter(
    (img) => img.imageSize && img.imageSize.width === 38 && img.imageSize.height === 38
  );
  assert.ok(
    missingMedals[0].image.ctx.textDraws.some((d) => d.text === "⭐" && d.centered === true),
    "Missing habit emoji must fall back to '⭐' via drawTextInRect"
  );
});

await runTest("Overflow scaling with 14 habits prioritizes lost/cracked/urgent ahead of done/rest", async () => {
  const mixed14 = [];
  const badges14 = [];
  // Put done & rest FIRST to prove prioritization reorders them behind lost/cracked/urgent
  const statuses = [
    "rest", "done", "done", "rest",
    "urgent", "urgent", "urgent", "urgent", "urgent", "urgent",
    "cracked", "cracked",
    "lost", "lost",
  ];
  for (let i = 0; i < 14; i++) {
    const st = statuses[i];
    const id = 700 + i;
    const name = `${st.toUpperCase()} ${i}`;
    mixed14.push({
      id,
      name,
      emoji: "⭐",
      color: "indigo",
      completed_today: st === "done",
      current_streak: i + 1,
      streak_unit: "days",
      display_badge: st === "rest" ? "Rest" : undefined,
    });
    badges14.push({
      habit_id: id,
      tier_id: "groove",
      material: "silver",
      state: st === "lost" ? "lost" : st === "cracked" ? "cracked" : "active",
      is_rest_today: st === "rest",
      tier_label: "Groove",
      unit: "days",
      current_value: i + 1,
    });
  }

  // Medium: caps at 4 cards, '+10 more', shows ONLY lost + cracked (no done/rest)
  const medRes = await makeHarness({
    widgetFamily: "medium",
    responseSummary: makeSummary({ habits: mixed14, featured_badges: badges14 }),
  }).run();
  assert.equal(medRes.consoleErrors.length, 0);
  const medTexts = collectTexts(medRes.widget);
  assert.ok(medTexts.includes("+10 more"), "Medium with 14 habits must render '+10 more'");
  const medMedals = collectImages(medRes.widget).filter(
    (img) => img.imageSize && img.imageSize.width === 24 && img.imageSize.height === 24
  );
  assert.equal(medMedals.length, 4, "Medium must cap at 4 cards");
  assert.ok(medTexts.includes("LOST 12") && medTexts.includes("LOST 13"), "Medium must surface lost habits first");
  assert.ok(medTexts.includes("CRACKED 10") && medTexts.includes("CRACKED 11"), "Medium must surface cracked habits ahead of urgent/done/rest");
  assert.equal(medTexts.some((t) => t.startsWith("DONE ") || t.startsWith("REST ")), false, "Medium must push done/rest behind urgent habits");

  // Large: caps at 10 cards, '+4 more in Orbit', includes lost + cracked + urgent and excludes done/rest
  const largeRes = await makeHarness({
    widgetFamily: "large",
    responseSummary: makeSummary({ habits: mixed14, featured_badges: badges14 }),
  }).run();
  assert.equal(largeRes.consoleErrors.length, 0);
  const largeTexts = collectTexts(largeRes.widget);
  assert.ok(largeTexts.includes("+4 more in Orbit"), "Large with 14 habits must render '+4 more in Orbit'");
  const largeCardMedals = collectImages(largeRes.widget).filter(
    (img) => img.imageSize && img.imageSize.width === 20 && img.imageSize.height === 20
  );
  assert.equal(largeCardMedals.length, 10, "Large must cap at 10 cards");
  assert.ok(largeTexts.includes("LOST 12") && largeTexts.includes("LOST 13"), "Large must surface lost habits first");
  assert.ok(largeTexts.includes("CRACKED 10") && largeTexts.includes("CRACKED 11"), "Large must surface cracked habits");
  assert.equal(largeTexts.some((t) => t.startsWith("DONE ") || t.startsWith("REST ")), false, "Large must push done/rest beyond cap of 10");
});

await runTest("extraLarge and unknown widgetFamily fall back to large layout with Medal Shelf", async () => {
  for (const family of ["extraLarge", "unknownSize"]) {
    const res = await makeHarness({
      widgetFamily: family,
      responseSummary: makeSummary(),
    }).run();

    assert.equal(res.consoleErrors.length, 0, `${family} had console errors`);
    assert.equal(res.completed, true, `${family} did not call Script.complete()`);
    assert.ok(res.widget.backgroundImage, `${family} must assign backgroundImage`);
    assert.equal(res.widget.backgroundImage.width, 676, `${family} must fall back to 676 width`);
    assert.equal(res.widget.backgroundImage.height, 708, `${family} must fall back to 708 height`);

    const shelfMedals = collectImages(res.widget).filter(
      (img) => img.imageSize && img.imageSize.width === 26 && img.imageSize.height === 26
    );
    assert.equal(shelfMedals.length, 2, `${family} must render Medal Shelf footer medals`);
  }
});

await runTest("Top-level try/catch renders visible fallback widget on DrawContext error", async () => {
  const errMsg = "Canvas allocation boom";
  const res = await makeHarness({
    widgetFamily: "large",
    responseSummary: makeSummary(),
    drawContextError: new Error(errMsg),
  }).run();

  assert.equal(res.completed, true, "fallback widget must still call Script.complete()");
  assert.ok(res.widget, "fallback widget must be assigned to Script.setWidget");
  assert.equal(
    res.widget.backgroundColor && res.widget.backgroundColor.hex.toLowerCase(),
    "#0f172a",
    "fallback widget backgroundColor must be #0f172a"
  );
  const texts = collectTexts(res.widget);
  assert.ok(
    texts.some((t) => t.includes("Habit Orbit — Render Error:") && t.includes(errMsg)),
    `fallback widget must display render error message, got: ${JSON.stringify(texts)}`
  );
});

await runTest("Habit-specific deep links and badges deep link wire across Small, Medium, and Large widgets", async () => {
  const baseUrlMatch = SOURCE.match(/^\s*const\s+BASE_URL\s*=\s*"([^"]+)"/m);
  assert.ok(baseUrlMatch, "Must declare const BASE_URL string literal");
  const baseUrl = baseUrlMatch[1];
  const badgesUrl = baseUrl + "/?open=badges";
  const expectedHabitUrl = (id) => baseUrl + "/?habit=" + encodeURIComponent(String(id));

  const summary = makeSummary({ habits: makeHabits(6) });

  // Large: default widget.url = BASE_URL + "/", habit cards -> /?habit=<id>, medal shelf + headline pill -> /?open=badges
  const largeRes = await makeHarness({
    widgetFamily: "large",
    responseSummary: summary,
  }).run();
  assert.equal(largeRes.consoleErrors.length, 0);
  assert.equal(largeRes.widget.url, baseUrl + "/", "Large widget.url must default to BASE_URL + '/'");
  const largeStacks = collectStacks(largeRes.widget);
  const largeHabitUrls = largeStacks.map((s) => s.url).filter((u) => typeof u === "string" && u.includes("/?habit="));
  assert.equal(largeHabitUrls.length, 6, "Large widget must attach habit deep links to all 6 habit cards");
  for (const h of summary.habits) {
    assert.ok(
      largeHabitUrls.includes(expectedHabitUrl(h.id)),
      `Large widget must link habit ${h.id} to ${expectedHabitUrl(h.id)}`
    );
  }
  const largeBadgeStacks = largeStacks.filter((s) => s.url === badgesUrl);
  assert.ok(
    largeBadgeStacks.length >= 2,
    "Large widget must attach /?open=badges to both headlinePill and Medal Shelf"
  );

  // Medium: default widget.url = BASE_URL + "/", 4 cards -> /?habit=<id>, header + pill -> /?open=badges
  const medRes = await makeHarness({
    widgetFamily: "medium",
    responseSummary: summary,
  }).run();
  assert.equal(medRes.consoleErrors.length, 0);
  assert.equal(medRes.widget.url, baseUrl + "/", "Medium widget.url must default to BASE_URL + '/'");
  const medStacks = collectStacks(medRes.widget);
  const medHabitUrls = medStacks.map((s) => s.url).filter((u) => typeof u === "string" && u.includes("/?habit="));
  assert.equal(medHabitUrls.length, 4, "Medium widget must attach habit deep links to all 4 habit cards");
  const uniqueMedHabitUrls = new Set(medHabitUrls);
  assert.equal(uniqueMedHabitUrls.size, 4, "Medium widget habit card deep links must be distinct");
  const validHabitUrls = new Set(summary.habits.map((h) => expectedHabitUrl(h.id)));
  for (const u of medHabitUrls) {
    assert.ok(validHabitUrls.has(u), `Medium widget card url ${u} must match a habit deep link`);
  }
  const medBadgeStacks = medStacks.filter((s) => s.url === badgesUrl);
  assert.ok(
    medBadgeStacks.length >= 2,
    "Medium widget must attach /?open=badges to both header and status pill"
  );

  // Small multi-habit: default widget.url = BASE_URL + "/", rows -> /?habit=<id>
  const smallMultiRes = await makeHarness({
    widgetFamily: "small",
    widgetParameter: "",
    responseSummary: summary,
  }).run();
  assert.equal(smallMultiRes.consoleErrors.length, 0);
  assert.equal(smallMultiRes.widget.url, baseUrl + "/", "Small multi-habit widget.url must default to BASE_URL + '/'");
  const smallStacks = collectStacks(smallMultiRes.widget);
  const smallHabitUrls = smallStacks.map((s) => s.url).filter((u) => typeof u === "string" && u.includes("/?habit="));
  assert.ok(smallHabitUrls.length >= 1, "Small multi-habit widget must attach habit deep links to rows");
  for (const u of smallHabitUrls) {
    assert.ok(validHabitUrls.has(u), `Small row url ${u} must match a habit deep link`);
  }

  // Small single-habit: widget.url points to /?habit=<id>
  const singleRes = await makeHarness({
    widgetFamily: "small",
    widgetParameter: "102",
    responseSummary: summary,
  }).run();
  assert.equal(singleRes.consoleErrors.length, 0);
  assert.equal(singleRes.widget.url, expectedHabitUrl(102), "Single-habit Small widget.url must point to /?habit=102");

  // Encoding check for habit IDs containing spaces/special characters
  const encodedRes = await makeHarness({
    widgetFamily: "small",
    widgetParameter: "alpha beta",
    responseSummary: makeSummary({
      habits: [
        {
          id: "alpha beta",
          name: "Encoded Habit",
          emoji: "🔗",
          color: "indigo",
          completed_today: false,
          current_streak: 1,
          streak_unit: "days",
        },
      ],
    }),
  }).run();
  assert.equal(
    encodedRes.widget.url,
    baseUrl + "/?habit=" + encodeURIComponent("alpha beta"),
    "Deep link must encode special characters in habit.id"
  );
});

console.log(`ALL ${passed} SCRIPTABLE WIDGET TESTS PASSED`);
