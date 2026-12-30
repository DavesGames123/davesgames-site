# Nobody, Taken Apart: credits

The page explains Ediz Ege Mercan, "Nobody"
(https://github.com/EddizEge/nobody), MIT licence, read at commit 285b40c.

| File | What, and changes | Source | Licence |
| --- | --- | --- | --- |
| `layers.jpg` | A picture of the author's renderer, from the repository. | https://github.com/EddizEge/nobody | MIT, Ediz Ege Mercan; text in `LICENSE` |
| `head.bin` | Google's GNM v4 head model. Changed by `bake.mjs`: one random mix of its shape modes, a small set expression, without teeth, gums and tongue, with baked shading values and our own hair roots. | https://github.com/google/GNM | Apache-2.0, Google; https://www.apache.org/licenses/LICENSE-2.0 |
| `skin.webp`, `relief.webp` | Scan HSR0040-Body-004 of HSRD-100. Changed: cut to the face, moved to the GNM UV layout, relief computed from the scan mesh; `bake_skin.py` evens part of the light, makes the colour spots stronger, and fills the scalp, ears and neck with patches of the cheeks. | https://huggingface.co/datasets/digitalrealitylab/HSRD-100 | CC BY 4.0, Digital Reality Lab; https://creativecommons.org/licenses/by/4.0/ |

HSRD-100: the dataset card states that all participants gave informed consent.
It puts biometric identification, medical diagnosis, surveillance and tracking
out of scope.

The article text, the figures and all code are our own. They use no code and no data table of the project. The home
thumbnail is a render of the head of Plate 1, so the credits above apply to it.

The oxygen and haemoglobin absorption values in models.js are from Scott
Prahl, OMLC, from data of W. B. Gratzer and N. Kollias
(https://omlc.org/spectra/hemoglobin/summary.html). The skin optics are from
Steven L. Jacques, OMLC, 1998 (https://omlc.org/news/jan98/skinoptics.html).
