// R56-T006: feature-support fallback for flexbox/alignment/intro.html
//
// The page teaches centering a box with flexbox:
//   .box { display: flex; align-items: center; justify-content: center; }
//
// The check runs two paths, each in a fresh browser context:
//
//   supported   - the normal page. Flexbox works, the child box is centred,
//                 editing the CSS moves it, Reset centres it again, and no
//                 fallback text is shown.
//   unsupported - a stub of a browser without flexbox. The page HTML is served
//                 with every `display: flex` turned into an unknown display
//                 value, which is exactly how an engine that does not know
//                 `flex` parses it: the declaration is dropped and
//                 `@supports (display: flex)` is false. The page must then
//                 say clearly that flexbox is unavailable, while Reset still
//                 works and nothing throws.
//
// Run from the repository root:
//   npm ci
//   npx playwright install chromium
//   node tests/course/r56-t006.mjs
//
// Exit code is 0 when every check passes and 1 when any check fails or the
// page throws an unexpected error. Results go to work/R56-T006/
// (set R56_T006_LABEL=baseline to save a run under baseline-* names).
//
// Self-check: R56_T006_MUTATION=no-center injects
// `.box { align-items: flex-start !important }` in the supported path, so the
// centring assertions must fail (exit 1). Applied inside the test only.

import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PAGE_PATH = "/flexbox/alignment/intro.html";
const VIEWPORT = { width: 1280, height: 800 };
const EVIDENCE_DIR = path.join(ROOT, "work", "R56-T006");
const LABEL = process.env.R56_T006_LABEL || "";
const MUTATION = process.env.R56_T006_MUTATION || "";
const PREFIX = LABEL ? `${LABEL}-` : MUTATION ? "mutation-" : "";
const UNKNOWN_DISPLAY = "-r56-unsupported-flex";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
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

async function openPage(browser, url, mode) {
  const context = await browser.newContext({ viewport: VIEWPORT }); // fresh context
  let stubbedHtml = null;
  if (mode === "unsupported") {
    // Stub: serve the page as an engine without flexbox would parse it.
    await context.route(url, async (route) => {
      const original = await readFile(path.join(ROOT, PAGE_PATH), "utf8");
      stubbedHtml = original.replace(/display:\s*flex\b/g, `display: ${UNKNOWN_DISPLAY}`);
      await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: stubbedHtml });
    });
  }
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
  if (mode === "supported" && MUTATION === "no-center") {
    await page.addStyleTag({ content: ".box { align-items: flex-start !important; }" });
    console.log("NOTE  mutation 'no-center' applied (test is expected to FAIL)");
  }
  return { context, page, errors, getStubbedHtml: () => stubbedHtml };
}

const measure = (page) =>
  page.evaluate(() => {
    const box = document.querySelector("section .box");
    const child = box && box.firstElementChild;
    const note = document.querySelector(".flex-fallback");
    const cs = box ? getComputedStyle(box) : null;
    const b = box?.getBoundingClientRect();
    const c = child?.getBoundingClientRect();
    const bl = cs ? parseFloat(cs.borderLeftWidth) : 0;
    const bt = cs ? parseFloat(cs.borderTopWidth) : 0;
    // The box's content area (inside its 2px border).
    const content = b && { left: b.left + bl, top: b.top + bt, right: b.right - bl, bottom: b.bottom - bt };
    const noteRect = note?.getBoundingClientRect();
    return {
      display: cs?.display,
      alignItems: cs?.alignItems,
      justifyContent: cs?.justifyContent,
      dx: c && content ? Math.round((c.left + c.width / 2) - (content.left + content.right) / 2) : null,
      dy: c && content ? Math.round((c.top + c.height / 2) - (content.top + content.bottom) / 2) : null,
      childLeftGap: c && content ? Math.round(c.left - content.left) : null,
      childTopGap: c && content ? Math.round(c.top - content.top) : null,
      childRightGap: c && content ? Math.round(content.right - c.right) : null,
      childSize: c ? [Math.round(c.width), Math.round(c.height)] : null,
      noteExists: !!note,
      noteVisible: !!note && getComputedStyle(note).display !== "none" && noteRect.height > 0,
      noteText: note ? note.textContent.trim().replace(/\s+/g, " ") : "",
      noteRole: note?.getAttribute("role") || null,
      noteAboveBox: !!note && !!b && noteRect.bottom <= b.top,
      flexSupportedInJs: CSS.supports("display", "flex"),
    };
  });

async function editCss(page, from, to) {
  const css = page.locator("textarea.playable-css");
  const value = await css.inputValue();
  await css.fill(value.replace(from, to)); // fill() fires the input event
}

// ---------- the two paths ----------

async function supportedPath(browser, url) {
  const tag = "[supported]";
  const { context, page, errors } = await openPage(browser, url, "supported");
  const m = await measure(page);
  check(`${tag} browser supports display: flex`, true, m.flexSupportedInJs);
  check(`${tag} .box uses flexbox`, "flex", m.display);
  check(`${tag} align-items and justify-content are center`, "center|center", `${m.alignItems}|${m.justifyContent}`);
  check(`${tag} child box is 104x104 (100px + 2px border)`, "104x104", m.childSize && m.childSize.join("x"));
  check(`${tag} child box is centred horizontally (|dx| <= 1px)`, true, Math.abs(m.dx) <= 1);
  check(`${tag} child box is centred vertically (|dy| <= 1px)`, true, Math.abs(m.dy) <= 1);
  check(`${tag} no fallback text is shown`, false, m.noteVisible);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, `${PREFIX}supported.png`) });

  await editCss(page, "justify-content: center", "justify-content: flex-end");
  const moved = await measure(page);
  check(`${tag} editing to justify-content: flex-end moves the child to the right edge`, 0, moved.childRightGap);

  await page.click("#reset");
  const reset = await measure(page);
  check(`${tag} Reset centres the child again`, true, Math.abs(reset.dx) <= 1 && Math.abs(reset.dy) <= 1);
  check(`${tag} no unexpected page errors`, "[]", JSON.stringify(errors));
  await context.close();
  return { initial: m, afterEdit: moved, afterReset: reset };
}

async function unsupportedPath(browser, url) {
  const tag = "[unsupported]";
  const { context, page, errors, getStubbedHtml } = await openPage(browser, url, "unsupported");
  const html = getStubbedHtml() || "";
  check(`${tag} stub removed every display: flex from the page`, false, /display:\s*flex\b/.test(html));
  const m = await measure(page);
  check(`${tag} .box falls back to normal block layout`, "block", m.display);
  check(`${tag} child box sits at the top-left instead of the centre`, "0|0", `${m.childLeftGap}|${m.childTopGap}`);
  check(`${tag} fallback text exists in the page`, true, m.noteExists);
  check(`${tag} fallback text is visible`, true, m.noteVisible);
  check(`${tag} fallback text names flexbox`, true, /flexbox/i.test(m.noteText));
  check(`${tag} fallback text says the box cannot be centred`, true, /cent(er|re)/i.test(m.noteText));
  check(`${tag} fallback text is marked role="note"`, "note", m.noteRole);
  check(`${tag} fallback text sits above the example box`, true, m.noteAboveBox);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, `${PREFIX}unsupported.png`) });

  await page.click("#reset");
  const reset = await measure(page);
  check(`${tag} Reset still works and the fallback text stays`, true, reset.noteVisible && reset.display === "block");
  check(`${tag} no unexpected page errors`, "[]", JSON.stringify(errors));
  await context.close();
  return { initial: m, afterReset: reset };
}

// ---------- main test ----------

async function run() {
  let server;
  let browser;
  const startedAt = new Date().toISOString();
  let browserVersion = "unknown";
  const paths = {};

  try {
    server = await startServer();
    const url = `http://127.0.0.1:${server.address().port}${PAGE_PATH}`;
    await waitForServer(url);

    browser = await chromium.launch();
    browserVersion = browser.version();
    paths.supported = await supportedPath(browser, url);
    paths.unsupported = await unsupportedPath(browser, url);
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
    task: "R56-T006",
    page: PAGE_PATH,
    label: LABEL || null,
    mutation: MUTATION || null,
    startedAt,
    inputs: {
      viewport: VIEWPORT,
      featureUnderTest: "display: flex (align-items / justify-content centring)",
      unsupportedStub: `every 'display: flex' in the served HTML replaced with 'display: ${UNKNOWN_DISPLAY}'`,
      edit: "justify-content: center -> justify-content: flex-end",
    },
    tools: {
      node: process.version,
      playwright: require("playwright/package.json").version,
      chromium: browserVersion,
      platform: `${process.platform} ${process.arch}`,
    },
    paths,
    summary: { total: checks.length, passed: checks.length - failed, failed },
    checks,
  };
  await writeFile(path.join(EVIDENCE_DIR, `${PREFIX}results.json`), JSON.stringify(results, null, 2) + "\n");

  console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
  return failed === 0;
}

await mkdir(EVIDENCE_DIR, { recursive: true });
const ok = await run().catch((err) => {
  console.error(err);
  return false;
});
process.exitCode = ok ? 0 : 1;
