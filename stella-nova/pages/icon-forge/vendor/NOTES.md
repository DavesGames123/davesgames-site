# generate-icons validation rules (read, not run)

Source: https://github.com/sergiobanhos/generate-icons at e407e6d28d8a6f4c4a81f31da6c7bc18380e7712.
Line refs are in scripts/validate.py unless noted. Only vendored: LICENSE and assets/style-starters/*.json.

- Names: kebab-case, start with a letter, unique. Regex iconlib.py:10; checks validate.py:220-224.
- Each icon needs at least one shape. validate.py:226-228.
- Shapes carry no raw colors. Allowed keys are geometry keys plus type, tone, bar, paint, illo, fillRule, note (iconlib.py:22; error at validate.py:231-233). Colors come from tones.
- Shape type must be a known type with its required attributes. iconlib.py:12; validate.py:234-241.
- Tone must be declared in style.tones. validate.py:209-210, 242-243.
- Live area: every shape, stroke width included, must sit inside offset..grid-offset (tolerance 0.06). Defaults grid 24, live grid-4 (iconlib.py:46-47); offset iconlib.py:65-66; check validate.py:24, 199, 260-264.
- Filled styles: no stroked shapes (validate.py:250-251). `bar` must be >= style.minBar, default 1.8 (iconlib.py:51; validate.py:244-249). `bar` in a stroke style gives a warning.
- crispEdges (pixel) styles: integer coordinates only. validate.py:252-256.
- Multi-tone styles: warning if no shape uses the primary tone. validate.py:269-270.
- Generated SVG must parse as XML. validate.py:271-274.
- Built package (--built): svg/<name>.svg must exist per icon; viewBox must equal "0 0 <grid> <grid>" (validate.py:283, 301-302); only palette hex colors allowed (validate.py:303-305); sprite.svg, catalog.html, icons.css, manifest.json must exist; sprite.svg must parse (validate.py:306-314).
- Emitted SVG root has width, height and viewBox "0 0 g g" (iconlib.py:351).
- currentColor: it is the default tone fallback when a tone sets no fallback (iconlib.py:214, 224). It is not a validate.py check.
- Exit 1 on errors; warnings fail only with --strict. validate.py:337-339.

Not found in validate.py or iconlib.py: any raster/<image> check, any file-size or icon-size limit (grep for image, raster, png, bytes returned nothing relevant). The icon size 16 px appears only in a warning text (validate.py:270).
