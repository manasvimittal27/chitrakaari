# Template format (Kamalini and other Chitrakaari styles)

A template is the artist's drawing with an empty face: flowing hair, flowers, saree, border,
background. Rekha draws the person's real face (from the photo, on the phone) into the face slot,
bends the template's neck and hair edge to meet it, and re-strokes every line with the style's
pen so the result reads as one drawing.

This page is everything an artist (or their vector assistant) needs to deliver a template. It
extends the persona template rules in [kit-authoring.md](kit-authoring.md) section 4; the build
(`pnpm kits`) rejects any file that breaks a rule below and prints every problem at once.

## Deliverable

For each template:

1. `<name>.svg` following the rules below. It lives at
   `src/content/personas/kamalini-<name>/assets/<name>.svg`.
2. A `persona.json` beside it (see the end of this page). The developer does this part.
3. A signed note that the drawing is original work, that Chitrakaari may use it, and the credit
   line you want ("Style by …").

## The file

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2560">
  <title>Kamalini: Dreaming</title>
  <g id="lines" fill="none" stroke="#000">
    <path data-weight="main" d="M..."/>            <!-- contours: hair edge, saree folds, arm -->
    <path data-weight="fine" d="M..."/>            <!-- parallel lines in hair, water, fabric -->
    <path data-join="neck-left" d="M..."/>         <!-- starts at the top of the neck -->
    <path data-join="neck-right" d="M..."/>
  </g>
  <g id="regions">
    <path id="hair-1" data-region-kind="hair" d="M... Z"/>
    <path id="saree-pallu" data-region-kind="saree" d="M... Z"/>
    <circle id="flower-12" data-region-kind="flower" cx=".." cy=".." r=".."/>
    <path id="hairmask" data-region-kind="hairmask" d="M... Z"/>
  </g>
  <g id="anchors">
    <circle id="a-eyeL" cx="..." cy="..." r="8"/>
    <circle id="a-eyeR" cx="..." cy="..." r="8"/>
    <circle id="a-chin" cx="..." cy="..." r="8"/>
    <circle id="a-hairline" cx="..." cy="..." r="8"/>
  </g>
</svg>
```

Only these three groups (plus `<title>`, `<desc>`, `<metadata>`) may appear at the top level.
No `<text>`, `<image>`, `<use>`, `<style>`, gradients, filters, masks, clip paths, scripts or
external links.

## Rules

| Topic     | Rule                                                                                                                                                                                                                                                                                                                                      |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Canvas    | `viewBox="0 0 2048 2560"` exactly (4:5 portrait). Transforms on groups are allowed but flatten them if you can.                                                                                                                                                                                                                           |
| Lines     | Stroke-only centrelines (`fill="none"`): `path`, `line`, `polyline`. **Stroke width, colour and caps are ignored**: Rekha re-draws every line as a tapered ink ribbon. Draw each line once, as a single centreline (not an outlined shape).                                                                                               |
| Weight    | `data-weight="main"` (default, 4.5 px at full size) for contours; `data-weight="fine"` (about 1.8 px) for the parallel fill lines in hair, water and fabric. The exact widths are tuned in the kit, not in the SVG.                                                                                                                       |
| Regions   | Closed shapes (path ending in `Z`, `circle`, `ellipse`, `polygon`, `rect` without rounded corners) in `<g id="regions">`, each with a unique `id` and `data-region-kind` (list below). A region is what the person taps to fill, so every visible area should have one. Draw a line along every region edge (in `lines`), except `cheek`. |
| Overlap   | Regions may overlap; the later kind in the paint order wins (a flower drawn over hair stays a flower). Order: background, saree, skin, cheek, hair, jewellery, leaf, lotus, flower, bindi, eyes, lips, border. Within a kind, later in the file wins.                                                                                     |
| Hair mask | One or more closed shapes with `data-region-kind="hairmask"`: the template's hair that falls over the forehead, temples and cheeks. The person's face lines inside it are removed, so the hair sits in front of the face. Not fillable (also draw it as a `hair` region if it should be painted).                                         |
| Anchors   | Exactly four circles; only the centre is read. All in the **subject's** sense: `a-eyeL` is her left eye, which is on the **right** of the picture.                                                                                                                                                                                        |
| Neck      | Exactly two open lines with `data-join="neck-left"` (subject's left, picture right) and `data-join="neck-right"`. Start each one at the top of the neck, a little above the chin anchor's height and inside the jaw width; Rekha moves that first point onto the person's jaw and blends the line in.                                     |
| Face slot | Leave the face empty: no lines or regions inside the oval through the four anchors (except the hair mask's edge and its lines). Rekha draws eyes, brows, nose, lips, the jaw, a bindi and cheek blush.                                                                                                                                    |
| Size      | ≤ 300 KB and ≤ 20,000 path commands. Round coordinates to 0.1. Convert text and strokes-to-outlines effects back to centrelines.                                                                                                                                                                                                          |

### Region kinds

`hair`, `skin` (neck, arms, hands), `cheek`, `lips`, `eyes`, `bindi`, `saree`, `border` (saree
borders and patterned bands), `flower`, `lotus`, `leaf` (also lily pads), `jewellery` (bangles,
earrings, necklace), `background` (pond, water, sky). The face drawing adds its own skin, eyes,
lips, bindi and cheek regions. Each kind gets its own suggested colours in the studio
(`colour-plan.json`).

### Anchor placement

| Anchor       | Where                                                                   |
| ------------ | ----------------------------------------------------------------------- |
| `a-eyeL`     | Centre of her left eye (picture right)                                  |
| `a-eyeR`     | Centre of her right eye (picture left)                                  |
| `a-chin`     | Bottom of the chin, about 1.75 × the eye distance below the eye line    |
| `a-hairline` | Middle of the hairline, about 1.1 × the eye distance above the eye line |

Eye distance 80 to 700 px (Kamalini templates use 200 to 300 px). A tilted head is fine: tilt
the anchors with it (Dreaming is tilted about 12°). The anchors define where the face goes and
how big it is: the person's eyes land exactly on `a-eyeL` and `a-eyeR`, and the template bends
around her real chin and hairline within `warpRadius` px.

## How Rekha uses it

1. The person's face is fitted with a similarity (rotate, scale, move) so both eyes land on the
   eye anchors within 1 px. The face is never stretched: its proportions are the likeness.
2. The template's points near the face are moved with a smooth thin-plate spline so the
   template's chin and hairline meet the person's (fades to zero at `warpRadius`).
3. Face lines inside the hair mask are cut.
4. The neck lines' first points move onto the jaw, blended over `neckBlend` px.
5. Every line is re-stroked with the kit's pen; regions are rasterised into the region map
   (each pixel belongs to exactly one region or to a line).

## Exporting

- **Illustrator:** File → Export As → SVG. Styling: Presentation Attributes. Font: Convert to
  outlines. Object IDs: Layer Names. Untick Minify. Name the layers `lines`, `regions`,
  `anchors`, and give each region object an id.
- **Inkscape:** Save As → Plain SVG. Use the XML editor to add `data-region-kind`,
  `data-weight` and `data-join` attributes.
- Check it: copy the file over the placeholder in `src/content/personas/kamalini-<name>/assets/`
  and run `pnpm kits`. Open
  `/lab` (dev) to see it with the fixture faces.

## persona.json for a kit template

```json
{
  "v": 1,
  "slug": "kamalini-dreaming",
  "name": "Dreaming",
  "description": "Head resting on her hand, hair flowing to one side, full of small flowers.",
  "category": "fun",
  "relationships": ["myself", "partner", "parent", "grandparent", "sibling", "friend"],
  "templates": { "default": "assets/dreaming.svg" },
  "kits": ["kamalini"],
  "excludeKits": [],
  "hair": "template",
  "fit": { "offset": [0, 0], "scale": 1, "rotation": 0, "neckBlend": 80, "warpRadius": 260 },
  "tags": ["kamalini"],
  "contentAttested": true,
  "credits": {
    "artistName": "Chitrakaari studio",
    "artistLocation": "India",
    "royaltyPercent": 0,
    "consentRecorded": false
  },
  "hidden": false
}
```

`hair: "template"` means the photo's hair is never traced; the template draws it. `kits` limits
the template to its style. `fit` is the hand tuning the `/lab` page copies out.
