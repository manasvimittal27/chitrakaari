# Chitrakaari

Paint a folk-art portrait of someone you love and send it as a gift.
A mobile-first PWA built with Next.js 16, Supabase and Tailwind. See [CLAUDE.md](./CLAUDE.md) for the architecture, conventions and security rules.

## Prerequisites

- Node.js 22+ and pnpm 10 (`corepack enable`)
- Docker (for the local Supabase stack)

## Local setup

```bash
pnpm install
pnpm db:start                 # starts Postgres, Auth, Storage, REST in Docker; applies migrations + seed
cp .env.example .env.local    # then fill it in (next step)
pnpm supabase status -o env   # copy API_URL, PUBLISHABLE_KEY and SERVICE_ROLE_KEY from here
```

In `.env.local` set:

| Variable                        | Local value                       |
| ------------------------------- | --------------------------------- |
| `NEXT_PUBLIC_SITE_URL`          | `http://localhost:3000`           |
| `NEXT_PUBLIC_SUPABASE_URL`      | `API_URL` from `supabase status`  |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `PUBLISHABLE_KEY` (or `ANON_KEY`) |
| `SUPABASE_SERVICE_ROLE_KEY`     | `SERVICE_ROLE_KEY`                |
| `CRON_SECRET`                   | `openssl rand -hex 32`            |

Everything else is optional in Phase 0. Then:

```bash
pnpm dev                      # http://localhost:3000
```

## Checks

```bash
pnpm typecheck && pnpm lint && pnpm test      # fast checks
pnpm db:reset && pnpm db:test                 # migrations + seed + pgTAP RLS tests
pnpm build && pnpm check:secrets              # production build + client secret scan
pnpm exec playwright install chromium webkit  # once
pnpm e2e                                      # Pixel 7 + iPhone 14
```

CI (`.github/workflows/ci.yml`) runs all of the above on every pull request.

## Trying the cleanup cron locally

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/cleanup-drafts
```

## Deploying

Production is Vercel (`main`), with a preview deployment for every pull request. Environment variables are documented in [.env.example](./.env.example). The cron schedule is in [vercel.json](./vercel.json) (daily at 03:00 IST).
