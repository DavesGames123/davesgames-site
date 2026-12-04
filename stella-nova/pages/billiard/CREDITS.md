# Pool Physics: image credits

The cloth and the ball smudges of the 3D table (and the felt of the 2D
diagram) are real photo scans. They are CC0 (public domain): no
attribution is required. We credit the sources anyway. The woods are in
tex/ (tex/CREDITS.md, also CC0).

| File | Source | Author | Licence | Use here | Changes |
|---|---|---|---|---|---|
| `artwork/felt-color.jpg` | ambientCG, Fabric 034, a felt scan, https://ambientcg.com/a/Fabric034 | ambientCG (Lennart Demes) | CC0 1.0 | the cloth colour (grey fibres; the material tints them green) | greyscale, mean lifted to 200, contrast x1.15, 1024 to 512 px |
| `artwork/felt-normal.jpg` | ambientCG, Fabric 034 (NormalGL), https://ambientcg.com/a/Fabric034 | ambientCG (Lennart Demes) | CC0 1.0 | the fibre relief of the cloth | 1024 to 512 px |
| `artwork/ball-smudge-rough.jpg` | ambientCG, Fingerprints 003 (Roughness), https://ambientcg.com/a/Fingerprints003, and Surface Imperfections 003, https://ambientcg.com/a/SurfaceImperfections003 | ambientCG (Lennart Demes) | CC0 1.0 | the roughness and clearcoat roughness of the balls (fingerprints, smudges, fine marks) | 34 + 0.8 x fingerprints + 0.35 x imperfections, 1024 to 512 px |

Fetched on 2026-10-18 from the ambientCG API (1K JPG sets), with a site
User-Agent.

## Reflections (procedural, no image)

The room that the balls and rails reflect is built in code (view/scene3d.js,
function buildEnvironment): a ceiling, walls, three lamp shades and a dim
window, turned into a PMREM cube. No photo or HDR is used, so no licence applies.
