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
