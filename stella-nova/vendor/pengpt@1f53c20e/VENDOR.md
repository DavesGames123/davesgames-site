# PenGPT, vendored

Source: https://github.com/greydanus/pengpt at commit
`1f53c20efb2d652c7bba2e7ed80ccfcbdcb6c72c`. Author: Sam Greydanus, 2026.
Licence: Apache License 2.0 (`LICENSE`, a byte copy).

| File | What it is | From |
|---|---|---|
| `LICENSE` | the licence text | repository root, byte copy |
| `web/index.html` | the upstream browser page: both models and the page code in one file | `web/index.html`, byte copy |
| `web/matvec.wat` | the source of the WebAssembly kernel that `index.html` holds as base64 | `web/matvec.wat`, byte copy |
| `web/README.md` | the upstream notes on the browser page | `web/README.md`, byte copy |
| `pen.js` | the module script of `web/index.html` (`<script type="module" id="pen">`), cut out and not changed | made from `web/index.html` |
| `hand.npz` | the handwriting model, 8 bits a weight, 5,800,624 bytes | release `models-2026-11-16`, byte copy |

Changes to the upstream files: none. `pen.js` is the text between the
opening tag and the closing tag of the module script. To make it again:

```bash
python3 - << 'PY'
V = 'stella-nova/vendor/pengpt@1f53c20e'
s = open(V + '/web/index.html').read()
a = '<script type="module" id="pen">\n'
i = s.index(a) + len(a)
open(V + '/pen.js', 'w').write(s[i:s.index('</script>', i)])
PY
```

`stella-nova/pages/pengpt/tests.mjs` pins the sha256 of `hand.npz`,
`web/index.html` and `LICENSE`, and checks that `pen.js` is that cut.

Not hosted here: the drawing model (`sketch.npz`, 49.8 MB) and the reader of
typed words (`words.npz`, 25.9 MB). The upstream page in `web/index.html`
reads one bundle, `pengpt.npz` (81.5 MB), that is not in this folder, so that
page does not run from here. The pages of this site load `pen.js` and
`hand.npz` through `pages/pengpt/worker.js`.

Users: `pages/pengpt` (the page writer) and `pages/pengpt-explained` (the
research page).
