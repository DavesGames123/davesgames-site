#!/usr/bin/env python3
"""Make skin.webp and relief.webp from a gnm-live texture set (hsrd_hsr0023).

Usage: python3 -I bake_skin.py SET_DIR   Needs numpy, scipy and Pillow.
The scan has soft light of the capture in it, and one flat colour where it saw
no skin (scalp, back of the head). Most of the slow change of colour goes away:
each texel is multiplied by (colour of the cheeks and forehead / blurred map).
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

src, out = Path(sys.argv[1]), Path(__file__).resolve().parent
lin = (np.asarray(Image.open(src / "albedo.png").convert("RGB"), np.float32) / 255) ** 2.2
slow = np.stack([gaussian_filter(lin[..., k], 70, mode="nearest") for k in range(3)], -1)
face = np.concatenate([lin[640:740, 900:1150].reshape(-1, 3), lin[900:1000, 760:860].reshape(-1, 3), lin[900:1000, 1190:1290].reshape(-1, 3)])
lin *= (np.median(face, 0) / slow) ** 0.8
lin[:200, 1740:] = ((np.asarray(Image.open(src / "albedo.png").convert("RGB"), np.float32) / 255) ** 2.2)[:200, 1740:]  # mouth lining
Image.fromarray((np.clip(lin, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)).save(out / "skin.webp", quality=86, method=6)
Image.open(src / "normal.png").convert("RGB").save(out / "relief.webp", quality=90, method=6)
