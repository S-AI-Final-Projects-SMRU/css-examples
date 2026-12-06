# R56-T006 evidence: unsupported-feature fallback for flexbox/alignment/intro.html

## The feature

`flexbox/alignment/intro.html` teaches centring with flexbox. Its editable CSS is:

```css
.box { display: flex; align-items: center; justify-content: center; }
.box div { width: 100px; height: 100px; }
```

The 500×300 dotted `.box` holds one 104×104 child (100px plus a 2px border). The page's
script copies the two textareas into the page on `load` and on every `input` event, and
Reset restores them.

## How the unsupported path is stubbed

Chromium always supports flexbox, so the test cannot switch it off. It stubs a browser
without flexbox instead: the page HTML is served (through `context.route`) with every
`display: flex` replaced by `display: -r56-unsupported-flex`. An engine that does not
know `flex` treats it the same way: the declaration is invalid and dropped, and
`@supports (display: flex)` is false. The stub does not pretend a JavaScript API is
missing; it only changes what the CSS parser sees.

## Baseline (before the change)

Recorded with `R56_T006_LABEL=baseline` on the unchanged page:

- Supported path: all 10 checks pass. `.box` is `display: flex`, the child is centred
  (dx 0, dy 0), `justify-content: flex-end` moves it to the right edge, Reset centres it.
- Unsupported path: `.box` falls back to `display: block` and the child sits at the
  top-left (0px from the left and top of the box) **with no explanation at all**. Nothing
  tells the reader that the demo cannot work in this browser (`baseline-unsupported.png`).
- Result: **14/21 checks pass, exit code 1**; the 7 failures are all the fallback-text
  checks (`baseline-results.json`, `baseline-run-output.txt`).

## Change

In `flexbox/alignment/intro.html` only:

- a note above the example, `<p class="flex-fallback" role="note">`: "Your browser does not
  support flexbox, so the box below cannot be centred with `align-items` and
  `justify-content`. It is shown in its normal position instead.";
- CSS in the page's fixed (non-editable) style block: `.flex-fallback` is `display: none`,
  and `@supports not (display: flex) { .flex-fallback { display: block; } }` shows it.

The note sits outside the `<section>` that the script rewrites, so editing or Reset cannot
remove it. With flexbox (every current browser) the page renders exactly as before.

## Changed behaviour (after the change)

- Supported path: unchanged, 10/10; the note stays hidden (`supported.png`).
- Unsupported path: the note is visible above the box, names flexbox, says the box cannot be
  centred and has `role="note"`; the child is still at the top-left; Reset works and the note
  stays (`unsupported.png`).
- Result: **21/21 checks pass, exit code 0** (`results.json`, `run-output.txt`).

## Proof that the DOM assertions can fail

`R56_T006_MUTATION=no-center` injects `.box { align-items: flex-start !important; }` in the
supported path (inside the test only). The computed `align-items` check, the vertical
centring check and the "Reset centres again" check fail: **18/21, exit code 1**
(`mutation-results.json`, `mutation-run-output.txt`, `mutation-supported.png`).

## Files

| File | Contents |
|---|---|
| `baseline-results.json`, `baseline-run-output.txt`, `baseline-*.png` | The check on the unchanged page (exit 1) |
| `results.json`, `run-output.txt`, `supported.png`, `unsupported.png` | The check after the change (exit 0) |
| `mutation-results.json`, `mutation-run-output.txt`, `mutation-*.png` | The no-center mutation run (exit 1) |

No hardware or permission-gated browser features are used by this page, so nothing needed stubbing
beyond the CSS feature itself.
