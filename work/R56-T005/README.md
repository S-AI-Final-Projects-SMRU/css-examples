# R56-T005 evidence: deterministic browser check for counter-style-demo

## What the page is

`counter-style-demo/index.html` shows a 30-item list (`#demo-list`), a picker
(`#style-select`) with 61 counter styles (plus 4 disabled group headings such as
"Numeric ▼"), and a code sample (`#code`). `js/script.js` sets the picker to `cyclic` on load,
and on every `change` it sets the list class to `demo-<style>` and swaps the code sample.

## Baseline (before this task)

- `js/script.js` has **no clock, no randomness and no network calls**. Its state depends only on
  the picker value, and a reload always starts from `cyclic` (the script resets the picker, so a
  browser that restores form values cannot leave the list and the picker out of step).
- The page itself makes **one external request on every load**: the `.code` background image at
  `https://developer.cdn.mozilla.net/media/redesign/img/blueprint-dark.png`. Its result depends on
  the environment, not on the page: in this cloud workspace the request was refused by the network
  proxy (HTTP 403); in a normal browser on 4 Dec 2026 the URL redirected to MDN's "Page not found".
  A test that let this request through would depend on a public server being up and reachable.
- The heading font list (`Ubuntu, Arial, Tahoma, sans-serif`) uses system fonts; there are no web
  fonts to download. Pixel output can therefore differ between machines, so the check compares DOM
  state and computed styles, not screenshots.

No test existed for this example's script before this task.

## What the check locks

| Source of variation | How it is locked |
|---|---|
| External image request | Answered with the local fixture `tests/course/fixtures/r56-t005-blueprint.png`; any other external request is aborted and recorded |
| Clock | `Date` frozen at 2026-01-01T00:00:00Z (init script runs before the page's scripts) |
| Randomness | `Math.random` replaced by a seeded generator (seed 56005) |
| Browser | viewport 1280×800, deviceScaleFactor 1, locale `en-US`, timezone `UTC`, light colour scheme, reduced motion, service workers blocked |
| Earlier runs | each run uses a fresh browser context (no cache, storage or form state carried over) |

## Result

The page's script was already deterministic, so **no page source was changed**. This task adds the
deterministic check and documentation:

- `tests/course/r56-t005.mjs`: 26 checks
- `tests/course/fixtures/r56-t005-blueprint.png`: local image fixture (40×40 light grid)
- `counter-style-demo/README.md`: a section on running this check

Normal run: **26/26 checks pass, exit code 0** (`results.json`, `run-output.txt`).

- Both fresh contexts produced the same state hash,
  `4b392150e36f91884dc76eae5fed6292cf570e607de144cd4bcfe74c25b18b5f`, and a separate second run of
  the whole check produced the same hash again.
- All 61 styles set `demo-<style>` and the expected computed `list-style-type` (the 7 custom styles
  map to the demo's own `@counter-style` names, e.g. `cyclic` → `demo-cyclic`, `additive` →
  `cs-additive-roman`), show a `list-style` code sample, and keep 30 items.
- In each run: 0 requests left the machine, the image fixture was served twice (first load and
  reload), 0 web fonts, 0 clock reads, 0 `Math.random` calls, no page errors.

## Proof that the check can fail

`R56_T005_MUTATION=live-network` lets the image request go to the real internet instead of the
fixture. The "no request left the machine" and "image came from the local fixture" checks fail in
both runs: **22/26, exit code 1** (`mutation-results.json`, `mutation-run-output.txt`).

## Observation (not changed)

`lower-alpha` and `upper-alpha` each appear twice in the picker (63 enabled options, 61 unique
values). Selecting either copy gives the same result, so the check uses each value once.

## Files

| File | Contents |
|---|---|
| `results.json` | Locked settings, both runs' hashes and environment readings, the full state of run 1, every check |
| `run-output.txt` | Console output and exit code of the normal run |
| `run-1.png`, `run-2.png` | Page at the end of each run (after the reload) |
| `mutation-results.json`, `mutation-run-output.txt` | The live-network mutation run (exit 1) |
| `mutation-run-1.png`, `mutation-run-2.png` | Page at the end of each mutation run |

No hardware or permission-gated browser features are used by this page, so nothing needed stubbing.
