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
