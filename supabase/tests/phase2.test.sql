-- Phase 2: outline_runs bounds, classic style, artwork completion + path guards, likeness tables.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(23);

create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $$;

create function pg_temp.as_postgres() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

insert into auth.users (id, email, aud, role, is_anonymous) values
  ('41111111-1111-1111-1111-111111111111', 'e@test.local', 'authenticated', 'authenticated', true),
  ('42222222-2222-2222-2222-222222222222', 'f@test.local', 'authenticated', 'authenticated', false);

insert into public.artworks (id, user_id, status) values
  ('e1000000-0000-4000-8000-00000000000e', '41111111-1111-1111-1111-111111111111', 'draft');

-- ---------- classic style --------------------------------------------------------
select is((select name from public.art_styles where slug = 'classic'), 'Classic line', 'classic style is seeded');

-- ---------- outline_runs --------------------------------------------------------
select pg_temp.as_user('41111111-1111-1111-1111-111111111111');
select lives_ok(
  $$insert into public.outline_runs (artwork_id, engine_version, style_slug, caricature_factor, detail, duration_ms, device_class, accepted)
    values ('e1000000-0000-4000-8000-00000000000e', '1.0.0', 'classic', 1.15, 0, 640, 'mid', true)$$,
  'owner can log an outline run with factor 1.15'
);
select throws_ok(
  $$insert into public.outline_runs (artwork_id, engine_version, style_slug, caricature_factor)
    values ('e1000000-0000-4000-8000-00000000000e', '1.0.0', 'classic', 0.9)$$,
  '23514', null, 'caricature factor below 1.0 is refused'
);
select throws_ok(
  $$insert into public.outline_runs (artwork_id, engine_version, style_slug, caricature_factor)
    values ('e1000000-0000-4000-8000-00000000000e', '1.0.0', 'classic', 1.7)$$,
  '23514', null, 'caricature factor above 1.6 is refused'
);
select throws_ok(
  $$insert into public.outline_runs (artwork_id, engine_version, style_slug, caricature_factor, detail)
    values ('e1000000-0000-4000-8000-00000000000e', '1.0.0', 'classic', 1.2, 1.5)$$,
  '23514', null, 'detail above 1 is refused'
);
select throws_ok(
  $$insert into public.outline_runs (artwork_id, engine_version, style_slug, caricature_factor, device_class)
    values ('e1000000-0000-4000-8000-00000000000e', '1.0.0', 'classic', 1.2, 'Pixel 7 Pro')$$,
  '23514', null, 'device class must be a known class (no model names)'
);

-- ---------- artworks: paths + completion ------------------------------------------
select lives_ok(
  $$update public.artworks set
      outline_path = '41111111-1111-1111-1111-111111111111/e1000000-0000-4000-8000-00000000000e/outline.svg',
      regions_path = '41111111-1111-1111-1111-111111111111/e1000000-0000-4000-8000-00000000000e/regions.png',
      status = 'outline_ready'
    where id = 'e1000000-0000-4000-8000-00000000000e'$$,
  'owner can record outline paths under their own folder'
);
select throws_ok(
  $$update public.artworks set stroke_log_path = '42222222-2222-2222-2222-222222222222/x/strokes.json.gz'
    where id = 'e1000000-0000-4000-8000-00000000000e'$$,
  '23514', null, 'a path under someone else''s folder is refused'
);
select throws_ok(
  $$update public.artworks set status = 'completed' where id = 'e1000000-0000-4000-8000-00000000000e'$$,
  '23514', null, 'cannot complete an artwork without final + preview files'
);
select lives_ok(
  $$update public.artworks set
      final_path = '41111111-1111-1111-1111-111111111111/e1000000-0000-4000-8000-00000000000e/final.png',
      preview_path = '41111111-1111-1111-1111-111111111111/e1000000-0000-4000-8000-00000000000e/preview.jpg',
      paint_seconds = 600, stroke_count = 42, status = 'completed'
    where id = 'e1000000-0000-4000-8000-00000000000e'$$,
  'completing with both files works'
);
select throws_ok(
  $$update public.artworks set paint_seconds = 999999999 where id = 'e1000000-0000-4000-8000-00000000000e'$$,
  '23514', null, 'absurd paint_seconds is refused'
);

-- ---------- likeness tables: no client access ------------------------------------
select pg_temp.as_postgres();
insert into public.likeness_studies (id, name, created_by) values
  ('f1000000-0000-4000-8000-00000000000f', 'Pilot', '42222222-2222-2222-2222-222222222222');
insert into public.likeness_subjects (id, study_id, label, gender_band, age_band, consent_given_at, consent_version, consent_collected_by, consent_method)
values ('f2000000-0000-4000-8000-00000000000f', 'f1000000-0000-4000-8000-00000000000f', 'S01', 'female', '30-44', now(), 'likeness-2026-12-v1', 'admin', 'in_person_signed');

select ok(
  (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname like 'likeness\_%' and c.relkind = 'r'),
  'RLS is on for every likeness table'
);
select is(
  (select count(*)::integer from pg_policies where schemaname = 'public' and tablename like 'likeness\_%'),
  0, 'likeness tables have no client policies'
);

select pg_temp.as_user('42222222-2222-2222-2222-222222222222');
select throws_ok($$select * from public.likeness_studies$$, '42501', null, 'authenticated cannot read studies');
select throws_ok($$select * from public.likeness_subjects$$, '42501', null, 'authenticated cannot read subjects');
select throws_ok(
  $$insert into public.likeness_answers (test_id, caricature_factor, choices, correct_index, respondent_hash)
    values (gen_random_uuid(), 1.15, array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()], 0, repeat('a', 64))$$,
  '42501', null, 'authenticated cannot write answers'
);
select throws_ok(
  $$select * from public.likeness_hit_rates('f1000000-0000-4000-8000-00000000000f')$$,
  '42501', null, 'authenticated cannot call likeness_hit_rates'
);
select pg_temp.as_anon();
select throws_ok($$select * from public.likeness_tests$$, '42501', null, 'anon cannot read tests');
select throws_ok($$select * from public.likeness_answers$$, '42501', null, 'anon cannot read answers');

-- ---------- hit rates -------------------------------------------------------------
select pg_temp.as_postgres();
insert into public.likeness_tests (id, study_id, subject_id, token, prompt_label, expires_at) values
  ('f3000000-0000-4000-8000-00000000000f', 'f1000000-0000-4000-8000-00000000000f', 'f2000000-0000-4000-8000-00000000000f',
   'abcdefghijklmnopqrstuvwxyz', 'your friend', now() + interval '7 days');
insert into public.likeness_answers (test_id, caricature_factor, choices, correct_index, chosen_index, respondent_hash, answered_at)
select 'f3000000-0000-4000-8000-00000000000f', 1.15,
       array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()], 1,
       case when i <= 7 then 1 else 2 end, lpad(i::text, 64, '0'), now()
from generate_series(1, 10) i;

select results_eq(
  $$select answers, hits, rate from public.likeness_hit_rates('f1000000-0000-4000-8000-00000000000f')$$,
  $$values (10, 7, 0.7000::numeric)$$,
  'hit rate per factor counts correct answers'
);
select ok(
  (select ci_low < 0.7 and ci_high > 0.7 from public.likeness_hit_rates('f1000000-0000-4000-8000-00000000000f')),
  'Wilson interval brackets the rate'
);
select throws_ok(
  $$insert into public.likeness_subjects (study_id, label, gender_band, age_band, consent_given_at, consent_version, consent_collected_by, consent_method)
    values ('f1000000-0000-4000-8000-00000000000f', 'Priya Sharma', 'female', '30-44', now(), 'v1', 'admin', 'in_person_signed')$$,
  '23514', null, 'subject labels are codes, not names'
);

select ok(
  (select 'application/gzip' = any(allowed_mime_types) from storage.buckets where id = 'artworks'),
  'artworks bucket accepts gzipped stroke logs'
);

select * from finish();
rollback;
