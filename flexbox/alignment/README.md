# flexbox/alignment

Examples for the MDN guide "Aligning items in a flex container". Each HTML file is a
small live demo: the box at the top uses the CSS in the first textarea and the HTML in
the second textarea, and **Reset** puts both back.

## Run

The pages are static. Serve the repository root with any local HTTP server, for example:

```sh
python3 -m http.server 8080
# then open http://localhost:8080/flexbox/alignment/intro.html
```

## Browsers without flexbox

`intro.html` centres a box with `display: flex`, `align-items: center` and
`justify-content: center`. A browser that does not support flexbox drops
`display: flex`, so the box would sit in its normal top-left position with no
explanation. The page therefore has a note (`.flex-fallback`, `role="note"`) that is
hidden by default and shown only inside `@supports not (display: flex)`. In browsers
with flexbox the page looks exactly as before.

## Test

A feature-support check (task R56-T006). From the repository root:

```sh
npm ci
npx playwright install chromium
node tests/course/r56-t006.mjs
```

It runs two paths, each in a fresh Chromium context at 1280×800:

- **supported:** `.box` is a flex container, the 104×104 child is centred (within 1px),
  changing `justify-content` to `flex-end` in the CSS textarea moves it to the right edge,
  Reset centres it again, and no fallback note is shown;
- **unsupported:** a stub serves the page with every `display: flex` replaced by an unknown
  display value, which is how a browser without flexbox parses it. `.box` falls back to block
  layout, the child sits at the top-left, and the note is visible above the box, names
  flexbox and says the box cannot be centred. Reset still works.

Both paths also fail on any page error. The check exits with code `0` when everything
passes and `1` when any check fails. Run it with `R56_T006_MUTATION=no-center` to confirm
that the centring assertions fail when `align-items` is overridden.
