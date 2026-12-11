# Artisan assets needed (Phase 3)

Every drawing in the app today is a **placeholder** that only satisfies the format rules. Each
file below has to be replaced by an artisan's drawing. Keep the same file name, the same
`viewBox` and the same anchor names, then run `pnpm kits` (it validates everything) and
`pnpm kits:sync` on the target project. Rules in detail: [kit-authoring.md](./kit-authoring.md).

Every SVG follows the same rules: top level only `<g id="lines">` (centrelines, `fill="none"`,
re-stroked by Rekha in the kit's line), `<g id="regions">` (closed shapes with `data-region`) and
`<g id="anchors">` (`<circle id="a-…">`). No text, images, gradients, filters, scripts, CSS or
external references. Anchors and "left/right" are always the **subject's** side.

## Per kit (Madhubani, Pattachitra): 13 + 12 files

| File                    | Format, size                                 | viewBox / pixels   | Anchors (exact names)                     | Regions                       |
| ----------------------- | -------------------------------------------- | ------------------ | ----------------------------------------- | ----------------------------- |
| `assets/eye-left.svg`   | SVG ≤ 40 KB, ≤ 2,000 commands                | `0 0 1000 1000`    | `outer`, `inner`, `top`, `bottom`, `iris` | `eye_white`, `iris`, `pupil`  |
| `assets/brow-left.svg`  | SVG ≤ 40 KB                                  | `0 0 1000 1000`    | `inner`, `peak`, `outer`, `under`         | `brow`                        |
| `assets/nose.svg`       | SVG ≤ 40 KB                                  | `0 0 1000 1000`    | `bridge`, `tip`, `alaL`, `alaR`, `base`   | none                          |
| `assets/lips.svg`       | SVG ≤ 40 KB                                  | `0 0 1000 1000`    | `cornerL`, `cornerR`, `top`, `bottom`     | `lip_upper`, `lip_lower`      |
| `assets/ear.svg`        | SVG ≤ 40 KB (subject's left ear)             | `0 0 1000 1000`    | `top`, `lobe`, `front`                    | `ear`                         |
| `assets/border.svg`     | SVG ≤ 300 KB, ≤ 20,000 commands              | `0 0 2048 2560`    | none                                      | `border` tiles + one `window` |
| `assets/sample.webp`    | WebP (or JPEG) ≤ 400 KB, a finished painting | 800 × 1000 px      | –                                         | –                             |
| `assets/motif-<id>.svg` | SVG ≤ 40 KB, square-ish                      | e.g. `0 0 200 200` | none                                      | `fill` only                   |

Right eye and right brow are mirrored from the left ones; draw them only if the style is
asymmetric (then add `eye-right.svg` with the same anchors and drop `mirrorOf`).
The border's `window` must be at least 1600 × 2100 px.

**Madhubani** (Mithila, Bihar): eye (large almond, bold), brow (bold arc), nose, lips, ear,
border (double line with a fill band), sample, and motifs `fish` (220 px default), `peacock`
(280), `lotus` (200), `dot` (24; also used by the `dots` pattern). 13 files.

**Pattachitra** (Puri, Odisha): eye (elongated, strong outer line), brow, nose, lips, ear, border
(ornate floral), sample, and motifs `necklace` (320), `jhumka` (110), `maang-tikka` (120),
`flower` (140), `leaf` (40; also used by the `vine` pattern). 12 files.

## Warli (Sahyadri, Maharashtra): 6 files

No feature stamps (Warli faces have no features; the head is a circle).

| File                               | Format, size  | viewBox         | Notes                                  |
| ---------------------------------- | ------------- | --------------- | -------------------------------------- |
| `assets/border.svg`                | SVG ≤ 300 KB  | `0 0 2048 2560` | `border` tiles + one `window`          |
| `assets/sample.webp`               | WebP ≤ 400 KB | 800 × 1000 px   | on the red-ochre or mud-brown ground   |
| `assets/motif-triangle-figure.svg` | SVG ≤ 40 KB   | square-ish      | stamp, 260 px default                  |
| `assets/motif-tarpa-circle.svg`    | SVG ≤ 40 KB   | square-ish      | the tarpa dance circle, 420 px default |
| `assets/motif-dot.svg`             | SVG ≤ 40 KB   | square-ish      | 24 px; `dots` pattern                  |
| `assets/motif-dash.svg`            | SVG ≤ 40 KB   | square-ish      | 30 px; `dashes` pattern                |

## Personas: 8 × 2 templates

`src/content/personas/<slug>/assets/default.svg` and `warli.svg` (the Warli variant draws bodies
as triangles and stick limbs). Each: SVG ≤ 300 KB, ≤ 20,000 commands, `viewBox="0 0 2048 2560"`.

- Anchors (exactly these): `a-eyeL`, `a-eyeR` (eye centres, subject's left on the image right),
  `a-chin`, `a-hairline`. Eye distance 80–700 px; chin ≈ 1.75 × eye distance below the eyes,
  hairline ≈ 1.1 × above. Leave the head empty: the person's face is drawn into it.
- Regions: `scene`, `ground`, `prop`, `attire`, `skin`, `hair` (a drawn partner's), `headwear`,
  `jewel`, and `hairmask` (not fillable) where headwear hides the person's hair.
- Couples: one face is the person's; draw the partner completely in the same line language.
- No deities, religious figures, religious places or real people.

| Persona             | Category | Hair           | Needs                                          |
| ------------------- | -------- | -------------- | ---------------------------------------------- |
| `raja-rani`         | couple   | under-headwear | crowns (headwear + `hairmask`), royal attire   |
| `bride-groom`       | couple   | full           | wedding attire, garlands (`jewel`)             |
| `monsoon-walk`      | couple   | full           | one umbrella (`prop`), rain, puddle (`ground`) |
| `chai-terrace`      | couple   | full           | terrace railing (`scene`), two cups (`prop`)   |
| `kitchen-queen`     | family   | full           | ladle and pot (`prop`), apron (`attire`)       |
| `morning-newspaper` | family   | full           | newspaper (`prop`), morning sun (`scene`)      |
| `desi-superhero`    | fun      | full           | cape and emblem (`attire`, `jewel`)            |
| `cricket-captain`   | fun      | under-headwear | cap (headwear + `hairmask`), bat and ball      |

## Per artist: credit and consent

In each `kit.json` / `persona.json`: `credits.artistName`, `artistLocation`, `royaltyPercent`,
and `consentRecorded: true` only once the signed agreement is on file. Until then the app shows
"Madhubani-inspired" without a name.

**Totals:** 31 kit files (13 + 12 + 6) and 16 persona templates = 47 drawings, plus 3 artist
agreements (and any persona artists).
