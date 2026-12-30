#!/usr/bin/env python3
"""Make skin.webp and relief.webp from a gnm-live bake of scan HSR0040.

Usage: python3 -I bake_skin.py SET_DIR REAL_SHARE.png [OUT_DIR]   Needs numpy, scipy and Pillow.
SET_DIR has albedo.png and normal.png of gnm-live's tools/bake_hsrd.py (with
SIGMA = 1.4, so that the relief holds the larger folds). REAL_SHARE.png is the
map from the same run that shows which texels are photo.
The photo has no clean skin on the scalp, the ears, the neck and below the
chin. There this script puts skin detail from the cheeks of the same photo, in
random overlapping patches, on the mean skin colour.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, binary_erosion

src, share = Path(sys.argv[1]), Path(sys.argv[2])
out = Path(sys.argv[3]) if len(sys.argv) > 3 else Path(__file__).resolve().parent
N = 2048
lin = (np.asarray(Image.open(src / "albedo.png").convert("RGB"), np.float32) / 255) ** 2.2
log = np.log(np.maximum(lin, 0.004))
real = np.asarray(Image.open(share).convert("L").resize((N, N)), np.float32) / 255
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
# below the chin the photo is the shadow of the collar
chin = 1205 - 0.00015 * (xx - 1024) ** 2
real = real * np.clip((chin - yy) / 40, 0, 1)
solid = binary_erosion(real > 0.9, iterations=3)
feather = np.clip(gaussian_filter(solid.astype(np.float32), 11) * 2 - 1, 0, 1)

def blur(a, m, s):
    w = gaussian_filter(m, s) + 1e-4
    return np.stack([gaussian_filter(a[..., k] * m, s) / w for k in range(3)], -1)

cheeks = [(600, 830, 790, 1130), (1235, 1450, 790, 1130)]
tone = np.median(np.concatenate([log[y0:y1, x0:x1].reshape(-1, 3) for x0, x1, y0, y1 in cheeks]), 0)
m = solid.astype(np.float32)
slow = blur(log, m, 26)
detail = np.where(solid[..., None], log - slow, 0)
# patches from the cheeks, kept at equal variance
rng = np.random.default_rng(5)
P = 112
win = np.outer(np.hanning(P), np.hanning(P)).astype(np.float32)
acc, w2 = np.zeros((N, N, 3), np.float32), np.full((N, N), 1e-4, np.float32)
for y in range(-P // 2, N, P // 3):
    for x in range(-P // 2, N, P // 3):
        if y < 0 or x < 0 or y + P > N or x + P > N or feather[y:y + P, x:x + P].min() >= 1:
            continue
        x0, x1, y0, y1 = cheeks[rng.integers(2)]
        a, b = rng.integers(y0, y1 - P), rng.integers(x0, x1 - P)
        patch = detail[a:a + P, b:b + P]
        if rng.random() < 0.5:
            patch = patch[:, ::-1]
        acc[y:y + P, x:x + P] += patch * win[..., None]
        w2[y:y + P, x:x + P] += win ** 2
quilt = acc / np.sqrt(w2)[..., None]
# slow change of tone: patches of redder and paler skin, as on the cheeks
RED = np.array([0.10, 0.20, 0.22], np.float32)
noise = sum(gaussian_filter(rng.standard_normal((N, N)), s) * s * k for s, k in ((40, .30), (90, .25)))[..., None].astype(np.float32)
fillin = tone + quilt * 1.35 + 1.5 * noise * RED
even = log + 0.45 * (tone - blur(log, m, 110)).mean(-1, keepdims=True) * solid[..., None]   # part of the light of the capture goes away
chroma = tone - blur(log, m, 45); chroma -= chroma.mean(-1, keepdims=True)
lips = np.zeros((N, N), np.float32); lips[1050:1130, 850:1200] = 1; chroma *= 1 - gaussian_filter(lips, 14)[..., None]
even += 0.5 * chroma * solid[..., None]                              # the nose and the lips of the photo are very red
even += (0.4 * detail + 0.8 * noise * RED) * solid[..., None]           # stronger spots and patches: he has been out in the sun
res = even * feather[..., None] + fillin * (1 - feather[..., None])
mouth = np.zeros((N, N, 1), np.float32); mouth[:210, 1730:] = 1
res = res * (1 - mouth) + log * mouth
img = np.clip(np.exp(res), 0, 1) ** (1 / 2.2)
Image.fromarray((img * 255 + 0.5).astype(np.uint8)).save(out / "skin.webp", quality=84, method=6)

nrm = np.asarray(Image.open(src / "normal.png").convert("RGB").resize((1024, 1024), Image.BOX), np.float32) / 127.5 - 1
keep = np.asarray(Image.fromarray(feather).resize((1024, 1024), Image.BOX))[..., None]
brow = np.zeros((1024, 1024), np.float32); brow[296:362, 372:492] = 1; brow[296:362, 532:652] = 1   # the scan has lumps where the brow hair is
brow = gaussian_filter(brow, 5)[..., None]
nrm = nrm * (1 - brow) + np.stack([gaussian_filter(nrm[..., k], 9) for k in range(3)], -1) * brow
nrm = nrm * keep + np.array([0, 0, 1], np.float32) * (1 - keep)
Image.fromarray(np.clip((nrm + 1) * 127.5 + 0.5, 0, 255).astype(np.uint8)).save(out / "relief.webp", quality=92, method=6)
