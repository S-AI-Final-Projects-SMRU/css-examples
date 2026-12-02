# R56-T002 evidence: layout of learn/layers/layer-order.html at two widths

## What the page is

`learn/layers/layer-order.html` teaches cascade layer order. Two layers style the
same `h1`: `page` (red, overline) and `site` (green, underline). Layers declared
later win, so `site` wins and the heading is **green and underlined**. The last line,
`@layer site, page;`, does nothing because both layers already exist.

The page has a preview box, an "Interactive editor" heading (added by
`learn/playable.js`), a CSS textarea, an HTML textarea and a Reset button.

## Baseline behaviour (before any change)

Measured with Chromium at 360×800 and 1280×800:

| | 360×800 | 1280×800 |
|---|---|---|
| Page scrollWidth vs viewport | 360 vs 360 (no horizontal scroll) | 1280 vs 1280 (no horizontal scroll) |
| Preview box | 0–350px | 0–726px (capped by `max-width: 700px`) |
| Heading | wraps to 2 lines inside the box | 1 line inside the box |
| Textareas | 0–350px, code wraps, nothing hidden | 0–726px, code wraps, nothing hidden |
| Reset button | 299–350px, clickable | 675–726px, clickable |
| Order top to bottom | preview → editor heading → CSS → HTML → Reset | same |
| Heading style | green, underlined | green, underlined |
| Page errors | none | none |

The textareas are the only scrollable regions. They are meant to scroll vertically
(`overflow: auto`) and wrap their code, so there is no horizontal scroll region to label.

## Result

At both required widths the page already meets the layout requirements, so **no page
source was changed**. As the issue instructs for already-correct behaviour, this task
adds a regression test and documentation instead of inventing a defect:

- `tests/course/r56-t002.mjs`: Playwright check, 35 assertions on layout, order, DOM text and computed style
- `learn/layers/README.md`: run and test instructions
- `package.json` / `package-lock.json`: Playwright `1.63.0` pinned as a dev dependency
  (byte-identical to the files in R56-T001, so the two PRs merge without conflict)

## Proof that the check can fail

Running with `R56_T002_MUTATION=nowrap-heading` injects `.preview h1 { white-space: nowrap; }`
inside the test only, a plausible regression. At 360px the heading then sticks out of its box
and the page gets a horizontal scroll (scrollWidth 517 vs 360). Two checks fail and the process
exits with **code 1**; 1280px still passes, which shows why the narrow width is tested.
The page source is never modified.

## Observation outside the task (not changed)

At 320px the page overflows by 4px (scrollWidth 324 vs 320). The cause is the shared
`learn/styles.css`: `.playable-buttons` is `width: 90%` plus 36px of horizontal padding.
It fits exactly at 360px and is fine at 1280px. Changing the shared stylesheet would affect
every `learn/` page, which is outside this task's scope, so it is only recorded here
(`observations` in `results.json`).

## Files

| File | Contents |
|---|---|
| `results.json` | Inputs, measurements, expected vs actual for every check, tool versions (normal run) |
| `run-output.txt` | Console output and exit code of the normal run |
| `layout-360.png`, `layout-1280.png` | Full-page screenshots at each width (same content) |
| `mutation-results.json` | Same for the deliberate nowrap-heading mutation |
| `mutation-run-output.txt` | Console output and exit code of the mutation run (exit 1) |
| `mutation-layout-360.png`, `mutation-layout-1280.png` | Screenshots with the mutation; the overflow is visible at 360px |

No hardware or permission-gated browser features are used by this page, so nothing needed stubbing.
