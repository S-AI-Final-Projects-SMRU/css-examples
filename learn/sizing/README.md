# learn/sizing

Examples for the MDN "Sizing items in CSS" learning page. Each HTML file is a
small live demo: the preview at the top uses the CSS in the first textarea and
the HTML in the second textarea, and **Reset** puts both back.

## Run

The pages are static. Serve the repository root with any local HTTP server, for example:

```sh
python3 -m http.server 8080
# then open http://localhost:8080/learn/sizing/vw-vh.html
```

## Test

`vw-vh.html` has a keyboard regression check (task R56-T001). From the repository root:

```sh
npm ci
npx playwright install chromium
node tests/course/r56-t001.mjs
```

The check starts its own local server, opens the page in a fresh Chromium context
at 1280×800 and verifies that:

- Tab reaches the CSS textarea, the HTML textarea and the Reset button, in that order;
- each of them shows a visible focus indicator;
- editing either textarea with the keyboard updates the preview;
- Enter and Space on Reset restore the original code and layout;
- no element uses a positive `tabindex` and the page logs no errors.

It exits with code `0` when everything passes and `1` when any check fails.
Run it with `R56_T001_MUTATION=hide-focus` to confirm that it fails when the focus
indicator is removed.
