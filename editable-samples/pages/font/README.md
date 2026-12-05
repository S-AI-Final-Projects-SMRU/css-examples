# editable-samples/pages/font

Live editor example for the CSS `font` shorthand. `index.html` turns the
`#editor-content` textarea into a CodeMirror editor (through the shared
`../../js/editable.js`). Whatever CSS you type is applied to the text in
`#output`, and the **Reset** button (`#reset`) puts the starting CSS back.

## Run

The page is static. Serve the repository root with any local HTTP server, for example:

```sh
python3 -m http.server 8080
# then open http://localhost:8080/editable-samples/pages/font/
```

## Test

A DOM lifecycle check (task R56-T004) covers repeated initialization and interaction.
From the repository root:

```sh
npm ci
npx playwright install chromium
node tests/course/r56-t004.mjs
```

The check starts its own local server, opens the page in a fresh Chromium context, and
initializes it twice (first load, then a reload). Between the two loads it edits the CSS
and presses Reset, twice. It verifies that:

- there is always exactly one CodeMirror editor and the original textarea stays hidden;
- each typed character updates the example once, and the new CSS is applied once
  (never repeated);
- one Reset click always gives the same 2 updates (CodeMirror's change event plus the
  Reset handler), restores the editor and the example, and hides the button again;
- no DOM nodes are left behind after Reset or after the reload (67 nodes every time);
- at most one interval timer runs at any moment (CodeMirror's cursor blink);
- the test's own wrapper around `applyCode` is removed at the end, and no page errors occur.

It exits with code `0` when everything passes and `1` when any check fails.
Run it with `R56_T004_MUTATION=double-init` to confirm that it fails when the shared
`editable.js` runs twice (two editors, 4 updates per Reset).
