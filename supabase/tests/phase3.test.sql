-- Phase 3: kit and persona versions, the admin audit log, the kits bucket.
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
  ('51111111-1111-1111-1111-111111111111', 'g@test.local', 'authenticated', 'authenticated', false);

-- RLS on everything new
select ok((select relrowsecurity from pg_class where oid = 'public.kit_versions'::regclass), 'kit_versions has RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.persona_versions'::regclass), 'persona_versions has RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.admin_audit_log'::regclass), 'admin_audit_log has RLS');

-- seed one style version and one persona as the service would
insert into public.kit_versions (style_id, version, source, status, kit_json, compiled, published_at)
values ((select id from public.art_styles where slug = 'madhubani'), 'aaaaaaaa', 'repo', 'published', '{"slug":"madhubani"}', '{"slug":"madhubani"}', now());

select throws_ok(
  $$insert into public.kit_versions (style_id, version, source, status, kit_json, compiled, published_at)
    values ((select id from public.art_styles where slug = 'madhubani'), 'bbbbbbbb', 'admin', 'published', '{}', '{}', now())$$,
  '23505', null, 'only one published version per style'
);
select lives_ok(
  $$insert into public.kit_versions (style_id, version, source, kit_json, compiled)
    values ((select id from public.art_styles where slug = 'madhubani'), 'bbbbbbbb', 'admin', '{}', '{}')$$,
  'a draft next to the published version is fine'
);
select throws_ok(
  $$insert into public.kit_versions (style_id, version, source, kit_json, compiled)
    values ((select id from public.art_styles where slug = 'madhubani'), 'NOTHEX!!', 'admin', '{}', '{}')$$,
  '23514', null, 'version must be 8 hex chars'
);
select throws_ok(
  $$insert into public.kit_versions (style_id, version, source, status, kit_json, compiled)
    values ((select id from public.art_styles where slug = 'warli'), 'cccccccc', 'admin', 'published', '{}', '{}')$$,
  '23514', null, 'published needs published_at'
);

-- personas: Phase 3 slot and fields
select throws_ok(
  $$insert into public.personas (slug, name, category, template_path, face_slot)
    values ('box-slot', 'Box', 'fun', 'repo:x', '{"x":1,"y":1,"w":1,"h":1,"rotation":0}')$$,
  '23514', null, 'the old box slot is refused'
);
insert into public.personas (slug, name, category, template_path, face_slot, relationships, hair)
values ('test-persona', 'Test', 'fun', 'repo:test', '{"eyeL":[1,1],"eyeR":[0,1],"chin":[0,3],"hairline":[0,0]}', '{friend}', 'full');
select is((select count(*)::int from public.personas where slug = 'test-persona'), 1, 'an anchor slot is accepted');
select throws_ok(
  $$update public.personas set relationships = '{stranger}' where slug = 'test-persona'$$,
  '23514', null, 'relationships come from the Phase 1 list'
);
select throws_ok(
  $$update public.personas set hair = 'wig' where slug = 'test-persona'$$,
  '23514', null, 'hair mode is checked'
);
select lives_ok(
  $$update public.personas set hair = 'template' where slug = 'test-persona'$$,
  'a template that draws the hair is accepted'
);
insert into public.persona_versions (persona_id, version, source, status, persona_json, templates, published_at)
values ((select id from public.personas where slug = 'test-persona'), 'dddddddd', 'repo', 'published', '{}', '{}', now());

-- audit log: append-only, even for the owner role
insert into public.admin_audit_log (actor_id, action, target_kind, target, details)
values ('51111111-1111-1111-1111-111111111111', 'kit.publish', 'kit', 'madhubani', '{"version":"aaaaaaaa"}');
select throws_ok($$update public.admin_audit_log set target = 'x'$$, '42501', null, 'audit log rows cannot be changed');
select throws_ok($$delete from public.admin_audit_log$$, '42501', null, 'audit log rows cannot be deleted');
select throws_ok(
  $$insert into public.admin_audit_log (action, target_kind, target) values ('Bad Action', 'kit', 'x')$$,
  '23514', null, 'actions are lowercase dotted names'
);

-- clients: no access at all
select pg_temp.as_user('51111111-1111-1111-1111-111111111111');
select throws_ok($$select * from public.kit_versions$$, '42501', null, 'authenticated cannot read kit_versions');
select throws_ok($$select * from public.persona_versions$$, '42501', null, 'authenticated cannot read persona_versions');
select throws_ok($$select * from public.admin_audit_log$$, '42501', null, 'authenticated cannot read the audit log');
select throws_ok(
  $$insert into public.admin_audit_log (action, target_kind, target) values ('kit.publish', 'kit', 'x')$$,
  '42501', null, 'authenticated cannot write the audit log'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'kits'), 0,
  'authenticated sees nothing in the kits bucket'
);
select pg_temp.as_anon();
select throws_ok($$select * from public.kit_versions$$, '42501', null, 'anon cannot read kit_versions');
select pg_temp.as_postgres();

-- bucket
select is((select public from storage.buckets where id = 'kits'), false, 'kits bucket is private');
select ok(
  (select allowed_mime_types @> array['image/svg+xml'] and not allowed_mime_types @> array['image/jpeg']
     from storage.buckets where id = 'kits'),
  'kits bucket takes SVG/WebP/JSON only (no photos)'
);

select * from finish();
rollback;
