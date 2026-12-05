// R56-T004: DOM lifecycle regression for editable-samples/pages/font/index.html
//
// The page turns #editor-content into a CodeMirror editor (shared script
// editable-samples/js/editable.js). Typing applies the CSS to #example-element
// in #output, and #reset puts the starting CSS back.
//
// This check initializes the example twice (first load, then a reload) and
// interacts with it twice (edit + Reset, two rounds). It verifies that
// editors, event handlers, timers and generated DOM nodes are never
// duplicated, that every action produces exactly its intended update, and
// that the test's own instrumentation is removed afterwards.
//
// Run from the repository root:
//   npm ci
//   npx playwright install chromium
//   node tests/course/r56-t004.mjs
//
// Exit code is 0 when every check passes and 1 when any check fails or the
// page throws an unexpected error.
//
// Self-check: R56_T004_MUTATION=double-init runs editable.js a second time
// after each page load, as if the page included the script twice. The test
// must then fail (exit 1). The mutation is applied inside the test only.

import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PAGE_PATH = "/editable-samples/pages/font/index.html";
const SHARED_SCRIPT = "/editable-samples/js/editable.js";
const VIEWPORT = { width: 1280, height: 800 };
const EVIDENCE_DIR = path.join(ROOT, "work", "R56-T004");
const MUTATION = process.env.R56_T004_MUTATION || "";

const INITIAL_CSS = "font: italic 1.5em cursive;";
const INITIAL_VALUE = "font: italic 1.5em cursive;\n\n";
const TYPED = "color: blue;";
const EDITED_CSS = "font: italic 1.5em cursive; color: blue;";
// One Reset click updates #example-element twice by design: setValue() fires
// CodeMirror's "change" event (which applies the code), then the Reset handler
// applies it again. The point is that this number never grows.
const UPDATES_PER_RESET = 2;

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

// ---------- page helpers ----------

// Runs before the page's own scripts: records every setInterval the page
// starts and stops, so the test can see whether timers pile up.
function trackIntervals() {
  const live = new Set();
  const realSet = window.setInterval;
  const realClear = window.clearInterval;
  window.__r56t004 = { live, maxLive: 0, created: 0 };
  window.setInterval = function (...args) {
    const id = realSet.apply(this, args);
    live.add(id);
    window.__r56t004.created++;
    window.__r56t004.maxLive = Math.max(window.__r56t004.maxLive, live.size);
    return id;
  };
  window.clearInterval = function (id) {
    live.delete(id);
    return realClear.call(this, id);
  };
}

const snapshot = (page) =>
  page.evaluate(() => {
    const cm = document.querySelector(".CodeMirror");
    return {
      editors: document.querySelectorAll(".CodeMirror").length,
      textareaHidden: getComputedStyle(document.getElementById("editor-content")).display === "none",
      editorValue: cm ? cm.CodeMirror.getValue() : null,
      elementCss: document.getElementById("example-element").style.cssText,
      resetHidden: document.getElementById("reset").classList.contains("hidden"),
      domNodes: document.querySelectorAll("*").length,
      liveIntervals: window.__r56t004.live.size,
      maxLiveIntervals: window.__r56t004.maxLive,
    };
  });

// Counts how often the page applies the editor's CSS to the example element.
// The page's handlers call the global applyCode() by name, so wrapping it sees
// every update. uninstall() puts the original function back.
const harness = {
  install: (page) =>
    page.evaluate(() => {
      const original = window.applyCode;
      window.__r56t004.originalApplyCode = original;
      window.__r56t004.updates = 0;
      window.applyCode = function (...args) {
        window.__r56t004.updates++;
        return original.apply(this, args);
      };
    }),
  take: (page) =>
    page.evaluate(() => {
      const n = window.__r56t004.updates;
      window.__r56t004.updates = 0;
      return n;
    }),
  uninstall: (page) =>
    page.evaluate(() => {
      window.applyCode = window.__r56t004.originalApplyCode;
      const restored = window.applyCode === window.__r56t004.originalApplyCode;
      delete window.__r56t004.originalApplyCode;
      delete window.__r56t004.updates;
      return restored && !("updates" in window.__r56t004);
    }),
};

async function load(page, url, how) {
  if (how === "reload") await page.reload({ waitUntil: "load" });
  else await page.goto(url, { waitUntil: "load" });
  if (MUTATION === "double-init") {
    await page.addScriptTag({ url: SHARED_SCRIPT });
    console.log("NOTE  mutation 'double-init': editable.js ran a second time (test is expected to FAIL)");
  }
}

function checkFreshState(tag, s, baselineNodes) {
  check(`${tag} exactly one CodeMirror editor`, 1, s.editors);
  check(`${tag} original textarea is hidden behind the editor`, true, s.textareaHidden);
  check(`${tag} editor holds the starting CSS`, INITIAL_VALUE, s.editorValue);
  check(`${tag} starting CSS is applied once to the example text`, INITIAL_CSS, s.elementCss);
  check(`${tag} Reset is hidden before any edit`, true, s.resetHidden);
  check(`${tag} at most one interval timer running (cursor blink)`, true, s.maxLiveIntervals <= 1);
  if (baselineNodes !== undefined) {
    check(`${tag} same number of DOM nodes as the first load (${baselineNodes})`, baselineNodes, s.domNodes);
  }
}

async function editAndReset(page, round, baselineNodes) {
  const tag = `[round ${round}]`;

  await page.click(".CodeMirror");
  await page.keyboard.press("ControlOrMeta+End");
  await harness.take(page); // ignore anything before typing
  await page.keyboard.type(TYPED);
  const typingUpdates = await harness.take(page);
  const edited = await snapshot(page);
  check(`${tag} each typed character updates the example once (${TYPED.length})`, TYPED.length, typingUpdates);
  check(`${tag} example text gets the new CSS exactly once`, EDITED_CSS, edited.elementCss);
  check(`${tag} Reset appears after editing`, false, edited.resetHidden);
  check(`${tag} still one editor while editing`, 1, edited.editors);

  await page.click("#reset");
  const resetUpdates = await harness.take(page);
  const after = await snapshot(page);
  check(`${tag} one Reset click gives ${UPDATES_PER_RESET} updates, no more`, UPDATES_PER_RESET, resetUpdates);
  check(`${tag} Reset restores the editor`, INITIAL_VALUE, after.editorValue);
  check(`${tag} Reset restores the example CSS`, INITIAL_CSS, after.elementCss);
  check(`${tag} Reset hides itself again`, true, after.resetHidden);
  check(`${tag} still exactly one editor`, 1, after.editors);
  check(`${tag} no leftover DOM nodes (${baselineNodes})`, baselineNodes, after.domNodes);
  check(`${tag} interval timers never piled up (max 1)`, true, after.maxLiveIntervals <= 1);

  await page.screenshot({
    path: path.join(EVIDENCE_DIR, `${MUTATION ? "mutation-" : ""}after-reset-round-${round}.png`),
  });
  return { typingUpdates, resetUpdates, after };
}

// ---------- main test ----------

async function run() {
  let server;
  let browser;
  const startedAt = new Date().toISOString();
  let browserVersion = "unknown";
  const record = {};

  try {
    server = await startServer();
    const url = `http://127.0.0.1:${server.address().port}${PAGE_PATH}`;
    await waitForServer(url);

    browser = await chromium.launch();
    browserVersion = browser.version();
    const context = await browser.newContext({ viewport: VIEWPORT }); // fresh context
    await context.addInitScript(trackIntervals);
    const page = await context.newPage();

    const errors = [];
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
    });
    page.on("requestfailed", (req) =>
      errors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText}`),
    );
    page.on("response", (res) => {
      if (res.status() >= 400) errors.push(`HTTP ${res.status()}: ${res.url()}`);
    });

    // 1. First initialization.
    await load(page, url, "goto");
    const first = await snapshot(page);
    checkFreshState("[load 1]", first);
    const baselineNodes = first.domNodes;
    record.load1 = first;

    // 2. Interact twice with the same page.
    await harness.install(page);
    record.round1 = await editAndReset(page, 1, baselineNodes);
    record.round2 = await editAndReset(page, 2, baselineNodes);
    check(
      "[rounds] Reset gives the same number of updates both times",
      record.round1.resetUpdates,
      record.round2.resetUpdates,
    );
    check("[cleanup] test wrapper removed, page's own applyCode restored", true, await harness.uninstall(page));

    // 3. Second initialization (reload in the same tab).
    await load(page, url, "reload");
    const second = await snapshot(page);
    checkFreshState("[load 2]", second, baselineNodes);
    record.load2 = second;

    // 4. No unexpected page errors during the whole run.
    check("[page] no unexpected page errors", "[]", JSON.stringify(errors));

    await context.close();
  } catch (err) {
    check("test ran without crashing", "no exception", String((err && err.stack) || err), false);
  } finally {
    if (browser) await browser.close();
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
  }

  const failed = checks.filter((c) => !c.pass).length;
  const results = {
    task: "R56-T004",
    page: PAGE_PATH,
    mutation: MUTATION || null,
    startedAt,
    inputs: {
      viewport: VIEWPORT,
      initializations: ["page.goto", "page.reload"],
      rounds: 2,
      typed: TYPED,
      expectedUpdatesPerReset: UPDATES_PER_RESET,
    },
    tools: {
      node: process.version,
      playwright: require("playwright/package.json").version,
      chromium: browserVersion,
      platform: `${process.platform} ${process.arch}`,
    },
    record: {
      load1: record.load1,
      round1: record.round1 && { typingUpdates: record.round1.typingUpdates, resetUpdates: record.round1.resetUpdates, after: record.round1.after },
      round2: record.round2 && { typingUpdates: record.round2.typingUpdates, resetUpdates: record.round2.resetUpdates, after: record.round2.after },
      load2: record.load2,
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
