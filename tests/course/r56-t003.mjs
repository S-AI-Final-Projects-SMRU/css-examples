// R56-T003: failed-asset / fallback regression for counter-style-demo
//
// The demo's code box (`.code`, id #code) uses a background image from
// https://developer.cdn.mozilla.net/media/redesign/img/blueprint-dark.png.
// That URL no longer serves an image (it returns MDN's "Page not found").
// This check never touches the real network: the image request is answered by
// a local fixture so the result is the same every run.
//
//   1. "failed" fixture   - the image request gets a 404.
//      The code box must still have its own readable background colour,
//      show the code, and the style picker must keep working.
//   2. "restored" fixture - the image request gets a local PNG.
//      The image must paint, the text must stay readable, no errors at all.
//
// Run from the repository root:
//   npm ci
//   npx playwright install chromium
//   node tests/course/r56-t003.mjs
//
// Exit code is 0 when every check passes and 1 when any check fails or the
// page throws an unexpected error. Results are written to work/R56-T003/
// (set R56_T003_LABEL=baseline to save a run under baseline-* names).

import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PAGE_PATH = "/counter-style-demo/index.html";
const VIEWPORT = { width: 1280, height: 800 };
const IMAGE_URL = "https://developer.cdn.mozilla.net/media/redesign/img/blueprint-dark.png";
const FIXTURE_PNG = path.join(ROOT, "tests", "course", "fixtures", "r56-t003-blueprint.png");
const EVIDENCE_DIR = path.join(ROOT, "work", "R56-T003");
const LABEL = process.env.R56_T003_LABEL || "";
const MIN_CONTRAST = 4.5; // WCAG AA for normal text

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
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

// ---------- colour helpers (WCAG contrast) ----------

function parseRgb(str) {
  const m = str.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return { r, g, b, a };
}

function luminance({ r, g, b }) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

// ---------- one scenario ----------

async function runScenario(browser, url, mode, fixturePng) {
  const context = await browser.newContext({ viewport: VIEWPORT }); // fresh context
  const errors = [];
  const imageRequests = [];
  const otherExternal = [];

  // Answer every request locally; nothing reaches the public internet.
  await context.route("**/*", async (route) => {
    const reqUrl = route.request().url();
    if (reqUrl.startsWith("http://127.0.0.1")) return route.continue();
    if (reqUrl === IMAGE_URL) {
      imageRequests.push(reqUrl);
      if (mode === "failed") {
        return route.fulfill({ status: 404, contentType: "text/html", body: "Page not found" });
      }
      return route.fulfill({ status: 200, contentType: "image/png", body: fixturePng });
    }
    otherExternal.push(reqUrl);
    return route.abort();
  });

  const page = await context.newPage();
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const expectedImageFailure = mode === "failed" && msg.location().url === IMAGE_URL;
    if (!expectedImageFailure) errors.push(`console.error: ${msg.text()}`);
  });

  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);

  const state = () =>
    page.evaluate(() => {
      const code = document.querySelector("#code");
      const cs = getComputedStyle(code);
      const r = code.getBoundingClientRect();
      const h1 = getComputedStyle(document.querySelector(".header h1"));
      return {
        codeText: code.textContent,
        codeColor: cs.color,
        codeBackgroundColor: cs.backgroundColor,
        codeBackgroundImage: cs.backgroundImage,
        codeVisible: r.width > 0 && r.height > 0,
        listItems: document.querySelectorAll("#demo-list li").length,
        listClass: document.querySelector("#demo-list").className,
        selectValue: document.querySelector("#style-select").value,
        h1FontFamily: h1.fontFamily,
      };
    });

  const s = await state();
  const tag = `[${mode}]`;

  // The page itself still renders its content.
  check(`${tag} list shows all 30 items`, 30, s.listItems);
  check(`${tag} picker starts on "cyclic"`, "cyclic", s.selectValue);
  check(`${tag} code box shows the cyclic example`, true, s.codeText.includes("system: cyclic"));
  check(`${tag} code box is visible`, true, s.codeVisible);

  // The code box has its own background colour (not transparent), so it
  // stays a visible, readable panel even when the image is missing.
  const bg = parseRgb(s.codeBackgroundColor);
  const fg = parseRgb(s.codeColor);
  check(
    `${tag} code box has its own fallback background colour`,
    "opaque colour",
    s.codeBackgroundColor,
    !!bg && bg.a === 1,
  );
  const ratio = bg && bg.a === 1 && fg ? contrast(fg, bg) : 0;
  check(
    `${tag} code text vs fallback colour contrast >= ${MIN_CONTRAST}:1`,
    `>= ${MIN_CONTRAST}`,
    ratio,
    ratio >= MIN_CONTRAST,
  );

  // The heading font has a generic family at the end, so a missing web font
  // falls back to a readable system font.
  check(
    `${tag} heading font list ends with a generic family`,
    "sans-serif",
    s.h1FontFamily.split(",").at(-1).trim(),
  );

  // The image request happened and nothing else left the machine.
  check(`${tag} background image was requested once`, 1, imageRequests.length);
  check(`${tag} no other external requests`, "[]", JSON.stringify(otherExternal));

  // Screenshot of the code box, used for the evidence and the paint check.
  const shot = await page.locator("#code").screenshot({
    path: path.join(EVIDENCE_DIR, `${LABEL ? LABEL + "-" : ""}${mode}-code-box.png`),
  });

  // Recovery after valid input: choose another style with the picker.
  await page.selectOption("#style-select", "fixed");
  const after = await state();
  check(`${tag} choosing "fixed" switches the list style`, "demo-fixed", after.listClass);
  check(`${tag} choosing "fixed" shows the fixed example`, true, after.codeText.includes("system: fixed"));
  await page.selectOption("#style-select", "cyclic");
  const back = await state();
  check(`${tag} choosing "cyclic" again restores the first example`, true, back.codeText.includes("system: cyclic"));

  // No unexpected errors (the 404 of the missing image is the only allowed one).
  check(`${tag} no unexpected page or console errors`, "[]", JSON.stringify(errors));

  await page.screenshot({
    path: path.join(EVIDENCE_DIR, `${LABEL ? LABEL + "-" : ""}${mode}-page.png`),
  });
  await context.close();
  return { state: s, contrast: ratio, shot };
}

// ---------- main test ----------

async function run() {
  let server;
  let browser;
  const startedAt = new Date().toISOString();
  let browserVersion = "unknown";
  const scenarios = {};

  try {
    const fixturePng = await readFile(FIXTURE_PNG);
    server = await startServer();
    const url = `http://127.0.0.1:${server.address().port}${PAGE_PATH}`;
    await waitForServer(url);

    browser = await chromium.launch();
    browserVersion = browser.version();

    const failed = await runScenario(browser, url, "failed", fixturePng);
    const restored = await runScenario(browser, url, "restored", fixturePng);
    scenarios.failed = { ...failed.state, contrast: failed.contrast };
    scenarios.restored = { ...restored.state, contrast: restored.contrast };

    // When the image comes back, it really paints over the fallback colour.
    check(
      "[restored] background image paints (code box differs from the failed state)",
      true,
      !restored.shot.equals(failed.shot),
    );
  } catch (err) {
    check("test ran without crashing", "no exception", String((err && err.stack) || err), false);
  } finally {
    if (browser) await browser.close();
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
  }

  const failedCount = checks.filter((c) => !c.pass).length;
  const results = {
    task: "R56-T003",
    page: PAGE_PATH,
    label: LABEL || null,
    startedAt,
    inputs: {
      viewport: VIEWPORT,
      imageUrl: IMAGE_URL,
      fixtures: {
        failed: "image request answered with HTTP 404 (like the real URL today)",
        restored: "image request answered with tests/course/fixtures/r56-t003-blueprint.png",
      },
      pickerValues: ["fixed", "cyclic"],
    },
    tools: {
      node: process.version,
      playwright: require("playwright/package.json").version,
      chromium: browserVersion,
      platform: `${process.platform} ${process.arch}`,
    },
    scenarios,
    summary: { total: checks.length, passed: checks.length - failedCount, failed: failedCount },
    checks,
  };
  await writeFile(
    path.join(EVIDENCE_DIR, `${LABEL ? LABEL + "-" : ""}results.json`),
    JSON.stringify(results, null, 2) + "\n",
  );

  console.log(`\n${checks.length - failedCount}/${checks.length} checks passed`);
  return failedCount === 0;
}

await mkdir(EVIDENCE_DIR, { recursive: true });
const ok = await run().catch((err) => {
  console.error(err);
  return false;
});
process.exitCode = ok ? 0 : 1;
