# CSS @counter-style Demo

Demo for the [@counter-style documentation](https://developer.mozilla.org/en-US/docs/Web/CSS/@counter-style) on Mozilla Developer Network.

See the live demo [here](https://mdn.github.io/css-examples/counter-style-demo/).

## Run

The demo is static. Serve the repository root with any local HTTP server, for example:

```sh
python3 -m http.server 8080
# then open http://localhost:8080/counter-style-demo/
```

## Test

A failed-asset check (task R56-T003) covers the code box's background image. From the repository root:

```sh
npm ci
npx playwright install chromium
node tests/course/r56-t003.mjs
```

The code box (`#code`) uses a background image from `developer.cdn.mozilla.net`, which no
longer serves an image. The check never uses the real network: it answers that request
itself, once with a 404 ("failed") and once with a local PNG
(`tests/course/fixtures/r56-t003-blueprint.png`, "restored"). In both cases it verifies that:

- the list, the style picker and the code example render;
- the code box has its own background colour, with text contrast of at least 4.5:1;
- choosing another style and then `cyclic` again updates the list and the code;
- nothing else is requested from the internet and no unexpected errors are logged.

In the "restored" case it also checks that the image really paints. The check exits with
code `0` when everything passes and `1` when any check fails.

### Deterministic run of every style (R56-T005)

```sh
node tests/course/r56-t005.mjs
```

This check runs `js/script.js` through all 61 styles in the picker, in two fresh Chromium
contexts, and requires both to produce exactly the same DOM state (compared by SHA-256).
Everything that could change between runs or machines is locked:

- **network:** only the local server is used; the background image request is answered with
  `tests/course/fixtures/r56-t005-blueprint.png`, and any other external request fails the check;
- **clock and randomness:** `Date` is frozen at 2026-01-01T00:00:00Z and `Math.random` is seeded
  (the check also confirms the page calls neither);
- **browser:** viewport 1280×800, device scale 1, locale `en-US`, timezone `UTC`, light colour
  scheme, reduced motion, service workers blocked.

For every style it also checks the list class (`demo-<style>`), the computed
`list-style-type`, the code sample and the 30 list items, and that a reload starts again
from `cyclic`. Run it with `R56_T005_MUTATION=live-network` to confirm that it fails when the
image request is allowed to reach the real internet.
