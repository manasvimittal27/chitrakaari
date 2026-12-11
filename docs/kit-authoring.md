# Authoring a style kit

A style kit tells Rekha how to draw in one art tradition and gives the studio its palette, paper,
border, motifs and brushes. A kit is **data only**: a `kit.json` and a folder of SVG files. Adding
a kit needs no code change as long as it uses the vocabulary below.

```
src/content/kits/<slug>/
  kit.json
  assets/
    sample.webp            finished sample painting for the style card
    eye-left.svg           feature stamps (subject's left side)
    brow-left.svg
    nose.svg
    lips.svg
    ear.svg
    border.svg
    motif-<id>.svg         one per motif
```

Run `pnpm kits` after any change. It validates every kit and every SVG, prints all problems at
once and exits 1 on any of them, so `pnpm build` and CI fail on a broken kit. The current files in
the launch kits are **placeholders** drawn by code (`pnpm kits:placeholders`); artisans replace
them one for one, keeping the file names and anchor names.

## 1. The SVG rules (every stamp, motif, border and persona template)

Rekha never displays your SVG. It reads the geometry and redraws every line itself with the kit's
line (weight, taper, double line, wobble). That is how an artisan's eye stamp, the persona's attire
and the person's face come out as one drawing. So:

| Rule        | Requirement                                                                                                                                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Top level   | Only `<g id="lines">`, `<g id="regions">`, `<g id="anchors">`, plus `<title>`, `<desc>`, `<metadata>` (ignored)                                                                                                              |
| `lines`     | **Centrelines, stroke only.** Every shape must have `fill="none"` (on itself or its group). Stroke colour and width are ignored. Draw each line once, through its middle.                                                    |
| `regions`   | Optional. **Closed** shapes (path ending in `Z`, or rect / circle / ellipse / polygon) with `data-region="<name>"`. These become the areas a person can fill.                                                                |
| `anchors`   | `<circle id="a-<name>" cx=".." cy=".." r="8"/>`. Only the centre is read. Names per feature are listed below.                                                                                                                |
| Shapes      | `path`, `line`, `polyline`, `polygon`, `rect` (no rounded corners), `circle`, `ellipse`. Nested `<g>` and `transform` are fine.                                                                                              |
| Not allowed | `<text>`, `<image>`, `<use>`, `<style>`, `<script>`, gradients, patterns, filters, masks, clip paths, `href`, event attributes, `url(...)`, CDATA, entities.                                                                 |
| Units       | Plain numbers in viewBox units; no `mm` / `pt` sizes.                                                                                                                                                                        |
| Export tips | Illustrator: File → Export As → SVG, Styling "Presentation Attributes", Font "Convert to outlines", Object IDs "Layer Names", untick "Minify". Inkscape: Save As → Plain SVG. Name the layers `lines`, `regions`, `anchors`. |

Line weight in the final drawing comes from `kit.json`, never from the SVG. If a tradition needs a
thicker outer line, set it in `line.perFeature` (e.g. `"face": { "weight": 8 }`).

## 2. Feature stamps

One SVG per feature: `eyeLeft`, `eyeRight`, `browLeft`, `browRight`, `nose`, `lips`, `ear`.
**Left and right are the subject's** (the subject's left eye appears on the right of the picture).
Draw the left side only and set `"eyeRight": { "mirrorOf": "eyeLeft" }`; Rekha mirrors it.

- `viewBox="0 0 1000 1000"`, the feature roughly centred with at least 50 units of margin.
- File size ≤ 40 KB, at most 2,000 path commands.
- Anchors: at least 4, not all on one line. Exactly the names below, no extras.

Rekha warps each stamp onto the person's face with a thin-plate spline through the anchors: each
anchor lands exactly on its landmark, and the drawing between anchors bends smoothly. So place the
anchors where the person's feature will be, on the line you drew (an `outer` anchor exactly at the
outer corner of the eye).

| Stamp                | Anchors (landmark index, subject's left / right)                                                                                                  | Regions allowed              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| eyeLeft / eyeRight   | `outer` 263 / 33, `inner` 362 / 133, `top` 386 / 159 (upper lid middle), `bottom` 374 / 145, `iris` 473 / 468 (iris centre)                       | `eye_white`, `iris`, `pupil` |
| browLeft / browRight | `inner` 336 / 107, `peak` 334 / 105, `outer` 300 / 70, `under` 282 / 52 (lower edge, middle)                                                      | `brow`                       |
| nose                 | `bridge` 168 (between the brows), `tip` 1, `alaL` 358 (subject's left wing), `alaR` 129, `base` 2                                                 | none                         |
| lips                 | `cornerL` 291 (subject's left corner), `cornerR` 61, `top` 0 (top of the upper lip, middle), `bottom` 17 (bottom of the lower lip, middle)        | `lip_upper`, `lip_lower`     |
| ear                  | `top`, `lobe`, `front` (where the ear meets the face). Ears have no landmarks; these are matched to the ear outline. Draw the subject's left ear. | `ear`                        |

A kit can override a landmark for one anchor (`"anchors": { "top": 387 }`) but rarely should.
A feature without a stamp is drawn by Rekha's own Phase 2 code in the kit's line.

## 3. Motifs and patterns

- Motif: any square-ish viewBox (e.g. `0 0 200 200`). `lines` are drawn at `lineWeight` × size;
  `regions` must all be `data-region="fill"` and are filled solid in the chosen colour (dots,
  a fish's eye). ≤ 40 KB. No anchors.
- Pattern: a motif repeated along the person's stroke every `spacing` px at `size` px, optionally
  turned to follow the stroke (`rotateWithPath`, for vines and dashes).

## 4. Border

`viewBox="0 0 2048 2560"` (the full painting), ≤ 300 KB, at most 20,000 path commands. `lines`
are redrawn in the kit line; fillable tiles use `data-region="border"`. The border must also have
**exactly one** closed `data-region="window"` shape: the opening the portrait shows through. The
person's drawing is clipped to the window, and the Warli figure is fitted above its bottom edge.
Keep the window at least 1600 × 2100 px so the face is not cramped.

## 5. Sample painting

`assets/sample.webp` (or `.jpg`), **800 × 1000 px**, ≤ 400 KB: a finished painting in this kit,
of a consenting sitter or a made-up face. Shown on the style card.

## 6. kit.json

The schema is `src/lib/kits/schema.ts` (Zod, strict: unknown fields are errors). Fields:

| Field                          | Meaning                                                                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `v`                            | `2`                                                                                                                                                 |
| `slug`                         | Folder name, `a-z0-9-`                                                                                                                              |
| `name`, `labelSuffix`          | `"Madhubani"`, always `"-inspired"`: every label, share text and download reads "Madhubani-inspired"                                                |
| `region`, `story`              | `"Mithila, Bihar"`; about 60 words (30 to 90) for the Story sheet                                                                                   |
| `sample`, `hidden`             | Sample painting path; `hidden: true` builds the kit but never lists it                                                                              |
| `palette[]`                    | `{ name, hex, origin, group }`, group = skin, hair, cloth, accent or ground                                                                         |
| `paperTexture`                 | `{ base, grain 0..1, seed }`                                                                                                                        |
| `backgroundColor`, `lineColor` | The ground and the line; line needs 3:1 contrast against the ground                                                                                 |
| `borderSvg`                    | Path or `null`                                                                                                                                      |
| `enabledTools`                 | Any of fill, brush, eraser, eyedropper, stamp, pattern                                                                                              |
| `brushes[]`                    | Size and feel, plus `texture`: `none`, `dry-bamboo` (Warli stick) or `kalam` (with `inkFlow` 0..1)                                                  |
| `motifs[]`, `patterns[]`       | See section 3                                                                                                                                       |
| `credits`                      | `{ artistName, artistLocation, royaltyPercent, consentRecorded }`, shown on every share and download                                                |
| `defaults`                     | Starting Likeness boost (1.0 to 1.6) and Detail (0 to 1)                                                                                            |
| `line`                         | `weight`, `taper [start, end]`, `tip`, `doubleLineOffset` (0 = single), `wobbleAmplitude`, `wobbleWavelength`, `wobbleSeed`, `perFeature` overrides |
| `featureStamps`                | Section 2                                                                                                                                           |
| `hairStyle`                    | `outline` (silhouette, silhouette-smooth), `fill` (none, parallel-lines, braid, dots, solid-ink), `spacing` px, `angleFrom` (parting, vertical)     |
| `faceRules`                    | `showFeatures`, `figure` (natural, warli-geometric), `pupils`, `pupilRatio`, `noseBridge`, `mouthLine`                                              |

What needs code: a new value in one of the enums above (a new hair fill, face figure or brush
texture). Everything else is data.

## 7. Checklist before a kit goes live

1. `pnpm kits` passes; `pnpm test` passes (region invariant for every kit and persona).
2. Visual baselines updated (`pnpm e2e --update-snapshots` for `kits.spec.ts`) and reviewed.
3. `credits.consentRecorded` is true and the artist agreement is on file.
4. Likeness gate re-run with the admin preview (≥ 70% for kits with facial features; Warli-like
   kits: 4 of 5 testers find it charming).

## 8. Personas

A persona puts the person's face into a scene (Raja and Rani, Monsoon Walk). Each lives in
`src/content/personas/<slug>/` with a `persona.json` and one template SVG per kit variant.

**Content rule:** no deities, religious figures, religious places or real people. The author sets
`contentAttested: true`; the build also refuses a name, description or tag with a religious word.

### Template SVG

- `viewBox="0 0 2048 2560"`, ≤ 300 KB, ≤ 20,000 path commands, the SVG rules in section 1.
- `<g id="lines">`: centrelines only. Rekha re-strokes them with the kit's line (the `template`
  line spec, which defaults to the `face` spec), so template and face read as one drawing. Do not
  draw line weight, shading or colour.
- `<g id="regions">`: closed shapes with `data-region` one of `scene`, `ground`, `prop`, `attire`,
  `skin` (necks, hands, a drawn partner's face), `hair` (a drawn partner's hair), `headwear`,
  `jewel`, plus `hairmask` (not fillable: where the person's hair is hidden).
- `<g id="anchors">`: the face slot, four circles, all in the **subject's** sense:

| Anchor       | Where                                                          |
| ------------ | -------------------------------------------------------------- |
| `a-eyeL`     | Centre of the subject's left eye (the right side of the image) |
| `a-eyeR`     | Centre of the subject's right eye (image left)                 |
| `a-chin`     | Bottom of the chin, ≈ 1.75 × eye distance below the eyes       |
| `a-hairline` | Where the forehead meets the hair, ≈ 1.1 × eye distance above  |

Eye distance 80–700 px. Leave the head empty: Rekha draws the person's face, ears and (unless
hidden) hair into it. Start the neck just above the chin anchor so it tucks under the jaw.

- Headwear regions hide the person's lines under them. With `hair: "under-headwear"`, add a
  `hairmask` shape covering the hair the headwear hides; the hair is re-traced without it.
- Couples: only one face is fitted. Draw the partner completely (head, features, hair) in the
  template, in the same line language.

Fitting: a similarity transform (eyes weight 2, chin 1.5, hairline 0.5), rotation limited to
±12° and scale to 0.8–1.25 × the eye-distance ratio. The neck is not bent, so draw necks upright.
In a kit with a border the whole template is scaled into the border's window.

### persona.json

| Field             | Rule                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `v`, `slug`       | `1`; slug matches the folder                                                                   |
| `name`            | 2–40 chars                                                                                     |
| `description`     | 10–140 chars, shown on the card                                                                |
| `category`        | `couple`, `family` or `fun`                                                                    |
| `relationships`   | Phase 1 relationships it is offered for: partner, parent, grandparent, sibling, friend, myself |
| `templates`       | `default` (required) plus optional per-kit variants keyed by kit slug, e.g. `warli`            |
| `excludeKits`     | Kit slugs it must not be offered with                                                          |
| `hair`            | `full`, `under-headwear` (needs a `hairmask`) or `none`                                        |
| `tags`            | up to 12 lowercase tags                                                                        |
| `contentAttested` | must be `true`                                                                                 |
| `credits`         | `artistName`, `artistLocation`, `royaltyPercent`, `consentRecorded`                            |
| `hidden`          | hidden personas compile and test but are not offered                                           |

The Warli variant draws the body in the Warli grammar (triangle torso, stick limbs); the person's
head becomes the Warli circle automatically.
