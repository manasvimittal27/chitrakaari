# Chitrakaari — guide for Claude and humans

@AGENTS.md

## Product

Chitrakaari is a mobile-first PWA. A person picks a photo of someone they love (processed **only on their phone, never uploaded**), gets an outline drawn by our on-device engine **Rekha** in an Indian folk-art style (Madhubani, Warli, Pattachitra), paints it themselves in a calm digital studio, and sends it as a gift over WhatsApp for a fixed **₹19 per portrait**. The recipient opens the gift as a web link with no install.

Roadmap: Phase 0 foundation → 1 photo intake → 2 Rekha engine → 3 studio canvas → 4 payments and sending → 5 gift opening → 6 launch.

## Stack

- Next.js 16 (App Router, `proxy.ts`, Cache Components, Partial Prefetching), React 19, TypeScript strict, pnpm
- Tailwind CSS v4 + shadcn/ui (new-york, Radix), lucide-react; fonts: Mukta (UI) + Tiro Devanagari Hindi (display) via `next/font`
- Supabase (Postgres, Auth with anonymous sign-in, Storage, RLS), region Mumbai (ap-south-1); `@supabase/ssr`
- Zod at every boundary
- Vitest (unit), Playwright (Pixel 7 + iPhone 14), pgTAP via `supabase test db`
- ESLint + Prettier, Husky + lint-staged; GitHub Actions; Vercel (region `bom1`)
- Sentry (`@sentry/nextjs`) and PostHog (`posthog-js`), both off unless their env var is set

## Folder map

```
src/
  proxy.ts                  Session refresh + anonymous sign-in on every page request
  instrumentation*.ts       Sentry (server/client) and PostHog, lazy and env-gated
  app/
    (marketing)/            Landing, /terms, /privacy, /refunds, /contact (TODO-LEGAL text)
    (app)/                  /create (?who=self|loved; intake flow, consents stay on the device), /create/[artworkId]/style
                            (redirects to the only offered style; else style cards + Story),
                            /outline/[artworkId] (?style=&persona=: Rekha review, sliders, template grid, Eyes toggle),
                            /studio/[artworkId] (painting), /finish/[artworkId] (preview, time-lapse, Download PNG, gift button),
                            /send/[artworkId] (compose → account → safety → pay → share; send/actions.ts),
                            /my-gifts (status chips + withdraw)
    admin/                  Index; kits/ and personas/ (versions, drafts, publish, hide, on-device preview), audit/
    lab/                    Dev-only tuning lab (404 unless `next dev` or LAB_ENABLED=1); lab/fixtures serves /fixtures
    admin/likeness/         Likeness study tool (ADMIN_EMAILS allowlist; actions.ts re-checks every call)
    admin/payments/         Admin full refunds via Razorpay (requireAdmin)
    likeness/t/[token]/     Public 4-choice likeness question (no account, noindex, rate limited)
    g/[slug]/               Public gift reveal (service role, safe fields only, noindex; proxy gives real 404s)
    api/health              Liveness probe
    api/admin/content       Admin draft save (multipart: JSON + asset files; requireAdmin)
    api/kit-files/          Files of admin-made kit/persona versions, compiled kits and templates by version
    api/cron/cleanup-drafts Daily cron: deletes stale drafts + their storage objects
    api/cron/reconcile-payments  Called every 15 min by Supabase pg_cron (CRON_SECRET bearer)
    api/webhooks/razorpay   Raw-body HMAC check, dedupe, apply_payment_event (the only path to "paid")
    api/payments/verify     Checkout signature check only (optimistic UI, never marks paid)
    api/gifts/[giftId]/     status (poll) and safety-check (nsfwjs on final.png)
    api/g/[slug]/           assets (10-min signed URLs), open (bot-filtered count), report
    api/og/[slug]           1200×630 pixelated teaser for WhatsApp previews
    auth/callback           OAuth / identity-linking code exchange
    manifest.ts             PWA manifest
  components/ui/            shadcn primitives
  components/site/          App-specific components
  components/send/          Send flow steps (compose, account, pay, share, voice note)
  components/gift/          Gift reveal + replay assets hook + report dialog
  components/outline/       Outline review, labelled slider, persona (template) grid, Eyes toggle
  components/finish/        Finish view + replay player (time-lapse of the stroke log)
  components/lab/           Tuning lab (fixtures × sliders, copy settings as JSON)
  components/studio/        Studio shell, controller.ts (all per-pointer work, outside React), toolbar.ts (tools from the
                            kit), supplies and More sheets
  components/style/         Style picker (cards, Story sheet)
  content/kits/<slug>/      kit.json + assets/ (artisan SVGs; placeholders today). zz-test is the hidden test kit
  content/personas/<slug>/  persona.json + assets/default.svg, warli.svg
  components/admin/ likeness/  Likeness admin tools and the respondent question
  lib/
    env/                    client-schema.ts (browser half), schema.ts (server schema), server.ts (server-only),
                            client.ts (NEXT_PUBLIC_ only). Client code must never import schema.ts at runtime.
    supabase/               client, server, admin (service role, server-only), proxy, link-identity, generated types
    validation/             Shared Zod schemas
    analytics/              PostHog client + server-side events mirror
    payments/               price.ts (server-only, the ONLY place the price lives), razorpay.ts (fetch client),
                            signature.ts, webhook.ts, orders.ts, reconcile.ts, follow-up.ts, checkout-client.ts
    gifts/                  public.ts (gift-page contract), og.tsx, whatsapp.ts, open-filter.ts, replay-timing.ts,
                            proxy-gate.ts, reply-store.ts
    safety/                 SafetyChecker interface + nsfwjs checker
    security/csp.ts         CSP for /send (Razorpay hosts only) and /g (no third parties)
    whatsapp/cloud.ts       WhatsApp Cloud API stub (off; senders who opted in only)
    cleanup/  cron/         Stale-draft cleanup logic + cron auth
    rekha/intake/           On-device photo intake: worker.ts (all pixel work), client.ts (main thread), skin-tone.ts,
                            draft.ts (artwork draft payload, sent only at Send),
                            quality.ts, safety.ts, mask.ts, jpeg.ts, image.ts, store.ts (IndexedDB),
                            vision.ts (MediaPipe loader), models.manifest.json (pinned model files)
    rate-limit.ts           Postgres-backed fixed-window limiter (service role)
    kits/                   offered.ts (OFFERED_STYLES: what the app shows), schema.ts (KitFileSchema), compile.ts, compiled.ts (StyleKit), persona.ts (schema, templates),
                            label.ts ("<Style>-inspired" + credit), svg/ (restricted SVG parser), server.ts (published
                            versions, audit), admin.ts (drafts, publish)
    rekha/                  Outline engine (pure TS, worker): landmarks/ (normalise, mean face, caricature),
                            silhouette/ (marching squares, RDP, Chaikin), features/ (stamps, hair, warli), style/ (renderers),
                            persona/ (slot fit + composition), math/tps.ts, kits/ (registry from generated/),
                            raster/ (scanline, region map), detail/ (XDoG), svg/, worker/ (outline worker),
                            engine.ts, store.ts (IndexedDB), upload.ts, fallback.ts (interface only)
    canvas/                 Studio: log/ (stroke log v1–v3 codec, gzip, history), render/ (pure-TS paint surface,
                            fill, brush, erase, materials.ts (pencil, wash, gold), hatch.ts, Painter with undo patches,
                            renderStrokeLog), worker/ (paint worker), finish.ts (final.png + preview.jpg, signature),
                            finished.ts (finished painting in IndexedDB), suggestions.ts (colour chips), save.ts
                            (stroke-log upload at Send), store.ts, paper.ts
    send/prepare.ts         The only upload path before Send: draft row, outline, stroke log, final (gifting flag on)
    colour/lab.ts           sRGB ↔ Lab (D65)
    lab/                    Tuning lab gate, fixture reader (server-only), slider settings ↔ kit.json/persona.json
    likeness/               Study logic: shape signature, lookalikes, factor balancing, gate, admin guard
  messages/en.ts            Every user-facing string (Hindi mirrors this shape in Phase 5)
supabase/
  migrations/               0001 schema, 0002 RLS, 0003 storage, 0004 cleanup functions, 0005 intake + rate limit,
                            0006 phase 2 (outline_runs checks, classic style, artwork checks, likeness tables),
                            0007 phase 4 (gift/payment state machine, apply_payment_event, moderation, pg_cron),
                            0008 phase 3 kits (kit/persona versions, admin_audit_log, kits bucket),
                            0009 Kamalini (personas.hair allows 'template')
  seed.sql                  Art styles (personas intentionally empty)
  tests/                    pgTAP: rls, storage, cleanup, intake, phase2, phase3, phase4
public/                     sw.js (offline fallback + model/asset cache), offline.html, icons/,
                            models/ (generated by `pnpm models`, gitignored)
models/                     Model files we derive ourselves (fp16 segmenter), see scripts/models/README.md
fixtures/                   Tuning lab photos (gitignored except README; never commit a photo, the repo is public)
docs/                       template-format.md (artist SVG spec), kit-authoring.md, artisan-assets.md
e2e/  tests/unit/  scripts/check-client-secrets.mjs
```

## Commands

| Command                                            | What it does                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| `pnpm dev`                                         | Dev server on :3000 (needs `.env.local`)                               |
| `pnpm typecheck` / `pnpm lint` / `pnpm format`     | Types, ESLint, Prettier                                                |
| `pnpm test`                                        | Vitest unit tests                                                      |
| `pnpm build`                                       | Fetch/verify models, then production build (fails fast on bad env)     |
| `pnpm kits`                                        | Validate + compile kits and personas (run by dev/build/test/typecheck) |
| `pnpm kits:sync`                                   | Publish repo kits/personas to the database (service role env)          |
| `pnpm kits:placeholders`                           | Regenerate the placeholder artwork (never over real drawings)          |
| `pnpm models`                                      | Put verified model files in `public/models/v1` (sha256-pinned)         |
| `pnpm check:secrets`                               | Scans `.next/static` for secret names/values (run after build)         |
| `pnpm e2e`                                         | Playwright on Pixel 7 + iPhone 14 (starts `pnpm start`; build first)   |
| `pnpm db:start` / `pnpm db:reset` / `pnpm db:test` | Local Supabase, re-apply migrations + seed, pgTAP RLS tests            |
| `pnpm db:types`                                    | Regenerate `src/lib/supabase/database.types.ts`                        |

New migration: `pnpm supabase migration new <name>`, then `pnpm db:reset && pnpm db:test && pnpm db:types`.

## Conventions

- **No `any`** (lint error). Prefer `unknown` + Zod.
- **Zod at every boundary**: env, route params, forms, API input, webhook payloads.
- **Mobile-first at 360px width.** Design for a budget Android phone first; no horizontal scroll at 360px.
- **WCAG AA**: 4.5:1 text contrast, visible focus rings, 44px touch targets, labelled controls, `lang="hi"` on Hindi text.
- **Small components**: one job each; push logic into `src/lib` as pure, unit-tested functions.
- Server-only modules start with `import "server-only"`.
- With Cache Components, anything reading cookies, headers or dynamic params sits behind `<Suspense>`.
- Conventional commits, small and logical.
- Read `node_modules/next/dist/docs/` before using a Next.js API you are unsure about (see AGENTS.md).

## Security rules (non-negotiable)

1. **The price lives only on the server** (`src/lib/payments/price.ts`, mirrored by the DB check `amount_paise = 1900`). Never accept an amount from the client.
2. **The Razorpay webhook is the source of truth for payment.** Never mark a gift paid from a client redirect; verify the signature, dedupe via `webhook_events`.
3. **RLS is always on**, on every table, including new ones. Every new table ships with policies and pgTAP tests.
4. **The service role is only used in server code** (`src/lib/supabase/admin.ts`, guarded by `server-only`). Never in a Client Component, never behind `NEXT_PUBLIC_`.
5. Photos never leave the device. There is no photos bucket and no photo bytes column. Do not add one. Server Actions are capped at 16 KB (`next.config.ts`) and `e2e/privacy.spec.ts` fails if any request carries image data. Never send images, landmarks, masks or names to analytics or Sentry (`src/lib/analytics/events.ts` is the allowlist).
6. Clients cannot write gift `status`, `paid_at`, `share_slug` or `open_count` (column grants). Keep it that way.
7. Storage paths always start with `{auth.uid()}/`.
8. CI fails if a secret name or value appears in client JS (`pnpm check:secrets`).

## Phase log

### Kamalini slice (2026-12-13)

One style, end to end, all on the phone until Send. Plan: Claude Doc "Kamalini slice: plan", approved with all five recommendations.

**Shipped:**

- **Kamalini**, a house style (`ownStyle`, label "Kamalini style by Chitrakaari", never "-inspired"): kit in `src/content/kits/kamalini/` (palette cream #F3E3C3, ink #151311, terracotta, ochre, sage, deep leaf, blush, gold; flower/lotus/leaf stamps; line patterns as `hatches`; `colourPlan` with 4–6 chips per region kind; `faceExtras`), and two original placeholder templates, `kamalini-dreaming` and `kamalini-lotus-pond` (template format v2, `docs/template-format.md`). `OFFERED_STYLES = ["kamalini"]` in `src/lib/kits/offered.ts`: the picker is skipped and old folk links open Kamalini; the other kits keep their versions and code.
- **Rekha:** template hair mode (the template draws the hair; the person's hair is not traced), eye-exact similarity fit with hand tuning (`persona.json fit`: offset, scale, rotation, neckBlend, warpRadius), Wendland RBF local warp of the template around chin and hairline, neck join to the jaw, closed "dreamy" eyes with lashes and brow lift, bindi, blush region. Gender is never guessed; both templates are offered to everyone.
- **Flow:** landing hero "See yourself as art. Paint it, keep it, gift it." with "Paint yourself" / "Paint someone you love" (`/create?who=`); photo guide (JPEG, PNG, WebP, HEIC up to 15 MB); consents "This is me, or I have this person's permission" + "I am 18 or older"; outline with template picker, Likeness boost, Eyes toggle, Use this; studio; `/finish` (preview, "Watch it come alive" 12–18 s time-lapse, Download PNG, "Send as a gift (₹19)" which says coming soon unless `NEXT_PUBLIC_GIFTING_ENABLED=true`).
- **Device only until Send:** the consent step, "Use this" and the studio no longer call the server. Intake, outline, stroke log and the finished painting (`chitrakaari-finish`) live in IndexedDB. With gifting on, Send runs `prepareSend` (draft row with consents, outline files, stroke log, final.png + preview.jpg) and then `/send`. The whole-flow e2e asserts zero requests to our server between photo and Finish.
- **Studio:** toolbar from the kit (Fill, Soft brush, Wash, Line pattern, Stamp, Eraser) + More (Pencil and the other brushes, eyedropper, gold shimmer, sound, size, softness, Stay inside on by default). Colour row: named swatches, then suggestion chips after a fill (from `colourPlan` per region kind), then recent colours and the picker in Supplies. No colour-everything button.
- **Skin tone** (`skin-tone.ts`): median in Lab over face-skin mask pixels, L trimmed to 15–85%; chips "Your tone" first, then 2 deeper and 2 lighter. "Your tone" is corrected so its L never exceeds the measured L (never lighter by default). Kept only in IndexedDB.
- **Stroke log v3:** stroke `material` (paint, wash, gold) and `opacity`, fill material gold, `pencil` texture, `hatch` command. v1/v2 decode unchanged. Materials are integer maths, so replay is pixel-identical.
- **Export:** 2048×2560 PNG signed "Kamalini, painted by <name>" with the credit line "Kamalini style by Chitrakaari"; file name `kamalini-painted-by-<name>.png`.
- **Tuning lab** `/lab` (dev only): every photo in `/fixtures` runs the real face check and Rekha in the browser; sliders for likeness, eyes, template, line weight/taper/tip/wobble, per-feature weights, face extras and template fit; "Copy settings as JSON" gives blocks in kit.json / persona.json shape.
- Analytics: `outline_eyes_changed`, `replay_watched`, `painting_downloaded`; `tool_used` gains `hatch`.

**Measured** (Pixel 7 emulation, 4× CPU throttle, production build, 4-core cloud container, Supabase unreachable): outline visible 1.3–1.5 s after navigation (prepare 38–46 ms, first render 74–99 ms, first draw 200–290 ms after mount). Unthrottled first render 225–435 ms. Lighthouse not run this time.

**Verified locally:** 527 unit tests (face-check rules, curve fitting, boost clamp, anchors within 1 px, one region per pixel for both templates, stroke-log v3 round trip, renderer determinism incl. materials, skin tone never lighter, suggestions, signature, lab settings), typecheck, lint, build, `check:secrets`. e2e on Pixel 7: studio.spec (photo fixture → outline → fill 5 regions with suggested colours → brush → stamp → undo ×2 → reload restores → finish → download, with the zero-request check), kits.spec (4 Kamalini 360 px baselines), create, privacy, routes (lab is 404 in production), offline. iPhone 14, gift.spec and admin-kits.spec need WebKit or Supabase and run in CI.

**Decisions:**

- `OFFERED_STYLES` config instead of hiding the other kits (keeps their DB versions and admin tools).
- The gift flow stays intact behind `NEXT_PUBLIC_GIFTING_ENABLED` (CI sets it to true so gift.spec still runs).
- Commit ca837cc (outline) also deletes `remote.ts`, so it only builds together with the next commit.
- Migration 0009 widens `personas_hair_check` to allow `template` so `pnpm kits:sync` can publish the Kamalini templates; no new table or column.
- The lab renders on the main thread (dev only) with `withOverrides` on a prepared face, so a slider never re-runs intake.

**Follow-ups:** commission the two real Kamalini templates to `docs/template-format.md`; the Dreaming hand is a rough placeholder; tune line weights and fit on real fixtures in `/lab`; measure on a real mid-range Android and run Lighthouse on the Vercel preview; iPhone 14 run in CI.

### Phase 3: Art forms and personas (2026-12-11)

**Shipped:**

- **Data-driven kits** in `src/content/kits/<slug>/kit.json` + `assets/`, validated by `KitFileSchema` and a restricted SVG parser at `pnpm kits` (a broken kit fails dev, build, test and typecheck). Compiled to `src/lib/rekha/kits/generated/registry.json` (bundled, gitignored) and content-hashed files in `public/kits/` (gitignored). Launch kits: **Madhubani** (double line, large almond eye, bold brow, fish/peacock/lotus, fine nib), **Warli** (geometric figure, rice-white on red ochre, dry bamboo brush, triangle-figure and tarpa stamps), **Pattachitra** (elongated eye, strong outer line, floral border, jewellery stamps). Classic is the hidden house style (Phase 2 output pinned byte-for-byte). `zz-test` is a hidden fourth kit that proves a kit needs no code.
- **Rekha grammar:** feature stamps warped onto landmarks with a thin-plate spline (anchors land within 1 px; a fold guard smooths with a λ ladder), double line, wobble seed, hair styles (parallel lines, braid, dots, solid ink), the Warli figure (circle head, triangle torso, the person's own hair), kit borders with a clipping window.
- **Studio:** stamp tool `{t:'stamp', motifId, x, y, s, r, color}`, pattern brush `{t:'pattern', patternId, pts, spacing, color}`, dry-bamboo and kalam (ink flow) textures; tools per kit (`enabledTools`). **Stroke log v2** embeds the motif/pattern geometry it uses (`defs`) so the gift replay never needs the kit; v1 logs decode unchanged (pixel-identical fixture test).
- **Personas** (`src/content/personas/<slug>/`): template SVG with a 4-anchor face slot (eyes, chin, hairline), regions and a `hairmask`; default + Warli variant. Fitting is a weighted similarity (eyes 2, chin 1.5, hairline 0.5) clamped to ±12° and 0.8–1.25 × the eye-distance ratio; the head is drawn with the kit grammar, hair is cut by the hair mask, person lines under headwear are cut, template lines go through the same renderer with the face's line spec ("one drawing"). In a bordered kit the template is fitted into the window. 8 placeholder personas (4 couple, 2 family, 2 fun); couples fit one face and draw the partner. A religious-word guard and an author attestation are enforced at build.
- **Picker:** style cards (sample, "-inspired" name, region, Story sheet with palette), outline with `?style=&persona=`, the kit's own ground behind the preview, a scene grid filtered by the Phase 1 relationship plus Portrait only, Try another style. Scene templates are warmed after the first render.
- **Labels:** the gift contract carries `style {slug, label, credit}`; the gift page, download file name, Web Share text, WhatsApp text and OG card say "<Style>-inspired" and credit the artist once `consentRecorded` is true.
- **Database + admin:** `kit_versions`, `persona_versions` (one published per item), append-only `admin_audit_log`, private `kits` bucket (`{uid}/kits|personas/…`), RLS on with no client access. `pnpm kits:sync` publishes repo content as `repo` versions. `/admin/kits`, `/admin/personas`: edit JSON, upload files, save a draft (compiled by the same code as the build), preview on the admin's device against the consented likeness photos stored there, publish, hide/show. Every admin action, including likeness and refunds, is audited (`/admin/audit`). The app reads published versions on the server and falls back to the bundle.
- Service worker v4: cache-first for `/kits`, `/personas` and `/api/kit-files` (immutable).
- Analytics: `style_viewed`, `style_selected`, `persona_selected {style, persona}`, `outline_accepted {style, persona, caricature, detail}`, `stamp_used`, `pattern_used`.

**Measured** (Pixel 7 emulation, 4× CPU throttle, production build, 4-core cloud container): outline visible 0.83–1.39 s after navigation across kits, with or without a scene (prepare 42–59 ms, render 15–52 ms); switching scene 0.26 s; "Use this" to studio URL 0.92–1.06 s. Node: render 18–84 ms, region map 266–426 ms.

**Verified locally:** 459 unit tests (kit schema and broken kits, build script exits 1, SVG parser, TPS exactness and 1 px anchors per kit/fixture/caricature, persona transform maths and clamps, region invariant for every kit × persona, template/face line spec equality, v1→v2 log, textures, labels), 150 pgTAP assertions (22 new), e2e on Pixel 7: 44/44 including `kits.spec` (picker → story → scene → studio tools, offline scene switch, six 360 px outline baselines) and `admin-kits.spec`. iPhone 14 runs in CI only; baselines are Chromium-only.

**Decisions:**

- Repo is the source; admin edits are DB versions validated by the same compiler; runtime = published DB versions over the bundle (decision card).
- Couples fit one face; the partner is drawn in the template (decision card).
- Kit assets are parsed into cubic subpaths at build; nothing parses SVG at runtime. The template line spec defaults to the face spec.
- Persona hairline = walk up from landmark 10 into the hair silhouette. The neck is not bent to the template's pose (templates draw upright necks).
- The detail layer is portrait-only (it traces the photo's clothes).
- Outline URL changes use `history.replaceState` (no server round trip, works offline).
- Admin drafts go through a route handler because Server Actions are capped at 16 KB.
- The `kits` bucket keeps the `{uid}/` path rule (the uploading admin's uid); repo files are referenced as `repo:/kits/...`.
- Visual baselines compare the outline SVG at a fixed 360 × 450 with a pinned artworkId (it seeds the wobble).
- The gift replay still takes brush presets from the bundled kit; a published admin edit that changes brushes would replay with the bundled presets.

**Follow-ups:** commission the 47 drawings in `docs/artisan-assets.md` and record artist consent; run the likeness study per kit (the study tool still renders Classic) and the 5-tester "name the art form" session; measure outline time on a real mid-range Android; run `pnpm kits:sync` against the Supabase Cloud project after deploy; consider embedding brush presets in the stroke log.

### Phase 4: Gift, payment and WhatsApp (2026-12-11)

**Shipped:**

- **Send** `/send/[artworkId]`: compose (recipient name, relationship, 500-char message, 3 suggestions in English and Hinglish, optional voice note behind `NEXT_PUBLIC_VOICE_NOTES_ENABLED`, max 30 s, webm/opus or mp4) → link account (Google `linkIdentity` or email OTP, one line on why) → server safety check (`SafetyChecker`, nsfwjs MobileNetV2 on final.png, blocks politely, decision stored in `moderation_decisions`) → pay → share (wa.me with an optional number checked by libphonenumber-js, default +91, never stored; Web Share and Copy). The first share click moves the gift to `sent`.
- **Payment** (Razorpay, TEST keys only; `RAZORPAY_KEY_ID` must start `rzp_test_`): `startPayment` creates or reuses the one open order for the gift (partial unique index), always for `GIFT_PRICE_PAISE`; notes carry gift_id and user_id. Standard Checkout loads only on `/send` with UPI first and no amount from the client. `/api/payments/verify` checks the checkout signature for an optimistic "confirming" state only. The **webhook** (`payment.captured`, `order.paid`, `payment.failed`, `refund.processed`) verifies HMAC over the raw body in constant time, dedupes on `webhook_events (provider, event_id)` and calls `apply_payment_event()`, which records and applies in one transaction. It is the only path to `paid` (a `gifts_guard` trigger refuses `paid` without a captured payment). A second capture on the same gift is refunded automatically. Every 15 minutes Supabase pg_cron calls `/api/cron/reconcile-payments`, which re-reads orders open for 10 min to 7 days from Razorpay and replays them through the same function with deterministic event ids. Admin full refunds at `/admin/payments`; a refund revokes the gift unless another captured payment covers it.
- **Gift states:** draft → awaiting_payment → paid → sent → opened; paid/sent/opened → revoked (Withdraw on `/my-gifts`). Content is locked after payment. Payment ranks: created < failed < authorized < captured < refunded (no going back).
- **Gift page** `/g/[slug]`: server-rendered with the service role and a strict Zod contract (`publicGiftSchema`: live | withdrawn). Sealed envelope → stroke-by-stroke time-lapse in a worker (the studio renderer, compressed to 12–18 s, skipped on reduced motion, slow load or error) with the line art on top → message, voice note, final painting → Download, Share, "Paint them back" (`/create?reply=&for=`; `reply_to_gift_id` is set when that new gift is paid), Report. Signed URLs last 10 minutes and refresh. Opens are counted once per visitor and never for link-preview bots. Rate limited by hashed IP. OG image 1200×630 pixelated teaser, < 300 KB, stored in the `og` bucket after payment.
- WhatsApp Cloud API stub (`WHATSAPP_CLOUD_ENABLED=false`), only for senders with the `whatsapp_optin` consent. Refund policy text updated.
- Analytics: client `gift_composed{message_length}`, `account_linked`, `payment_checkout_opened`, `payment_dismissed`, `payment_confirming`, `gift_shared{channel}`, `gift_opened`, `reveal_completed`, `gift_downloaded`, `paint_back_clicked`; server-side payment success and failure events. No names, messages, numbers or slugs.

**Razorpay dashboard (Test mode):** Settings → Webhooks → URL `https://<domain>/api/webhooks/razorpay`, events `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, secret = `RAZORPAY_WEBHOOK_SECRET`. Settings → Payment capture → automatic. Supabase Vault secrets `reconcile_payments_url` (`https://<domain>/api/cron/reconcile-payments`) and `cron_secret` (= `CRON_SECRET`); the migration schedules `reconcile-payments` when pg_cron and pg_net exist.

**New env:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (payments are off until all three are set), `RAZORPAY_API_BASE` (tests only), `SAFETY_BLOCK_THRESHOLD` (default 0.7), `WHATSAPP_CLOUD_ENABLED`, `NEXT_PUBLIC_VOICE_NOTES_ENABLED`. IP hashes are salted with `CRON_SECRET`.

**Measured** (Pixel 7 emulation, 4× CPU throttle, production build, 4-core cloud container): gift page first paint 0.49 s and envelope ready 1.08 s on 4G (9 Mbps, 60 ms); 0.91 s / 4.1 s on slow 4G (1.6 Mbps, 150 ms); about 680 KB transferred. Safety check about 4.7 s cold (model load) and 1.2 s warm on the pure-JS tfjs backend.

**Verified locally (real local Supabase via Docker this time):** 308 unit tests (signatures, webhook outcomes, idempotent orders, reconciliation, IDOR, bot filter, WhatsApp URLs, replay timing, OG size, CSP, contract), 128 pgTAP assertions (46 new: state machine, grants, duplicate and out-of-order events, refunds, cron job), e2e on Pixel 7: 32/32 including `gift.spec` (pay with webhook → share → reveal → open counted; webhook dropped → reconciliation → paid; failed payment → retry) against a fake Razorpay on :4010. iPhone 14 runs in CI only. Not done: a real test purchase on the Vercel preview, a real WhatsApp preview, timing on a real phone.

**Decisions:**

- Client insert on `gifts` is revoked; drafts go through `create_gift_draft()` (definer, slug = 12 url-safe chars from `gen_random_bytes`). All payment writes go through `apply_payment_event()` (service role only).
- With Cache Components a page that streams cannot send a real 404 status, so `proxy.ts` checks the slug and rewrites unknown, draft and awaiting-payment gifts to a 404. Pages that read the session call `await connection()`.
- CSP uses host allowlists with `'unsafe-inline'` because nonces do not work with partial prerendering. CSP applies only on a document load, so the studio's Finish does a hard navigation to `/send`.
- Reconciliation runs on Supabase pg_cron (Vercel Hobby only allows daily crons).
- `finish.ts` now sets `artworks.stroke_log_path`; the gift page falls back to `strokes.json.gz` beside final.png for older rows.
- nsfwjs runs on the CPU backend in the Node runtime; results are cached by image sha256. It is a coarse filter; reports on the gift page are the second line.
- Added packages: libphonenumber-js, nsfwjs + @tensorflow/tfjs, sharp.

**Follow-ups:** a real test purchase on the Vercel preview with test keys and the webhook pointed at it; check the WhatsApp link preview on a real phone; measure the gift page and replay on a mid-range Android; switch to live keys only after KYC and legal text (Phase 6); Turnstile before launch.

### Phase 2: Rekha outline engine + painting studio (2026-12-10)

**Shipped:**

- **Rekha** (`src/lib/rekha`, pure TS in a Web Worker, deterministic, no network, no generative AI). Steps:
  normalise to a canonical face frame; caricature against a mean face with a displacement clamp; silhouettes from the mask (marching squares, largest component, RDP, Chaikin ×2, face blended with the landmark oval); features (eyes, irises, pupils, brows, nose, lips, ears) as Catmull-Rom → Bezier; style renderer interface with `classic` (one tapered line); optional XDoG detail layer; 2048×2560 region map in a fixed paint order with a unit-tested one-region-per-pixel invariant.
- **Outline page** `/outline/[artworkId]`: sliders "Likeness boost" (1.0–1.6) and "Detail" re-render the SVG live; "Use this" builds the region map and uploads outline.svg, outline.png, regions.png and regions.json to `outlines/{uid}/{artworkId}/` plus an `outline_runs` row. Offline accept keeps it in IndexedDB and the studio retries the upload. `OutlineFallbackProvider` is an interface only (`REKHA_FALLBACK_ENABLED=false`).
- **Studio** `/studio/[artworkId]` (lazy bundle): paper, paint, line and overlay layers; one CSS transform pans and zooms. Fill, brush (perfect-freehand, simulated pressure, soft edge, "Stay inside" on by default), eraser, eyedropper; two-finger pinch/pan via @use-gesture, wheel and buttons. Supplies sheet (kit palette, recent colours, HSL mixer, brush presets). Stroke log v1 (integer coords, delta-encoded, gzipped) with unlimited undo/redo. Autosave: IndexedDB on every command, Storage `artworks/{uid}/{artworkId}/strokes.json.gz` debounced 2 s, flushed on hide, keepalive on pagehide. "72% painted", 10 ms haptic on fill, ambient sound off by default. Finish: "Sign your painting" sheet → final.png (2048×2560) + preview.jpg (1080×1350) → artwork completed → `/send`.
- **Likeness study** `/admin/likeness` + public `/likeness/t/[token]` (see decisions D1, D3).
- Analytics: `outline_rendered{ms, device_class}`, `outline_slider_used`, `outline_accepted`, `studio_opened`, `first_stroke`, `tool_used`, `painting_completed{paint_seconds, stroke_count}`.

**Likeness tool setup:** set `ADMIN_EMAILS` (server env, comma list); the admin links Google or email to their account (anonymous accounts are never admins). At `/admin/likeness`: create a study → add each subject (code like S07, bands, consent details and three required statements, then the photo) → the photo is processed on that device, kept in its IndexedDB, and only SVG outlines at 1.0/1.15/1.3/1.45/1.6 are uploaded → "Create test links" (one per subject) → send links to people who know the subject → results show hit rate per factor with a Wilson 95% range and the gate (≥ 70% at 1.15 with ≥ 60 answers). "Compute mean face" downloads `mean-face.v1.json` to commit; "End study" deletes outline files and the device's photos and keeps consent records.

**Measured** (Pixel 7 emulation in a 4-core cloud container, production build; no real phone was available):

| Step                               | Time                                       |
| ---------------------------------- | ------------------------------------------ |
| Outline visible after navigation   | 1.03 s (prepare 41 ms, first render 19 ms) |
| Slider re-render                   | 10 ms (first detail render 147 ms)         |
| Region map + PNGs on "Use this"    | ~220 ms                                    |
| Studio ready after navigation      | 0.64 s (worker region lookup ~260 ms)      |
| Fill round trip                    | 14–35 ms                                   |
| Brush commit (1200 px soft stroke) | ~16 ms                                     |

**Verified locally:** 207 unit tests (incl. stroke-log round trip, renderer pixel-hash determinism, undo patches vs replay, fill-leak over 20 outlines), 82 pgTAP assertions on a Postgres 16 stand-in with Supabase stubs (the Supabase CLI images are blocked in the build sandbox), e2e on Pixel 7: outline → sliders → accept → fill 5 → brush → undo ×2 → reload → restored → finish, close-tab autosave, no network while drawing or painting, admin refusal, likeness link. The finish step, `create`/`privacy`/`landing` e2e and all iPhone 14 (WebKit) runs need Supabase or WebKit and run in CI or on a Mac.

**Decisions:**

- D1: likeness photos never leave the admin's device; only SVG outlines, shape signatures (8 ratios) and consent records reach the server.
- D2: mean face v0 is the MediaPipe canonical mesh (Apache-2.0); the study produces v1.
- D3: `ADMIN_EMAILS` + `requireAdmin()` in every admin page and Server Action; likeness tables have RLS on, no client grants, service role only. Non-admins get the not-found page.
- D5: sliders re-render the SVG only; the region map is built once on "Use this".
- D6: the authoritative paint layer is a pure-TS software rasteriser in the paint worker (identical pixels in Node, Chrome and WebKit); Canvas 2D only draws the live stroke preview on the overlay.
- D7: only perfect-freehand and @use-gesture/react were added; colour picker, sheets (Radix Dialog), ambient sound (Web Audio) and paper (seeded noise) are in-house.
- D9: the signature is optional, prefilled from `profiles.display_name` and saved back.
- D10: geometry runs in the canonical face frame and is mapped back to the person's crop; the picture is not rotated.
- Fills cover their region plus the line pixels nearest to it (two-pass chamfer ownership), under the line layer, so there is no white fringe and no leak.
- Undo keeps per-command pixel patches within 48 MB; older undos replay the log. Both give the same pixels.
- The paint canvas is created imperatively and transferred to the worker (OffscreenCanvas); browsers without it get dirty-rect pixels posted back.
- **Service worker v3:** worker scripts are re-wrapped in a fresh `Response`. A cached response kept the URL of the intake worker including its `#params` fragment, so the outline worker booted the intake chunks (Turbopack workers share one bootstrap script).
- `artworks` bucket also accepts `application/gzip` (stroke logs). New DB checks: completed artworks must have final and preview paths, and all paths start with the owner's uid.
- `/likeness/*` skips anonymous sign-in; respondents are deduped by a hashed random cookie id and rate limited per hashed IP.
- The env schema is split (`client-schema.ts`) because a shared studio/admin chunk pulled the server schema, and with it secret names, into client JS.

**Follow-ups:** measure outline and studio times on a real mid-range Android (target < 2 s outline); run the likeness study to the 70% gate and the 5-tester session; fill-leak check on real study photos; consider caching the region ownership map in IndexedDB if studio start is slow on low-end phones; sweep stale studio logs from IndexedDB with the intake TTL.

<!-- Newest first. One entry per phase: date, what shipped, decisions, follow-ups. -->

### Phase 1: Photo intake on the phone (2026-12-10)

**Shipped:** `/create` flow (who → photo → 4:5 framing with pinch/drag/zoom auto-centred on the face → two required consents → style picker placeholder at `/create/[artworkId]/style`). All pixel work runs in a Web Worker: HEIC → JPEG (heic2any lazy-loaded only when the browser cannot decode HEIC itself), EXIF orientation, metadata stripped (canvas re-raster + explicit JPEG segment strip), downscale to 1600 px, MediaPipe FaceLandmarker (IMAGE, 2 faces, 478 landmarks, GPU → CPU fallback) and the multi-class selfie segmenter (category mask at 512 px, RLE-encoded). Quality rules with friendly fixes (one face, face ≥ 18% width, yaw/pitch/roll ≤ 30° from landmarks, Laplacian-variance blur, darkness) and a conservative body-skin vs clothing safety check. Results (cleaned photo, landmarks, mask, crop) live in IndexedDB keyed by a client-generated artworkId; a reload resumes the step; entries expire after 7 days (`deleteIntake` is exported for Phase 4). `createArtworkDraft` Server Action (strict Zod, 16 KB body cap) calls `create_artwork_draft()` (SECURITY INVOKER: photo metadata + artwork + both consents in one transaction under RLS) after a Postgres-backed rate limit of 30 drafts/user/day. Service worker v2 caches models (cache-first, versioned), hashed assets and `/create`, so repeat visits work offline. Typed analytics events with an allowlist; Sentry drops console breadcrumbs and blob:/data: URLs.

**Models (first visit, served from our origin with `immutable` caching):** `vision_wasm_internal.wasm` 14.9 MB (4.2 MB gzip), `vision_wasm_internal.js` 0.34 MB, `face_landmarker.task` 3.8 MB (float16/1), `selfie_multiclass_256x256_fp16.tflite` 8.3 MB (ours, float16 weights). Total 27.3 MB raw, about 16 MB over the wire (the WASM gzips to 4.2 MB; the model files barely compress). Was 35.4 MB raw / ~23 MB before the fp16 conversion. The fp16 segmenter matches float32 masks at 100% (GPU) / 99.995% (CPU) of pixels and replaces the 16.4 MB original.

**Verified locally:** 129 unit tests, 59 pgTAP assertions (17 new), 23 e2e tests on Pixel 7 (Chromium) including the privacy test, reload restore, rejections (two faces, no face, blurry, dark, not an image), offline repeat visit and zero main-thread long tasks during intake. Warm intake 1.5 s in a 4-core cloud container with software WebGL (face ~0.15 s, segmentation the rest); first run ~8 s including model compile. iPhone 14 (WebKit) e2e runs in CI only (WebKit could not be installed in the build sandbox).

**Decisions:**

- Turbopack runs the worker as a classic worker, so MediaPipe uses the non-module WASM glue (`forVisionTasks(path, false)`).
- Model binaries are not in git: `scripts/fetch-models.mjs` copies them from `node_modules`, downloads from storage.googleapis.com, or copies from `models/`, and verifies sha256 + size against `models.manifest.json`. `pnpm build`/`pnpm dev` run it first.
- The artworkId is generated on the device so IndexedDB and the server share one key; a retried submit is idempotent (PK conflict → existing own row).
- New consent kind `age_18_plus`; consent version `2026-12-photo-v1` (`CONSENT_VERSION`). Photo metadata columns have size checks so they cannot carry blobs.
- `rate_limit_hits` has RLS on and deliberately no client policies; only `rate_limit_consume()` (service role) touches it. The limiter fails closed.
- Head pose is computed from landmark geometry in pixel space (eye line for roll, cheek depth for yaw, forehead–chin depth for pitch) rather than the transformation matrix, so it is unit-testable with synthetic faces.
- Safety thresholds (skin/clothing > 0.65 and body skin ≥ 20% of frame) are tuned to let sleeveless tops and sarees through; revisit with real data.
- "Too dark" suppresses "too blurry" (dark photos also score low on sharpness).

**Follow-ups:** measure intake on a real mid-range Android via the Vercel preview (target < 3 s warm) and record it here; consider a 256 px mask if Phase 2 does not need 512; head-turned e2e needs a licensed turned-head fixture (covered by unit tests today); tune safety thresholds on real photos; Hindi strings in Phase 5.

### Phase 0: Foundation (2026-12-10)

**Shipped:** Next.js 16.5 scaffold with strict TS, Tailwind v4 + shadcn/ui, Mukta + Tiro Devanagari Hindi; Zod env validation that fails the build; migrations for 12 tables with enums, `updated_at` triggers and FK indexes; RLS on every table plus column-level grants on `gifts`; storage buckets `outlines`, `artworks`, `voice-notes` (private) and `og` (public, unlistable), with no photos bucket; seeded art styles; anonymous sign-in in `proxy.ts` with Google/email linking helpers; marketing shell + TODO-LEGAL pages; app/gift placeholders; PWA manifest, icons and offline fallback; daily stale-draft cleanup cron; Sentry/PostHog gated by env; CI with typecheck, lint, unit, pgTAP, build, client secret scan and Playwright.

**Verified locally:** 38 unit tests, 42 pgTAP assertions, 12 e2e tests (Pixel 7), Lighthouse mobile on localhost: performance 100, accessibility 100. Cron verified end to end against local Supabase (deletes row + storage object, second run is a no-op).

**Decisions:**

- `middleware.ts` is `proxy.ts` in Next 16. Cache Components + Partial Prefetching left on (Next 16.5 defaults), so pages that read params stream; invalid ids render a soft 404.
- Anonymous users run as the `authenticated` role. Column grants stop clients writing gift `status`/`paid_at`/`share_slug`/`open_count`.
- Added `reports.reporter_id`; `webhook_events` is unique on `(provider, event_id)`; `payments.gift_id`/`user_id` are `on delete set null` so payment records survive deletions.
- Cleanup deletes artworks that are not `completed`, have no gift and were not updated for 30 days. Storage first, then rows; SQL re-checks every condition at delete time.
- Proxy skips anonymous sign-in for bots and link unfurlers (WhatsApp, Facebook, Telegram, Google) and for prefetches.
- Env: `src/lib/env/{schema,server,client}.ts` instead of a single `env.ts` (client and server halves must be separate modules). Razorpay vars optional until Phase 4. Added optional `NEXT_PUBLIC_SENTRY_DSN` and `NEXT_PUBLIC_POSTHOG_HOST`. `SKIP_ENV_VALIDATION=1` is used only by `pnpm typecheck` for `next typegen`.
- shadcn components were written from the registry source by hand because `ui.shadcn.com` was blocked in the build sandbox; `components.json` is in place so `pnpm dlx shadcn add` works normally.
- Sentry runs without `withSentryConfig` (no source-map upload yet) and with all PII collection off.

**Follow-ups:** real contact email and legal text; Supabase Cloud project in ap-south-1 with anonymous sign-ins + manual linking enabled; Vercel env vars; Lighthouse on the Vercel preview; bump Next.js to the 16.5.x security release due 2026-12-15; CAPTCHA (Turnstile) on anonymous sign-in before launch.
