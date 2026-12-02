// R56-T002: responsive-layout regression for learn/layers/layer-order.html
//
// Opens the page at 360x800 and 1280x800 (a fresh browser context for each)
// and checks that there is no unintended horizontal overflow, that no control
// is clipped or pushed off screen, that content keeps the same order, and that
// the demo still teaches the same thing (the heading stays green and
// underlined because the `site` layer is declared last).
//
// Run from the repository root:
//   npm ci
//   npx playwright install chromium
//   node tests/course/r56-t002.mjs
//
// Exit code is 0 when every check passes and 1 when any check fails or the
// page throws an unexpected error.
//
// Self-check: R56_T002_MUTATION=nowrap-heading injects
// `.preview h1 { white-space: nowrap }`, a plausible regression that makes the
// heading overflow narrow screens. The same test must then fail (exit 1) at
// 360px while still passing at 1280px. The mutation is applied inside the test
// only, never to the page source.

import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PAGE_PATH = "/learn/layers/layer-order.html";
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 1280, height: 800 },
];
const INFO_WIDTH = 320; // recorded for information only, not asserted
const EVIDENCE_DIR = path.join(ROOT, "work", "R56-T002");
const MUTATION = process.env.R56_T002_MUTATION || "";

// Elements in the order a reader should meet them.
const ORDER = [
  "section.preview",
  "h4",
  "textarea.playable-css",
  "textarea.playable-html",
  "#reset",
];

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

async function openPage(browser, url, viewport) {
  const context = await browser.newContext({ viewport }); // fresh context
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
  await page.goto(url, { waitUntil: "load" });
  if (MUTATION === "nowrap-heading") {
    await page.addStyleTag({ content: ".preview h1 { white-space: nowrap; }" });
  }
  return { context, page, errors };
}

const measure = (page, selectors) =>
  page.evaluate((sels) => {
    const de = document.documentElement;
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: Math.round(r.left),
        right: Math.round(r.right),
        top: Math.round(r.top + window.scrollY),
        width: Math.round(r.width),
        height: Math.round(r.height),
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        overflowX: getComputedStyle(el).overflowX,
        overflowY: getComputedStyle(el).overflowY,
      };
    };
    const h1 = document.querySelector(".preview h1");
    const h1Style = getComputedStyle(h1);
    return {
      docScrollWidth: de.scrollWidth,
      docClientWidth: de.clientWidth,
      boxes: Object.fromEntries(sels.map((s) => [s, box(s)])),
      h1InPreview: box(".preview h1"),
      h1Decoration: h1Style.textDecorationLine,
      h1Color: h1Style.color,
      visibleText: [
        document.querySelector(".preview").innerText.trim(),
        document.querySelector("h4")?.innerText.trim(),
        ...[...document.querySelectorAll("textarea")].map((t) => t.value),
        document.querySelector("#reset").value,
      ],
    };
  }, selectors);

async function resetIsHittable(page) {
  const el = page.locator("#reset");
  await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox();
  return page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.id === "reset",
    [b.x + b.width / 2, b.y + b.height / 2],
  );
}

// ---------- main test ----------

async function run() {
  let server;
  let browser;
  const startedAt = new Date().toISOString();
  let browserVersion = "unknown";
  const perWidth = {};
  const observations = {};

  try {
    server = await startServer();
    const url = `http://127.0.0.1:${server.address().port}${PAGE_PATH}`;
    await waitForServer(url);

    browser = await chromium.launch();
    browserVersion = browser.version();

    for (const vp of VIEWPORTS) {
      const w = vp.width;
      const { context, page, errors } = await openPage(browser, url, vp);
      const m = await measure(page, ORDER);
      perWidth[w] = m;

      // 1. No unintended horizontal overflow of the whole page.
      check(
        `${w}px: page has no horizontal scroll (scrollWidth <= ${m.docClientWidth})`,
        true,
        m.docScrollWidth <= m.docClientWidth,
      );

      // 2. Every main block is fully on screen horizontally.
      for (const sel of ORDER) {
        const b = m.boxes[sel];
        check(
          `${w}px: ${sel} is fully inside the viewport (left >= 0, right <= ${w})`,
          true,
          !!b && b.left >= 0 && b.right <= w,
        );
      }

      // 3. The heading is not clipped out of its preview box.
      const p = m.boxes["section.preview"];
      const h = m.h1InPreview;
      check(
        `${w}px: preview heading stays inside the preview box`,
        true,
        h.left >= p.left && h.right <= p.right,
      );
      check(
        `${w}px: heading text wraps inside its box (no text sticking out)`,
        true,
        h.scrollWidth <= h.clientWidth,
      );

      // 4. Textareas wrap their code (no hidden horizontal content) and stay
      //    scrollable vertically, which is their intended behaviour.
      for (const sel of ["textarea.playable-css", "textarea.playable-html"]) {
        const b = m.boxes[sel];
        check(`${w}px: ${sel} has no hidden horizontal content`, true, b.scrollWidth <= b.clientWidth);
        check(`${w}px: ${sel} stays scrollable (overflow-y auto)`, "auto", b.overflowY);
      }

      // 5. Reset is not covered by anything and can be clicked.
      check(`${w}px: Reset button is visible and clickable`, true, await resetIsHittable(page));

      // 6. Content order: each block starts below the previous one.
      const tops = ORDER.map((s) => m.boxes[s].top);
      check(
        `${w}px: content order is preview, heading, CSS, HTML, Reset`,
        true,
        tops.every((t, i) => i === 0 || t > tops[i - 1]),
      );

      // 7. The demo still teaches the same result.
      check(`${w}px: heading is underlined (site layer wins)`, "underline", m.h1Decoration);
      check(`${w}px: heading is green (site layer wins)`, "rgb(0, 128, 0)", m.h1Color);

      // 8. No unexpected page errors.
      check(`${w}px: no unexpected page errors`, "[]", JSON.stringify(errors));

      await page.screenshot({
        path: path.join(EVIDENCE_DIR, `${MUTATION ? "mutation-" : ""}layout-${w}.png`),
        fullPage: true,
      });
      await context.close();
    }

    // 9. Both widths show the same content.
    check(
      "360px and 1280px show the same text content",
      JSON.stringify(perWidth[360].visibleText),
      JSON.stringify(perWidth[1280].visibleText),
    );

    // Information only (outside the task's two widths): 320px.
    {
      const { context, page } = await openPage(browser, url, { width: INFO_WIDTH, height: 800 });
      const m = await measure(page, [".playable-buttons"]);
      observations[`${INFO_WIDTH}px`] = {
        docScrollWidth: m.docScrollWidth,
        docClientWidth: m.docClientWidth,
        playableButtonsRight: m.boxes[".playable-buttons"].right,
        note:
          "Not asserted. Shared learn/styles.css gives .playable-buttons width 90% plus 36px padding, so below about 360px it overflows by a few pixels.",
      };
      console.log(
        `INFO  ${INFO_WIDTH}px (not asserted): page scrollWidth ${m.docScrollWidth} vs ${m.docClientWidth}`,
      );
      await context.close();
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
    task: "R56-T002",
    page: PAGE_PATH,
    mutation: MUTATION || null,
    startedAt,
    inputs: { viewports: VIEWPORTS, orderChecked: ORDER },
    tools: {
      node: process.version,
      playwright: require("playwright/package.json").version,
      chromium: browserVersion,
      platform: `${process.platform} ${process.arch}`,
    },
    measurements: Object.fromEntries(
      Object.entries(perWidth).map(([w, m]) => [
        `${w}px`,
        { docScrollWidth: m.docScrollWidth, docClientWidth: m.docClientWidth, boxes: m.boxes },
      ]),
    ),
    observations,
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
