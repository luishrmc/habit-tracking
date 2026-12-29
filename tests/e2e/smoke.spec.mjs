#!/usr/bin/env node
/**
 * Minimal real-browser Playwright smoke test for Orbit (Desktop 1280x800 + Mobile 390x844).
 * Uses host Google Chrome / Chromium via playwright-core (no 150MB browser download needed).
 *
 * Usage:
 *   node tests/e2e/smoke.spec.mjs
 *   E2E_BASE_URL=https://g15.tail41ba90.ts.net:8000 node tests/e2e/smoke.spec.mjs
 */

import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const BASE_URL = (process.env.E2E_BASE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) {
  console.error("[FAIL][e2e] No Chrome/Chromium binary found. Set CHROME_PATH or install google-chrome.");
  process.exit(1);
}

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 800, isMobile: false, hasTouch: false },
  { name: "mobile", width: 390, height: 844, isMobile: true, hasTouch: true },
];

async function checkModal(page, { openSelector, modalSelector, closeSelector, label, viewportHeight }) {
  const openBtn = page.locator(`${openSelector} >> visible=true`).first();
  if ((await openBtn.count()) === 0) {
    console.log(`  [SKIP] ${label}: no visible trigger ${openSelector}`);
    return;
  }
  await openBtn.click();
  const modal = page.locator(modalSelector);
  await modal.waitFor({ state: "visible", timeout: 5000 });
  const box = await modal.boundingBox();
  if (!box || box.width <= 0 || box.height <= 0) {
    throw new Error(`${label}: modal ${modalSelector} has empty bounding box`);
  }
  const innerDialog = modal.locator("> div").first();
  const dialogBox = (await innerDialog.count()) > 0 ? await innerDialog.boundingBox() : box;
  if (dialogBox && dialogBox.height > viewportHeight + 2) {
    throw new Error(`${label}: dialog height ${Math.round(dialogBox.height)}px exceeds viewport ${viewportHeight}px`);
  }
  const closeBtn = modal.locator(closeSelector).first();
  if ((await closeBtn.count()) > 0) {
    await closeBtn.click();
  } else {
    await page.keyboard.press("Escape");
  }
  await modal.waitFor({ state: "hidden", timeout: 5000 });
  console.log(`  [OK] ${label}: opened, fit within ${viewportHeight}px (dialog=${Math.round(dialogBox?.height || box.height)}px), closed`);
}

async function runViewport(browser, vp) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.isMobile,
    hasTouch: vp.hasTouch,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  console.log(`\n=== E2E Smoke: ${vp.name} (${vp.width}x${vp.height}) @ ${BASE_URL} ===`);
  const resp = await page.goto(BASE_URL, { waitUntil: "networkidle", timeout: 15000 });
  if (!resp || resp.status() !== 200) {
    throw new Error(`${vp.name}: unexpected HTTP status ${resp ? resp.status() : "none"}`);
  }
  await page.waitForSelector("#openBadgesBtn", { state: "visible", timeout: 10000 });

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  if (overflow.scrollWidth > overflow.clientWidth) {
    throw new Error(`${vp.name}: horizontal overflow detected (scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth})`);
  }
  console.log(`  [OK] Overflow: scrollWidth=${overflow.scrollWidth} <= clientWidth=${overflow.clientWidth}`);

  await checkModal(page, {
    openSelector: "#openBadgesBtn",
    modalSelector: "#badgesModal",
    closeSelector: '[data-action="close-badges"]',
    label: "#badgesModal",
    viewportHeight: vp.height,
  });

  await checkModal(page, {
    openSelector: "#openBackupBtn",
    modalSelector: "#backupModal",
    closeSelector: '[data-action="close-backup"]',
    label: "#backupModal",
    viewportHeight: vp.height,
  });

  await checkModal(page, {
    openSelector: '[data-action="open-action-sheet"]',
    modalSelector: "#habitActionModal",
    closeSelector: '[data-action="close-action-sheet"]',
    label: "#habitActionModal",
    viewportHeight: vp.height,
  });

  if (consoleErrors.length > 0) {
    throw new Error(`${vp.name}: console.error(s): ${consoleErrors.join(" | ")}`);
  }
  if (pageErrors.length > 0) {
    throw new Error(`${vp.name}: uncaught pageerror(s): ${pageErrors.join(" | ")}`);
  }
  console.log(`  [OK] Console/page errors: 0 console.error, 0 pageerror`);

  await context.close();
}

const browser = await chromium.launch({ executablePath, headless: true });
try {
  for (const vp of VIEWPORTS) {
    await runViewport(browser, vp);
  }
  console.log("\n[OK][e2e] All Playwright desktop & mobile smoke checks passed.");
} finally {
  await browser.close();
}
