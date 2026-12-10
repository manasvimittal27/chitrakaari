-- =============================================================================
-- 0001 Foundation schema
-- Conventions: uuid PKs (gen_random_uuid), created_at/updated_at timestamptz with
-- a shared trigger, snake_case, Postgres enums for statuses.
-- Privacy: no table stores image bytes or photo files. `photos` is metadata only.
-- =============================================================================

-- ---------- Enums ------------------------------------------------------------
create type public.consent_kind as enum ('terms', 'privacy', 'photo_permission', 'whatsapp_optin', 'marketing');
create type public.persona_category as enum ('couple', 'family', 'fun');
create type public.artwork_status as enum ('draft', 'outline_pending', 'outline_ready', 'painting', 'completed');
create type public.gift_status as enum ('draft', 'awaiting_payment', 'paid', 'sent', 'opened', 'revoked');
create type public.payment_status as enum ('created', 'authorized', 'captured', 'failed', 'refunded');
create type public.report_status as enum ('open', 'actioned', 'dismissed');

-- ---------- Shared trigger: updated_at --------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------- profiles ---------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  is_adult_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Every auth user (anonymous included) gets a profile row automatically.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- consents ---------------------------------------------------------
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind public.consent_kind not null,
  version text not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  user_agent text check (char_length(user_agent) <= 512),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (revoked_at is null or revoked_at >= granted_at)
);

-- ---------- art_styles -------------------------------------------------------
create table public.art_styles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  region text not null,
  description text not null default '',
  palette jsonb not null default '[]'::jsonb check (jsonb_typeof(palette) = 'array'),
  tools jsonb not null default '[]'::jsonb check (jsonb_typeof(tools) = 'array'),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- personas ---------------------------------------------------------
create table public.personas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  category public.persona_category not null,
  template_path text not null,
  face_slot jsonb not null check (face_slot ?& array['x', 'y', 'w', 'h', 'rotation']),
  compatible_style_slugs text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- photos (METADATA ONLY: the image never leaves the device) --------
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  face_box jsonb,
  quality jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.photos is
  'Metadata about a photo processed on the user''s device. The image itself is never uploaded or stored.';

-- ---------- artworks ---------------------------------------------------------
create table public.artworks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  photo_id uuid references public.photos (id) on delete set null,
  style_id uuid references public.art_styles (id) on delete restrict,
  persona_id uuid references public.personas (id) on delete set null,
  subject_name text check (char_length(subject_name) <= 80),
  relationship text check (char_length(relationship) <= 40),
  -- Storage object paths. outline/regions -> bucket "outlines"; stroke_log/preview/final -> bucket "artworks".
  outline_path text,
  regions_path text,
  stroke_log_path text,
  preview_path text,
  final_path text,
  status public.artwork_status not null default 'draft',
  paint_seconds integer not null default 0 check (paint_seconds >= 0),
  stroke_count integer not null default 0 check (stroke_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- outline_runs (telemetry only, never images) ----------------------
create table public.outline_runs (
  id uuid primary key default gen_random_uuid(),
  artwork_id uuid not null references public.artworks (id) on delete cascade,
  engine text not null default 'rekha',
  engine_version text not null,
  style_slug text not null,
  persona_slug text,
  caricature_factor numeric(4, 3) check (caricature_factor between 0 and 1),
  duration_ms integer check (duration_ms >= 0),
  device_class text,
  accepted boolean,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- gifts ------------------------------------------------------------
create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  artwork_id uuid not null unique references public.artworks (id) on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sender_name text not null check (char_length(sender_name) between 1 and 80),
  recipient_name text not null check (char_length(recipient_name) between 1 and 80),
  message text check (char_length(message) <= 500),
  voice_note_path text,
  -- Assigned server-side when the gift is paid. Unguessable, used in /g/[slug].
  share_slug text unique check (share_slug ~ '^[A-Za-z0-9_-]{10,64}$'),
  status public.gift_status not null default 'draft',
  paid_at timestamptz,
  first_opened_at timestamptz,
  open_count integer not null default 0 check (open_count >= 0),
  reply_to_gift_id uuid references public.gifts (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- payments (service role writes only; Razorpay webhook is source of truth)
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  -- set null, not cascade: payment records are kept for accounting even if a gift or user is deleted.
  gift_id uuid references public.gifts (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null,
  provider text not null default 'razorpay',
  provider_order_id text not null unique,
  provider_payment_id text unique,
  amount_paise integer not null check (amount_paise = 1900),
  currency text not null default 'INR' check (currency = 'INR'),
  status public.payment_status not null default 'created',
  raw_event jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- webhook_events (idempotency) -------------------------------------
create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  received_at timestamptz not null default now(),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, event_id)
);

-- ---------- events (server-side analytics mirror) ----------------------------
create table public.events (
  id bigserial primary key,
  user_id uuid references auth.users (id) on delete set null,
  anon_id text,
  name text not null check (name ~ '^[a-z0-9_.:-]{1,64}$'),
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- reports ----------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  gift_id uuid not null references public.gifts (id) on delete cascade,
  reporter_id uuid default auth.uid() references auth.users (id) on delete set null,
  reason text not null check (char_length(reason) between 1 and 64),
  details text check (char_length(details) <= 2000),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- updated_at triggers on every table -------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'consents', 'art_styles', 'personas', 'photos', 'artworks', 'outline_runs',
    'gifts', 'payments', 'webhook_events', 'events', 'reports'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t
    );
  end loop;
end;
$$;

-- ---------- Indexes: every foreign key + lookups -----------------------------
create index consents_user_id_idx on public.consents (user_id);
create index photos_user_id_idx on public.photos (user_id);
create index artworks_user_id_idx on public.artworks (user_id);
create index artworks_photo_id_idx on public.artworks (photo_id);
create index artworks_style_id_idx on public.artworks (style_id);
create index artworks_persona_id_idx on public.artworks (persona_id);
create index outline_runs_artwork_id_idx on public.outline_runs (artwork_id);
-- gifts.artwork_id is covered by its unique constraint.
create index gifts_sender_id_idx on public.gifts (sender_id);
create index gifts_reply_to_gift_id_idx on public.gifts (reply_to_gift_id);
create index gifts_share_slug_idx on public.gifts (share_slug); -- explicit, alongside the unique constraint
create index payments_gift_id_idx on public.payments (gift_id);
create index payments_user_id_idx on public.payments (user_id);
create index payments_provider_order_id_idx on public.payments (provider_order_id);
create index events_user_id_idx on public.events (user_id);
create index events_name_created_at_idx on public.events (name, created_at);
create index reports_gift_id_idx on public.reports (gift_id);
create index reports_reporter_id_idx on public.reports (reporter_id);
-- Cleanup job: stale unfinished artworks.
create index artworks_stale_drafts_idx on public.artworks (updated_at) where status <> 'completed';
