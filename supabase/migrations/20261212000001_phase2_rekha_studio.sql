-- =============================================================================
-- 0006 Phase 2: Rekha outline engine + painting studio
--   * outline_runs: caricature factor is 1.0..1.6 (was 0..1), new detail column
--   * the "classic" art style (Classic line), the only style in Phase 2
--   * artworks: a completed artwork must have its final and preview files; every
--     storage path column must sit under the owner's folder
--   * likeness study tables (admin tooling, service role only)
-- =============================================================================

-- ---------- outline_runs ------------------------------------------------------
alter table public.outline_runs drop constraint if exists outline_runs_caricature_factor_check;
alter table public.outline_runs
  add constraint outline_runs_caricature_factor_check
    check (caricature_factor between 1.0 and 1.6),
  add column detail numeric(3, 2) check (detail between 0 and 1),
  add constraint outline_runs_duration_sane check (duration_ms is null or duration_ms <= 120000),
  add constraint outline_runs_device_class_known
    check (device_class is null or device_class in ('low', 'mid', 'high')),
  add constraint outline_runs_engine_version_short check (char_length(engine_version) <= 32),
  add constraint outline_runs_style_slug_short check (char_length(style_slug) <= 64);

-- ---------- stroke logs -------------------------------------------------------
-- The studio saves its gzipped stroke log at artworks/{uid}/{artworkId}/strokes.json.gz.
update storage.buckets
set allowed_mime_types = array['image/png', 'image/webp', 'image/jpeg', 'application/json', 'application/gzip']
where id = 'artworks';

-- ---------- classic style -----------------------------------------------------
insert into public.art_styles (slug, name, region, description, palette, tools, is_active, sort_order)
values (
  'classic',
  'Classic line',
  'Everywhere',
  'One clean, gently tapered line, like a portrait sketched with a good pen. Calm to paint and true to the face.',
  '[
    {"name": "Warm Skin", "hex": "#E8B48F"},
    {"name": "Wheat Skin", "hex": "#D9A066"},
    {"name": "Deep Skin", "hex": "#8D5A3B"},
    {"name": "Kohl Black", "hex": "#1E1A1A"}
  ]'::jsonb,
  '["flat-fill", "round-brush", "eraser"]'::jsonb,
  true,
  0
)
on conflict (slug) do nothing;

-- ---------- artworks ----------------------------------------------------------
alter table public.artworks
  add constraint artworks_completed_has_files
    check (status <> 'completed' or (final_path is not null and preview_path is not null)),
  add constraint artworks_paths_owned check (
    (outline_path is null or starts_with(outline_path, user_id::text || '/'))
    and (regions_path is null or starts_with(regions_path, user_id::text || '/'))
    and (stroke_log_path is null or starts_with(stroke_log_path, user_id::text || '/'))
    and (preview_path is null or starts_with(preview_path, user_id::text || '/'))
    and (final_path is null or starts_with(final_path, user_id::text || '/'))
  ),
  add constraint artworks_paths_short check (
    char_length(coalesce(outline_path, '')) <= 200
    and char_length(coalesce(regions_path, '')) <= 200
    and char_length(coalesce(stroke_log_path, '')) <= 200
    and char_length(coalesce(preview_path, '')) <= 200
    and char_length(coalesce(final_path, '')) <= 200
  ),
  add constraint artworks_paint_sane check (paint_seconds <= 86400 * 7 and stroke_count <= 100000);

-- ---------- likeness study (admin only, through the service role) ------------
-- Test photos never reach the server: they are processed on the admin's own device and only
-- outlines (SVG) and consent records are stored here.
create type public.likeness_study_status as enum ('open', 'closed');

create table public.likeness_studies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_by uuid not null references auth.users (id) on delete restrict,
  status public.likeness_study_status not null default 'open',
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'closed') = (closed_at is not null))
);

create table public.likeness_subjects (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references public.likeness_studies (id) on delete cascade,
  -- A code such as "S07", never a name.
  label text not null check (label ~ '^[A-Za-z0-9_-]{1,16}$'),
  gender_band text not null check (gender_band in ('female', 'male', 'other')),
  age_band text not null check (age_band in ('child', '18-29', '30-44', '45-59', '60+')),
  consent_given_at timestamptz not null,
  consent_version text not null check (char_length(consent_version) between 1 and 40),
  consent_collected_by text not null check (char_length(consent_collected_by) between 1 and 80),
  consent_method text not null check (consent_method in ('in_person_signed', 'in_person_verbal', 'written_digital')),
  outlines_deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (study_id, label)
);

create table public.likeness_renders (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.likeness_subjects (id) on delete cascade,
  caricature_factor numeric(4, 3) not null check (caricature_factor between 1.0 and 1.6),
  engine_version text not null check (char_length(engine_version) <= 32),
  outline_path text not null check (char_length(outline_path) <= 200),
  -- Normalised face-shape signature (a few numbers) used to pick lookalikes. Not landmarks.
  shape jsonb not null default '[]'::jsonb check (jsonb_typeof(shape) = 'array' and pg_column_size(shape) <= 1024),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subject_id, caricature_factor)
);

create table public.likeness_tests (
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references public.likeness_studies (id) on delete cascade,
  subject_id uuid not null references public.likeness_subjects (id) on delete cascade,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{22,64}$'),
  -- How the respondent knows the subject, shown in the question ("your friend").
  prompt_label text not null check (char_length(prompt_label) between 1 and 40),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.likeness_answers (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.likeness_tests (id) on delete cascade,
  caricature_factor numeric(4, 3) not null check (caricature_factor between 1.0 and 1.6),
  -- Render ids in the order shown (4 entries; the real one is choices[correct_index]).
  choices uuid[] not null check (cardinality(choices) = 4),
  correct_index smallint not null check (correct_index between 0 and 3),
  chosen_index smallint check (chosen_index between 0 and 3),
  is_correct boolean generated always as (chosen_index = correct_index) stored,
  respondent_hash text not null check (char_length(respondent_hash) = 64),
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (test_id, respondent_hash)
);

create index likeness_studies_created_by_idx on public.likeness_studies (created_by);
create index likeness_subjects_study_id_idx on public.likeness_subjects (study_id);
create index likeness_renders_subject_id_idx on public.likeness_renders (subject_id);
create index likeness_tests_study_id_idx on public.likeness_tests (study_id);
create index likeness_tests_subject_id_idx on public.likeness_tests (subject_id);
create index likeness_answers_test_id_idx on public.likeness_answers (test_id);

do $$
declare
  t text;
begin
  foreach t in array array[
    'likeness_studies', 'likeness_subjects', 'likeness_renders', 'likeness_tests', 'likeness_answers'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    -- Deliberately no policies: only the service role (behind the admin allowlist) touches these.
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t
    );
  end loop;
end;
$$;

-- Hit rate per caricature factor with a Wilson 95% interval. Service role only.
create or replace function public.likeness_hit_rates(p_study_id uuid)
returns table (caricature_factor numeric, answers integer, hits integer, rate numeric, ci_low numeric, ci_high numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with agg as (
    select a.caricature_factor, count(*)::integer as n, count(*) filter (where a.is_correct)::integer as h
    from public.likeness_answers a
    join public.likeness_tests t on t.id = a.test_id
    where t.study_id = p_study_id and a.chosen_index is not null
    group by a.caricature_factor
  )
  select
    caricature_factor,
    n,
    h,
    round(h::numeric / n, 4),
    round(greatest(0, (p + z2 / (2 * n) - 1.96 * sqrt(p * (1 - p) / n + z2 / (4 * n * n))) / (1 + z2 / n))::numeric, 4),
    round(least(1, (p + z2 / (2 * n) + 1.96 * sqrt(p * (1 - p) / n + z2 / (4 * n * n))) / (1 + z2 / n))::numeric, 4)
  from agg, lateral (select h::float8 / n as p, 1.96::float8 * 1.96 as z2) s
  order by caricature_factor;
$$;
revoke all on function public.likeness_hit_rates(uuid) from public, anon, authenticated;
grant execute on function public.likeness_hit_rates(uuid) to service_role;
