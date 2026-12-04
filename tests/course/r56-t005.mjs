// R56-T005: deterministic browser check for counter-style-demo (js/script.js)
//
// The demo's script switches the list style and the code sample when the
// picker (#style-select) changes. This check runs the whole demo, every one of
// its 61 styles, in two fresh browser contexts and requires both to produce
// exactly the same DOM state. Everything that could differ between runs or
// machines is locked:
//
//   - network : only the local server is used; the page's one external request
//               (a background image on developer.cdn.mozilla.net) is answered
//               with a local PNG fixture, and any other external request fails
//               the check
//   - clock   : Date is frozen at 2026-01-01T00:00:00Z
//   - random  : Math.random is a seeded generator
//   - browser : viewport, device scale, locale, timezone, colour scheme and
//               reduced motion are fixed; service workers are blocked
//
// Run from the repository root:
//   npm ci
//   npx playwright install chromium
//   node tests/course/r56-t005.mjs
//
// Exit code is 0 when every check passes and 1 when any check fails or the
// page throws an unexpected error.
//
// Self-check: R56_T005_MUTATION=live-network lets the image request go to the
// real internet instead of the fixture. The check must then fail (exit 1),
// which shows it really keeps the run independent of public servers.

import http from "node:http";
import crypto from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PAGE_PATH = "/counter-style-demo/index.html";
const IMAGE_URL = "https://developer.cdn.mozilla.net/media/redesign/img/blueprint-dark.png";
const FIXTURE_PNG = path.join(ROOT, "tests", "course", "fixtures", "r56-t005-blueprint.png");
const EVIDENCE_DIR = path.join(ROOT, "work", "R56-T005");
const MUTATION = process.env.R56_T005_MUTATION || "";

const CONTEXT_OPTIONS = {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  locale: "en-US",
  timezoneId: "UTC",
  colorScheme: "light",
  reducedMotion: "reduce",
  serviceWorkers: "block",
};
const FROZEN_TIME = Date.UTC(2026, 0, 1); // 2026-01-01T00:00:00Z
const RANDOM_SEED = 56005;

// The demo's own @counter-style names (css/style.css); predefined styles use
// their keyword directly.
const CUSTOM_STYLE_NAMES = {
  cyclic: "demo-cyclic",
  fixed: "cs-fixed",
  symbolic: "cs-symbolic",
  alphabetic: "cs-alphabetic",
  numeric: "cs-numeric",
  additive: "cs-additive-roman",
  extends: "cs-extends",
};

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

// ---------- locked clock and randomness (runs before the page's scripts) ----------

function lockClockAndRandom({ time, seed }) {
  const RealDate = Date;
  const calls = { date: 0, random: 0 };
  class FrozenDate extends RealDate {
    constructor(...args) {
      calls.date++;
      super(...(args.length ? args : [time]));
    }
    static now() {
      calls.date++;
      return time;
    }
  }
  window.Date = FrozenDate;
  let s = seed >>> 0;
  Math.random = () => {
    calls.random++;
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.__r56t005 = { calls };
}

// ---------- one full run in a fresh context ----------

async function runOnce(browser, base, fixturePng, runNo) {
  const context = await browser.newContext(CONTEXT_OPTIONS);
  await context.addInitScript(lockClockAndRandom, { time: FROZEN_TIME, seed: RANDOM_SEED });

  const external = [];
  const imageServed = [];
  await context.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(base)) return route.continue();
    if (url === IMAGE_URL && MUTATION !== "live-network") {
      imageServed.push(url);
      return route.fulfill({ status: 200, contentType: "image/png", body: fixturePng });
    }
    external.push(url);
    if (MUTATION === "live-network") return route.continue(); // let it reach the internet
    return route.abort();
  });

  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error" && msg.location().url !== IMAGE_URL) {
      errors.push(`console.error: ${msg.text()}`);
    }
  });

  await page.goto(base + PAGE_PATH, { waitUntil: "load" });

  const read = () =>
    page.evaluate(() => {
      const li = document.querySelector("#demo-list li");
      return {
        picker: document.querySelector("#style-select").value,
        listClass: document.querySelector("#demo-list").className,
        listStyleType: getComputedStyle(li).listStyleType,
        items: document.querySelectorAll("#demo-list li").length,
        code: document.querySelector("#code").textContent.trim(),
      };
    });

  const initial = await read();
  // Enabled options only: the disabled ones ("Numeric ▼" etc.) are group headings.
  const values = await page.$$eval("#style-select option", (opts) => [
    ...new Set(opts.filter((o) => !o.disabled).map((o) => o.value)),
  ]);
  const styles = [];
  for (const value of values) {
    await page.selectOption("#style-select", value);
    styles.push({ value, ...(await read()) });
  }

  // Reload after choosing a style: the demo starts again from "cyclic".
  await page.selectOption("#style-select", "hebrew");
  await page.reload({ waitUntil: "load" });
  const afterReload = await read();

  const env = await page.evaluate(() => ({
    webFonts: document.fonts.size,
    dateCalls: window.__r56t005.calls.date,
    randomCalls: window.__r56t005.calls.random,
    devicePixelRatio: window.devicePixelRatio,
    language: navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    innerWidth: window.innerWidth,
  }));

  await page.screenshot({
    path: path.join(EVIDENCE_DIR, `${MUTATION ? "mutation-" : ""}run-${runNo}.png`),
  });
  await context.close();

  const state = { initial, styles, afterReload };
  return {
    state,
    hash: crypto.createHash("sha256").update(JSON.stringify(state)).digest("hex"),
    external,
    imageServed,
    errors,
    env,
  };
}

// ---------- main test ----------

async function run() {
  let server;
  let browser;
  const startedAt = new Date().toISOString();
  let browserVersion = "unknown";
  const runs = [];

  try {
    const fixturePng = await readFile(FIXTURE_PNG);
    server = await startServer();
    const base = `http://127.0.0.1:${server.address().port}`;
    await waitForServer(base + PAGE_PATH);

    browser = await chromium.launch();
    browserVersion = browser.version();
    if (MUTATION) console.log(`NOTE  mutation '${MUTATION}' applied (test is expected to FAIL)`);

    runs.push(await runOnce(browser, base, fixturePng, 1));
    runs.push(await runOnce(browser, base, fixturePng, 2));
    const [a, b] = runs;

    // 1. Same DOM state in both fresh contexts.
    check("both fresh contexts produce the same DOM state (sha256)", a.hash, b.hash);
    check("both contexts went through the same number of styles", a.state.styles.length, b.state.styles.length);

    // 2. The state itself is the intended one (checked on run 1).
    const s = a.state;
    check("demo starts on cyclic", "cyclic", s.initial.picker);
    check("starting list class is demo-cyclic", "demo-cyclic", s.initial.listClass);
    check("starting code sample is the cyclic one", true, s.initial.code.includes("system: cyclic"));
    check("picker offers 61 different styles", 61, s.styles.length);
    const wrongClass = s.styles.filter((x) => x.listClass !== `demo-${x.value}`).map((x) => x.value);
    check("every style sets list class demo-<style>", "[]", JSON.stringify(wrongClass));
    const wrongType = s.styles
      .filter((x) => x.listStyleType !== (CUSTOM_STYLE_NAMES[x.value] || x.value))
      .map((x) => `${x.value}->${x.listStyleType}`);
    check("every style gives the expected computed list-style-type", "[]", JSON.stringify(wrongType));
    const emptyCode = s.styles.filter((x) => !x.code.includes("list-style:")).map((x) => x.value);
    check("every style shows a code sample with list-style", "[]", JSON.stringify(emptyCode));
    check("list keeps 30 items for every style", true, s.styles.every((x) => x.items === 30));
    check("after reload the demo is back on cyclic", "cyclic", s.afterReload.picker);
    check("after reload list and code match cyclic", true,
      s.afterReload.listClass === "demo-cyclic" && s.afterReload.code.includes("system: cyclic"));

    // 3. Nothing depends on public servers, the clock or randomness.
    for (const [i, r] of runs.entries()) {
      const tag = `[run ${i + 1}]`;
      check(`${tag} no request left the machine`, "[]", JSON.stringify(r.external));
      check(`${tag} background image came from the local fixture on both loads`, 2, r.imageServed.length);
      check(`${tag} page used no web fonts`, 0, r.env.webFonts);
      check(`${tag} page read the clock 0 times`, 0, r.env.dateCalls);
      check(`${tag} page used Math.random 0 times`, 0, r.env.randomCalls);
      check(`${tag} locked browser settings applied`, "1|en-US|UTC|1280",
        `${r.env.devicePixelRatio}|${r.env.language}|${r.env.timeZone}|${r.env.innerWidth}`);
      check(`${tag} no unexpected page errors`, "[]", JSON.stringify(r.errors));
    }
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
    task: "R56-T005",
    page: PAGE_PATH,
    mutation: MUTATION || null,
    startedAt,
    inputs: {
      contextOptions: CONTEXT_OPTIONS,
      frozenTime: new Date(FROZEN_TIME).toISOString(),
      randomSeed: RANDOM_SEED,
      imageUrl: IMAGE_URL,
      imageFixture: "tests/course/fixtures/r56-t005-blueprint.png",
    },
    tools: {
      node: process.version,
      playwright: require("playwright/package.json").version,
      chromium: browserVersion,
      platform: `${process.platform} ${process.arch}`,
    },
    runs: runs.map((r) => ({
      hash: r.hash,
      external: r.external,
      imageServedFromFixture: r.imageServed.length,
      env: r.env,
      errors: r.errors,
    })),
    stateOfRun1: runs[0]?.state,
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
