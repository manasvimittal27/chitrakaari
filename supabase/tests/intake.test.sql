-- Phase 1 intake: consent kind, photo metadata guards, rate limiter, create_artwork_draft.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.as_postgres() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

insert into auth.users (id, email, aud, role, is_anonymous) values
  ('31111111-1111-1111-1111-111111111111', 'c@test.local', 'authenticated', 'authenticated', true),
  ('32222222-2222-2222-2222-222222222222', 'd@test.local', 'authenticated', 'authenticated', true);

-- ---------- enum + table shape --------------------------------------------------
select ok('age_18_plus' = any (enum_range(null::public.consent_kind)::text[]), 'consent_kind has age_18_plus');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.rate_limit_hits'::regclass),
  'RLS is on for rate_limit_hits'
);

-- ---------- create_artwork_draft as user C --------------------------------------
select pg_temp.as_user('31111111-1111-1111-1111-111111111111');
select is(
  public.create_artwork_draft(
    'c1000000-0000-4000-8000-00000000000c', 'Maa', 'parent', 1280, 1600,
    '{"x":0.3,"y":0.2,"w":0.4,"h":0.45}'::jsonb, '{"blur":220.5,"brightness":0.52}'::jsonb, '2026-12-photo-v1'),
  'c1000000-0000-4000-8000-00000000000c'::uuid,
  'create_artwork_draft returns the client-generated artwork id'
);
select is((select status::text from public.artworks where id = 'c1000000-0000-4000-8000-00000000000c'), 'draft', 'artwork is a draft');
select is((select relationship from public.artworks where id = 'c1000000-0000-4000-8000-00000000000c'), 'parent', 'relationship stored');
select is(
  (select width from public.photos p join public.artworks a on a.photo_id = p.id where a.id = 'c1000000-0000-4000-8000-00000000000c'),
  1280, 'photo metadata row linked to the artwork'
);
select is(
  (select array_agg(kind::text order by kind::text) from public.consents where version = '2026-12-photo-v1'),
  array['age_18_plus', 'photo_permission'], 'both consents recorded with the version'
);

-- ---------- user D cannot read C's rows or reuse C's id -----------------------------
select pg_temp.as_user('32222222-2222-2222-2222-222222222222');
select is((select count(*)::int from public.artworks where id = 'c1000000-0000-4000-8000-00000000000c'), 0, 'D cannot see C''s draft');
select throws_ok(
  $$select public.create_artwork_draft('c1000000-0000-4000-8000-00000000000c', 'X', 'friend', 10, 10, null, null, 'v')$$,
  '23505', null, 'reusing someone else''s artwork id fails on the primary key'
);

-- ---------- metadata guards ---------------------------------------------------------
select throws_ok(
  format($$select public.create_artwork_draft(gen_random_uuid(), 'X', 'friend', 10, 10, null, %L::jsonb, 'v')$$,
    json_build_object('blob', repeat('A', 5000))::text),
  '23514', null, 'quality jsonb cannot smuggle a large blob'
);
select throws_ok(
  $$select public.create_artwork_draft(gen_random_uuid(), 'X', 'friend', 20000, 10, null, null, 'v')$$,
  '23514', null, 'absurd dimensions are rejected'
);

-- ---------- rate limiter is server-only ----------------------------------------------
select throws_ok($$select count(*) from public.rate_limit_hits$$, '42501', null, 'clients cannot read rate_limit_hits');
select throws_ok($$select * from public.rate_limit_consume('x', 1, 60)$$, '42501', null, 'clients cannot call rate_limit_consume');

select pg_temp.as_postgres();
set local role service_role;
create temp table hits (n serial, allowed boolean);
insert into hits (allowed) select allowed from public.rate_limit_consume('test:drafts', 3, 86400);
insert into hits (allowed) select allowed from public.rate_limit_consume('test:drafts', 3, 86400);
insert into hits (allowed) select allowed from public.rate_limit_consume('test:drafts', 3, 86400);
insert into hits (allowed) select allowed from public.rate_limit_consume('test:drafts', 3, 86400);
select is(
  (select array_agg(allowed order by n) from hits),
  array[true, true, true, false], 'the 4th hit in a window with limit 3 is refused'
);
select is((select count from public.rate_limit_hits where key = 'test:drafts'), 3, 'refused hits are not counted');
select is(
  (select remaining from public.rate_limit_consume('test:other', 30, 86400)), 29, 'keys are independent'
);
select throws_ok($$select * from public.rate_limit_consume('x', 0, 60)$$, 'P0001', null, 'limit must be positive');

select * from finish();
rollback;
