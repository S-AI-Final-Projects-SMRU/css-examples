# R56-T003 evidence: failed background image on counter-style-demo

## What the page is

`counter-style-demo/index.html` shows a 30-item list (`#demo-list`) styled with CSS
`@counter-style` rules. A picker (`#style-select`) switches between 61 counter styles, and
the code box (`#code`) shows the CSS for the chosen style. `js/script.js` updates the list
class and the code text on every `change` event.

In `css/style.css`, the code box's only background is an image:

```css
background: url("https://developer.cdn.mozilla.net/media/redesign/img/blueprint-dark.png");
```

That URL no longer serves an image: opened in a browser on 4 Dec 2026, it redirects to
MDN's "Page not found" page. So on the live demo this image always fails.

## How the check fakes the network

The test never contacts the real site. Playwright answers the image request itself:

| Fixture | Image request answered with |
|---|---|
| failed | HTTP 404, like the real URL today |
| restored | `tests/course/fixtures/r56-t003-blueprint.png`, a 40×40 light blueprint grid made for this test |

Any other external request would be aborted and fail the check; the page makes none.

## Baseline behaviour (before the change)

Recorded with `R56_T003_LABEL=baseline` on the unchanged page (Chromium, 1280×800):

- The list, picker and code text all work, and no JavaScript error is thrown.
- With the image failed, the code box's background colour is `rgba(0, 0, 0, 0)`
  (transparent). The box has no panel of its own, only the blue left border; the text
  is readable only because the parent box happens to be white.
- Result: **23/27 checks pass, exit code 1.** The 4 failures are the fallback-colour and
  contrast checks, in both fixtures (`baseline-results.json`, `baseline-run-output.txt`,
  `baseline-failed-code-box.png`).

## Change

One rule in `counter-style-demo/css/style.css`: the `background` shorthand now starts with a
colour before the image.

```css
background: #f4f7f8
  url("https://developer.cdn.mozilla.net/media/redesign/img/blueprint-dark.png");
```

The image is still used when it loads, so the demo's look and teaching purpose are unchanged.
When it does not load, the box shows a light grey-blue code panel (`#f4f7f8`, the same colour
the `learn/` examples use for code).

## Changed behaviour (after the change)

- Failed fixture: background `rgb(244, 247, 248)`, text `rgb(0, 0, 0)`, contrast **19.51:1**.
- Restored fixture: the grid image paints over the colour (the code box screenshot differs
  from the failed one), with no console errors at all.
- In both fixtures, choosing `fixed` and then `cyclic` updates the list and the code.
- Result: **27/27 checks pass, exit code 0** (`results.json`, `run-output.txt`).

## Files

| File | Contents |
|---|---|
| `baseline-results.json`, `baseline-run-output.txt` | The check on the unchanged page (exit 1) |
| `baseline-*-code-box.png`, `baseline-*-page.png` | Screenshots of the unchanged page |
| `results.json`, `run-output.txt` | The check after the change (exit 0): inputs, expected vs actual, tool versions |
| `failed-code-box.png`, `restored-code-box.png` | The code box with the image failed and restored |
| `failed-page.png`, `restored-page.png` | Whole page in each fixture |

No hardware or permission-gated browser features are used by this page, so nothing needed stubbing.
