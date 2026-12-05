# learn/layers

Examples for the MDN "Cascade layers" learning page. Each HTML file is a small
live demo: the preview at the top uses the CSS in the first textarea and the
HTML in the second textarea, and **Reset** puts both back.

## Run

The pages are static. Serve the repository root with any local HTTP server, for example:

```sh
python3 -m http.server 8080
# then open http://localhost:8080/learn/layers/layer-order.html
```

## Test

`layer-order.html` has a responsive-layout check (task R56-T002). From the repository root:

```sh
npm ci
npx playwright install chromium
node tests/course/r56-t002.mjs
```

The check starts its own local server and opens the page in a fresh Chromium
context at 360×800 and at 1280×800. At both widths it verifies that:

- the page has no horizontal scroll and every block (preview, heading,
  both textareas, Reset) is fully on screen;
- the preview heading wraps inside its box instead of sticking out;
- the textareas wrap their code and stay vertically scrollable, as intended;
- the Reset button is not covered and can be clicked;
- the content order is preview → "Interactive editor" → CSS → HTML → Reset;
- the demo still shows its lesson: the heading is green and underlined,
  because the `site` layer is declared after `page`;
- both widths show the same text and the page logs no errors.

It exits with code `0` when everything passes and `1` when any check fails.
Run it with `R56_T002_MUTATION=nowrap-heading` to confirm that it fails when the
heading is stopped from wrapping on narrow screens.
