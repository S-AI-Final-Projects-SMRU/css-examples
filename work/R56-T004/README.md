# R56-T004 evidence: repeated initialization of editable-samples/pages/font

## What the page is

`editable-samples/pages/font/index.html` is a live editor for the CSS `font` shorthand.
`js/font.js` sets the starting CSS (`font: italic 1.5em cursive;`). The shared script
`editable-samples/js/editable.js` then:

- turns `#editor-content` into a CodeMirror editor inside `#editor`;
- on every CodeMirror `change` event, calls `applyCode()` (copies the editor text into
  the `style` of `#example-element` in `#output`) and shows `#reset`;
- on a `#reset` click, puts the starting CSS back, calls `applyCode()` and hides `#reset`;
- on window `load`, calls `applyCode()` once.

## Baseline behaviour (before any change)

Recorded with Chromium at 1280×800. Page intervals were tracked from before the page's own
scripts ran; updates were counted by wrapping the global `applyCode()`, which every handler
calls by name.

| Step | Editors | DOM nodes | Updates | Example CSS | Reset button | Live intervals (max) |
|---|---|---|---|---|---|---|
| First load | 1 | 67 | applied on load | `font: italic 1.5em cursive;` | hidden | 1 |
| Round 1: type `color: blue;` | 1 | 68 | 12 (one per character) | `font: italic 1.5em cursive; color: blue;` | shown | 1 |
| Round 1: click Reset | 1 | 67 | 2 | `font: italic 1.5em cursive;` | hidden | 1 |
| Round 2: type `color: blue;` | 1 | 68 | 12 | same as round 1 | shown | 1 |
| Round 2: click Reset | 1 | 67 | 2 | `font: italic 1.5em cursive;` | hidden | 1 |
| Second load (reload) | 1 | 67 | applied on load | `font: italic 1.5em cursive;` | hidden | 1 |

Why 2 updates per Reset: `setValue()` fires CodeMirror's `change` event, which calls
`applyCode()`, and then the Reset handler calls `applyCode()` again. Both apply the same CSS,
so the visible result is one update. The important part is that the number stays 2 every time.

The only interval timer is CodeMirror's cursor blink; it is restarted, never stacked.
No page errors, console errors or failed requests.

## Result

Repeated initialization and repeated interaction already produce exactly one editor, one
intended update per action and no leftover nodes or timers, so **no page source was changed**.
As the issue instructs for already-correct behaviour, this task adds a regression test and
documentation instead of inventing a defect:

- `tests/course/r56-t004.mjs`: Playwright check, 38 assertions on DOM nodes, handler update
  counts, timers and computed `style`
- `editable-samples/pages/font/README.md`: run and test instructions

The test wraps `applyCode()` only while it interacts, then puts the page's own function back
and checks that it did (`[cleanup]` check). It creates no timers or listeners on the page.

## Proof that the check can fail

`R56_T004_MUTATION=double-init` runs `editable.js` a second time after each load, as if the
page included the script twice. The page then has **2 editors** (114 DOM nodes instead of 67)
and each Reset gives **4 updates** instead of 2. Eight checks fail and the process exits with
**code 1** (`mutation-results.json`, `mutation-run-output.txt`,
`mutation-after-reset-round-1.png` shows the two editors). The page source is never modified.

## Observation outside the task (not changed)

`editable.js` has no guard against running twice, which is what the mutation shows. It is the
shared script for every page in `editable-samples/`, and this page includes it only once, so
changing it is outside this task's scope. A possible guard for maintainers: return early when
`#editor` already contains a `.CodeMirror` element.

## Files

| File | Contents |
|---|---|
| `results.json` | Inputs, recorded states, expected vs actual for every check, tool versions |
| `run-output.txt` | Console output and exit code of the normal run (exit 0) |
| `after-reset-round-1.png`, `after-reset-round-2.png` | Page after each Reset: one editor |
| `mutation-results.json`, `mutation-run-output.txt` | The double-init mutation run (exit 1) |
| `mutation-after-reset-round-*.png` | Page with the mutation: two editors |

No hardware or permission-gated browser features are used by this page, so nothing needed stubbing.
