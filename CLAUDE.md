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
    (app)/                  /create, /studio/[artworkId], /send/[artworkId], /my-gifts (placeholders)
    g/[slug]/               Public gift page (placeholder, noindex)
    api/health              Liveness probe
    api/cron/cleanup-drafts Daily cron: deletes stale drafts + their storage objects
    auth/callback           OAuth / identity-linking code exchange
    manifest.ts             PWA manifest
  components/ui/            shadcn primitives
  components/site/          App-specific components
  lib/
    env/                    schema.ts (Zod), server.ts (server-only), client.ts (NEXT_PUBLIC_ only)
    supabase/               client, server, admin (service role, server-only), proxy, link-identity, generated types
    validation/             Shared Zod schemas
    analytics/              PostHog client + server-side events mirror
    payments/               price.ts (server-only, the ONLY place the price lives)
    cleanup/  cron/         Stale-draft cleanup logic + cron auth
    rekha/  canvas/         Placeholders for later phases
supabase/
  migrations/               0001 schema, 0002 RLS, 0003 storage, 0004 cleanup functions
  seed.sql                  Art styles (personas intentionally empty)
  tests/                    pgTAP: rls, storage, cleanup
public/                     sw.js (offline fallback only), offline.html, icons/
e2e/  tests/unit/  scripts/check-client-secrets.mjs
```

## Commands

| Command                                            | What it does                                                         |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| `pnpm dev`                                         | Dev server on :3000 (needs `.env.local`)                             |
| `pnpm typecheck` / `pnpm lint` / `pnpm format`     | Types, ESLint, Prettier                                              |
| `pnpm test`                                        | Vitest unit tests                                                    |
| `pnpm build`                                       | Production build (fails fast on bad env)                             |
| `pnpm check:secrets`                               | Scans `.next/static` for secret names/values (run after build)       |
| `pnpm e2e`                                         | Playwright on Pixel 7 + iPhone 14 (starts `pnpm start`; build first) |
| `pnpm db:start` / `pnpm db:reset` / `pnpm db:test` | Local Supabase, re-apply migrations + seed, pgTAP RLS tests          |
| `pnpm db:types`                                    | Regenerate `src/lib/supabase/database.types.ts`                      |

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
5. Photos never leave the device. There is no photos bucket and no photo bytes column. Do not add one.
6. Clients cannot write gift `status`, `paid_at`, `share_slug` or `open_count` (column grants). Keep it that way.
7. Storage paths always start with `{auth.uid()}/`.
8. CI fails if a secret name or value appears in client JS (`pnpm check:secrets`).

## Phase log

<!-- Newest first. One entry per phase: date, what shipped, decisions, follow-ups. -->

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
