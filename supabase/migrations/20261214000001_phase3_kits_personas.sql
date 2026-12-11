-- Phase 3: style kits and personas as versioned data, the admin audit log, and the kits bucket.
--
-- The repo (src/content/kits, src/content/personas) is the source of truth for launch content and
-- is published here by `pnpm kits:sync` (source 'repo'). Admin edits create new versions
-- (source 'admin') validated by the same compiler. Clients never read these tables: the app
-- serves published versions through the server (service role) and falls back to the kits
-- bundled into the app offline.

-- ---------- personas: Phase 3 shape ----------------------------------------------------------
-- The Phase 0 face slot was a box; Phase 3 slots are four anchors (eyes, chin, hairline).
alter table public.personas drop constraint if exists personas_face_slot_check;
alter table public.personas
  add constraint personas_face_slot_check
    check (face_slot ?& array['eyeL', 'eyeR', 'chin', 'hairline']),
  add column description text not null default '' check (char_length(description) <= 140),
  add column relationships text[] not null default '{}'
    check (relationships <@ array['partner', 'parent', 'grandparent', 'sibling', 'friend', 'myself']),
  add column hair text not null default 'full' check (hair in ('full', 'under-headwear', 'none')),
  add column exclude_style_slugs text[] not null default '{}',
  add column sort_order integer not null default 0;

-- ---------- versions ---------------------------------------------------------------------------
create table public.kit_versions (
  id uuid primary key default gen_random_uuid(),
  style_id uuid not null references public.art_styles (id) on delete cascade,
  version text not null check (version ~ '^[0-9a-f]{8}$'),
  source text not null check (source in ('repo', 'admin')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  -- kit.json as authored, and the compiled kit the app runs (both validated by the compiler).
  kit_json jsonb not null check (jsonb_typeof(kit_json) = 'object' and pg_column_size(kit_json) < 65536),
  compiled jsonb not null check (jsonb_typeof(compiled) = 'object' and pg_column_size(compiled) < 1048576),
  -- asset name -> storage path in the kits bucket (admin uploads) or 'repo:' + file.
  assets jsonb not null default '{}'::jsonb check (jsonb_typeof(assets) = 'object'),
  created_by uuid references auth.users (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (style_id, version),
  check ((status = 'published') = (published_at is not null) or status = 'archived')
);
-- At most one published version per style.
create unique index kit_versions_one_published on public.kit_versions (style_id) where status = 'published';
create index kit_versions_created_by_idx on public.kit_versions (created_by);

create table public.persona_versions (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.personas (id) on delete cascade,
  version text not null check (version ~ '^[0-9a-f]{8}$'),
  source text not null check (source in ('repo', 'admin')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  persona_json jsonb not null check (jsonb_typeof(persona_json) = 'object' and pg_column_size(persona_json) < 16384),
  -- variant ('default' or a kit slug) -> compiled template.
  templates jsonb not null check (jsonb_typeof(templates) = 'object' and pg_column_size(templates) < 4194304),
  assets jsonb not null default '{}'::jsonb check (jsonb_typeof(assets) = 'object'),
  created_by uuid references auth.users (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (persona_id, version),
  check ((status = 'published') = (published_at is not null) or status = 'archived')
);
create unique index persona_versions_one_published on public.persona_versions (persona_id) where status = 'published';
create index persona_versions_created_by_idx on public.persona_versions (created_by);

-- ---------- admin audit log (append-only) -------------------------------------------------------
create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (action ~ '^[a-z][a-z_.]{2,63}$'),
  target_kind text not null check (target_kind in ('kit', 'persona', 'likeness', 'payment')),
  target text not null check (char_length(target) between 1 and 120),
  details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object' and pg_column_size(details) < 8192),
  created_at timestamptz not null default now()
);
create index admin_audit_log_actor_idx on public.admin_audit_log (actor_id);
create index admin_audit_log_target_idx on public.admin_audit_log (target_kind, target, created_at desc);

create or replace function public.admin_audit_log_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'admin_audit_log is append-only' using errcode = '42501';
end;
$$;

create trigger admin_audit_log_no_update before update or delete on public.admin_audit_log
  for each row execute function public.admin_audit_log_append_only();
create trigger admin_audit_log_no_truncate before truncate on public.admin_audit_log
  for each statement execute function public.admin_audit_log_append_only();

-- ---------- RLS: on, no client access ----------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['kit_versions', 'persona_versions', 'admin_audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
    -- Deliberately no policies: only the service role (behind requireAdmin or the server's kit
    -- loader) reads or writes these.
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
  foreach t in array array['kit_versions', 'persona_versions'] loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t
    );
  end loop;
end;
$$;

-- ---------- kits bucket (admin uploads: stamps, motifs, borders, samples, templates) ------------
-- Private. Paths start with the uploading admin's uid like every other bucket:
-- {uid}/kits/{slug}/{version}/{file} or {uid}/personas/{slug}/{version}/{file}.
-- No client policies: uploads go through admin Server Actions with the service role.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kits', 'kits', false, 409600, array['image/svg+xml', 'image/webp', 'application/json'])
on conflict (id) do nothing;
