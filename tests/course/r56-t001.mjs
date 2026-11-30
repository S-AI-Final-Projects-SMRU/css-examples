// R56-T001: keyboard regression for learn/sizing/vw-vh.html
//
// Checks that the page's real interactive controls (CSS textarea, HTML
// textarea, Reset button) can be reached with Tab, show a visible focus
// indicator, and can be operated with the keyboard alone.
//
// Run from the repository root:
//   npm ci
//   npx playwright install chromium
//   node tests/course/r56-t001.mjs
//
// Exit code is 0 when every check passes and 1 when any check fails or the
// page throws an unexpected error.
//
// Self-check: R56_T001_MUTATION=hide-focus injects CSS that removes the focus
// indicator, so the same test must fail (exit 1). This proves the check can
// actually catch a broken page. The mutation is only applied inside the test,
// never to the page source.

import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PAGE_PATH = "/learn/sizing/vw-vh.html";
const VIEWPORT = { width: 1280, height: 800 };
const EVIDENCE_DIR = path.join(ROOT, "work", "R56-T001");
const MUTATION = process.env.R56_T001_MUTATION || "";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

// ---------- tiny static server for the repository ----------

function startServer() {
  const server = http.createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const filePath = path.normalize(path.join(ROOT, urlPath));
      if (!filePath.startsWith(ROOT)) {
        res.writeHead(403).end("Forbidden");
        return;
      }
      const body = await readFile(filePath);
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream",
      });
      res.end(body);
    } catch {
      res.writeHead(404).end("Not found");
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function waitForServer(url, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Server did not become ready at ${url}`);
}

// ---------- check bookkeeping ----------

const checks = [];
function check(name, expected, actual, pass = Object.is(expected, actual)) {
  checks.push({ name, expected, actual, pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}`);
  if (!pass) {
    console.log(`      expected: ${JSON.stringify(expected)}`);
    console.log(`      actual:   ${JSON.stringify(actual)}`);
  }
}

// ---------- page helpers ----------

const activeId = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "body";
    if (el.id) return `#${el.id}`;
    if (el.classList.contains("playable-css")) return "textarea.playable-css";
    if (el.classList.contains("playable-html")) return "textarea.playable-html";
    return el.tagName.toLowerCase();
  });

const focusStyle = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    const cs = getComputedStyle(el);
    return {
      focusVisible: el.matches(":focus-visible"),
      outlineStyle: cs.outlineStyle,
      outlineWidth: cs.outlineWidth,
      boxShadow: cs.boxShadow,
    };
  });

const hasVisibleIndicator = (s) =>
  s.focusVisible &&
  ((s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) ||
    s.boxShadow !== "none");

const boxWidth = (page) =>
  page.evaluate(() =>
    Math.round(document.querySelector(".preview .box").getBoundingClientRect().width),
  );

const boxText = (page) =>
  page.evaluate(() => document.querySelector(".preview .box").textContent.trim());

async function clipAround(page, selector) {
  const b = await page.locator(selector).boundingBox();
  const pad = 6;
  return {
    x: Math.max(0, b.x - pad),
    y: Math.max(0, b.y - pad),
    width: b.width + pad * 2,
    height: b.height + pad * 2,
  };
}

async function replaceTextWithKeyboard(page, text) {
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(text);
}

// ---------- main test ----------

async function run() {
  const pageErrors = [];
  let server;
  let browser;
  const startedAt = new Date().toISOString();
  let browserVersion = "unknown";

  try {
    server = await startServer();
    const base = `http://127.0.0.1:${server.address().port}`;
    const url = base + PAGE_PATH;
    await waitForServer(url);

    browser = await chromium.launch();
    browserVersion = browser.version();
    const context = await browser.newContext({ viewport: VIEWPORT }); // fresh context
    const page = await context.newPage();

    page.on("pageerror", (err) => pageErrors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") pageErrors.push(`console.error: ${msg.text()}`);
    });
    page.on("requestfailed", (req) =>
      pageErrors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText}`),
    );
    page.on("response", (res) => {
      if (res.status() >= 400) pageErrors.push(`HTTP ${res.status()}: ${res.url()}`);
    });

    await page.goto(url, { waitUntil: "load" });

    if (MUTATION === "hide-focus") {
      await page.addStyleTag({
        content:
          "*:focus, *:focus-visible { outline: none !important; box-shadow: none !important; }",
      });
      console.log("NOTE  mutation 'hide-focus' applied (test is expected to FAIL)");
    }

    const originalCss = await page.locator("textarea.playable-css").inputValue();
    const originalHtml = await page.locator("textarea.playable-html").inputValue();

    // 1. Baseline layout: .box is 20vw wide (20% of 1280 = 256px).
    check("baseline .box width is 20vw (256px)", 256, await boxWidth(page));

    // 2. No positive tabindex anywhere on the page.
    const positiveTabindex = await page.evaluate(
      () =>
        [...document.querySelectorAll("[tabindex]")].filter((el) => el.tabIndex > 0)
          .length,
    );
    check("no element uses a positive tabindex", 0, positiveTabindex);

    // Unfocused screenshots, used to prove the focus ring changes pixels.
    const targets = [
      "textarea.playable-css",
      "textarea.playable-html",
      "#reset",
    ];
    const unfocused = {};
    for (const sel of targets) {
      unfocused[sel] = await page.screenshot({ clip: await clipAround(page, sel) });
    }

    // 3. Tab order and visible focus on each control.
    for (const sel of targets) {
      await page.keyboard.press("Tab");
      check(`Tab reaches ${sel}`, sel, await activeId(page));

      const style = await focusStyle(page);
      check(
        `${sel} shows a visible focus indicator`,
        true,
        hasVisibleIndicator(style),
      );

      const clip = await clipAround(page, sel);
      const focused = await page.screenshot({ clip });
      check(
        `${sel} looks different when focused (pixel diff)`,
        true,
        !focused.equals(unfocused[sel]),
      );
      const safeName = sel.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
      await page.screenshot({
        clip,
        path: path.join(EVIDENCE_DIR, `${MUTATION ? "mutation-" : ""}focus-${safeName}.png`),
      });
    }

    // 4. Keyboard activation: edit CSS with the keyboard only.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    check("Shift+Tab returns to the CSS textarea", "textarea.playable-css", await activeId(page));
    const newCss = ".box { border: 5px solid darkblue; width: 50vw; height: 20vh; font-size: 10vh; }";
    await replaceTextWithKeyboard(page, newCss);
    check("typing CSS updates the preview (.box width 50vw = 640px)", 640, await boxWidth(page));

    // 5. Keyboard activation: edit HTML with the keyboard only.
    await page.keyboard.press("Tab");
    check("Tab moves from CSS to HTML textarea", "textarea.playable-html", await activeId(page));
    await replaceTextWithKeyboard(page, '<div class="box">B</div>');
    check("typing HTML updates the preview text", "B", await boxText(page));

    // 6. Reset with Enter.
    await page.keyboard.press("Tab");
    check("Tab moves from HTML textarea to Reset", "#reset", await activeId(page));
    await page.keyboard.press("Enter");
    check("Enter on Reset restores the CSS", originalCss, await page.locator("textarea.playable-css").inputValue());
    check("Enter on Reset restores the HTML", originalHtml, await page.locator("textarea.playable-html").inputValue());
    check("Enter on Reset restores .box width (256px)", 256, await boxWidth(page));
    check("Enter on Reset restores .box text", "A", await boxText(page));
    check("focus stays on Reset after Enter", "#reset", await activeId(page));

    // 7. Reset with Space.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await replaceTextWithKeyboard(page, ".box { border: 5px solid darkblue; width: 30vw; height: 20vh; font-size: 10vh; }");
    check("second CSS edit applies (.box width 30vw = 384px)", 384, await boxWidth(page));
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    check("Space on Reset restores the CSS", originalCss, await page.locator("textarea.playable-css").inputValue());
    check("Space on Reset restores .box width (256px)", 256, await boxWidth(page));

    // 8. No unexpected page errors during the whole run.
    check("no unexpected page errors", "[]", JSON.stringify(pageErrors));

    await context.close();
  } catch (err) {
    check("test ran without crashing", "no exception", String(err && err.stack || err), false);
  } finally {
    if (browser) await browser.close();
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
  }

  const failed = checks.filter((c) => !c.pass).length;
  const results = {
    task: "R56-T001",
    page: PAGE_PATH,
    mutation: MUTATION || null,
    startedAt,
    inputs: {
      viewport: VIEWPORT,
      keys: ["Tab", "Shift+Tab", "ControlOrMeta+A", "Backspace", "Enter", "Space"],
      typedCss: [
        ".box { ... width: 50vw ... }",
        ".box { ... width: 30vw ... }",
      ],
      typedHtml: '<div class="box">B</div>',
    },
    tools: {
      node: process.version,
      playwright: require("playwright/package.json").version,
      chromium: browserVersion,
      platform: `${process.platform} ${process.arch}`,
    },
    summary: { total: checks.length, passed: checks.length - failed, failed },
    checks,
  };
  await writeFile(
    path.join(EVIDENCE_DIR, MUTATION ? "mutation-results.json" : "results.json"),
    JSON.stringify(results, null, 2) + "\n",
  );

  console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
  return failed === 0;
}

await mkdir(EVIDENCE_DIR, { recursive: true });
const ok = await run().catch((err) => {
  console.error(err);
  return false;
});
process.exitCode = ok ? 0 : 1;
