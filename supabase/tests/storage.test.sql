-- Storage bucket and policy tests. Run with: pnpm db:test
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local', 'authenticated', 'authenticated');

insert into storage.objects (bucket_id, name, owner_id) values
  ('artworks', '22222222-2222-2222-2222-222222222222/b-final.png', '22222222-2222-2222-2222-222222222222');

select is_empty($$select 1 from storage.buckets where id ilike '%photo%'$$, 'there is no photos bucket');
select results_eq(
  $$select id, public from storage.buckets where id in ('outlines', 'artworks', 'voice-notes', 'og') order by id$$,
  $$values ('artworks', false), ('og', true), ('outlines', false), ('voice-notes', false)$$,
  'outlines, artworks and voice-notes are private; og is public'
);

select pg_temp.as_user('11111111-1111-1111-1111-111111111111');

select lives_ok(
  $$insert into storage.objects (bucket_id, name, owner_id)
    values ('outlines', '11111111-1111-1111-1111-111111111111/outline.svg', '11111111-1111-1111-1111-111111111111')$$,
  'A can upload under own prefix'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('outlines', '22222222-2222-2222-2222-222222222222/x.svg')$$,
  '42501', null, 'A cannot upload under B''s prefix'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('outlines', 'shared/x.svg')$$,
  '42501', null, 'A cannot upload outside any user prefix'
);
select is_empty(
  $$select 1 from storage.objects where name like '22222222-2222-2222-2222-222222222222/%'$$,
  'A cannot see B''s objects'
);
select results_eq(
  $$select count(*)::int from storage.objects$$, $$values (1)$$,
  'A sees only own objects'
);

select set_config('role', 'anon', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is_empty($$select 1 from storage.objects where bucket_id = 'og'$$, 'anon cannot list the og bucket');
select is_empty($$select 1 from storage.objects$$, 'anon cannot list any objects');

select * from finish();
rollback;
