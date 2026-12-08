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
| `sketch.npz` | the drawing model (54M parameters, 8 bits a weight), 49,845,522 bytes, sha256 `096c56ab634897bd500ed67aa80692e4edcf9fed697ed9beb1beebfb0fa5ce2a` | release `models-2026-11-16`, byte copy |
| `words.npz` | the reader of typed words (TinyCLIP text tower and a linear layer, 6 bits a weight), 25,875,536 bytes, sha256 `f2264f7431bd3c617c2b79bb42ec06e680820607650097c98feb8485e22ec77c` | release `models-2026-11-16`, byte copy |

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

Not hosted here: `pengpt.npz` (81.5 MB), the one bundle that the upstream
page reads. It holds `hand.npz`, `sketch.npz` and `words.npz` one after
another, so the three files above stand in for it. The upstream page asks for
`pengpt.npz` and so does not run from this folder. The pages of this site load
`pen.js` and the `.npz` files themselves: `pages/pengpt` (and `pengpt-explained`)
through `pages/pengpt/worker.js`, `pages/pengpt-draw` through its own worker.
`pen.js` reads each file as a zip of arrays (`npz(buffer)`), so
`new Pen(await npz(sketch))` and `new Words(await npz(words))` work on the
separate files.

Training data, as the upstream README (at this commit) states it:

- Both models were trained on 495,590 handwritten words and 477,670 drawings.
  "The datasets are not released"; the paper's appendix describes them.
- The drawing model: "Drawings come from ten sources, the largest being
  Quick, Draw!, Sketchy and TU-Berlin." The paper's data table names the ten:
  Quick, Draw!, Sketchy, ControlSketch, line icons from the open sets collected
  by Iconify, THINGS, SEVA, TU-Berlin, Creative Sketch, Photo-Sketching and
  DifferSketching. Each drawing was described in words in up to 17 ways by a
  vision-language model. The model is told a SigLIP 2 vector
  (`google/siglip2-so400m-patch14-224`, Apache 2.0, per the release notes).
- The reader of typed words: the text tower of TinyCLIP (19M parameters, MIT
  licence) with a linear layer, tuned to give SigLIP 2's vector on 100,000
  prompts, half from templates and half captions by people. The released
  reader was tuned with the 400,000 COCO captions as captions and the labels
  of Quick, Draw!, TU-Berlin and SEVA as labels (`web/README.md`).
- The handwriting model: 1,255 writers from seven sources (CSAFE, the CEDAR
  letter, Internet Archive and Library of Congress letters and diaries, study
  notes from public GitHub repositories, and the trackpad words of the Cursive
  Transformer).
- Licences of those datasets: the upstream README, `web/README.md`, the release
  notes and the paper name no licence for any of them and set no limit on the
  use of the weights beyond the Apache License 2.0 of the repository. The
  README says "the weights of both are open". This file does not claim more.

Users: `pages/pengpt` (the page writer), `pages/pengpt-explained` (the
research page) and `pages/pengpt-draw` (the sketchpad).
