# R56-T001 evidence: keyboard use on learn/sizing/vw-vh.html

## What the page is

`learn/sizing/vw-vh.html` teaches the `vw` and `vh` units. A `.box` in the preview
is `20vw` wide and `20vh` tall. `learn/playable.js` connects three real controls:

| Control | Purpose |
|---|---|
| CSS textarea (`.playable-css`) | Edits the CSS applied to the preview on every `input` event |
| HTML textarea (`.playable-html`) | Edits the preview markup on every `input` event |
| Reset button (`#reset`) | Restores both textareas and re-renders the preview |

The page has interactive controls, so it is not a static demo and no skip link was added.

## Baseline behaviour (before any change)

Recorded with Chromium at 1280×800:

- Tab order: CSS textarea → HTML textarea → Reset. This matches the visual order.
- No element has a positive `tabindex`.
- Each control shows the browser's default focus ring (`outline-style: auto`, `1px`).
  The stylesheet never removes it (`learn/styles.css` sets `border: none` on
  textareas but does not touch `outline`).
- Typing in either textarea updates the preview immediately (`.box` goes from
  256px to 640px wide after changing `20vw` to `50vw`).
- Enter and Space on the Reset button both restore the original code, and focus
  stays on the button.
- No console errors, page errors or failed requests.

## Result

The page already meets the keyboard requirements, so **no page source was changed**.
As the issue instructs for already-correct behaviour, this task adds a regression
test and documentation instead of inventing a defect:

- `tests/course/r56-t001.mjs`: Playwright check (25 assertions on focus, DOM text and computed layout)
- `learn/sizing/README.md`: run and test instructions
- `package.json` / `package-lock.json`: Playwright `1.63.0` pinned as a dev dependency

## Proof that the check can fail

Running with `R56_T001_MUTATION=hide-focus` injects
`*:focus, *:focus-visible { outline: none !important; box-shadow: none !important; }`
inside the test only. The 6 focus-indicator assertions fail and the process exits with **code 1**.
The page source is never modified.

## Files

| File | Contents |
|---|---|
| `results.json` | Inputs, expected vs actual for every check, tool versions (normal run) |
| `run-output.txt` | Console output and exit code of the normal run |
| `mutation-results.json` | Same for the deliberate hide-focus mutation |
| `mutation-run-output.txt` | Console output and exit code of the mutation run (exit 1) |
| `focus-*.png` | Each control while focused by Tab (normal run) |
| `mutation-focus-*.png` | Same controls with the focus ring removed by the mutation |

No hardware or permission-gated browser features are used by this page, so nothing needed stubbing.
