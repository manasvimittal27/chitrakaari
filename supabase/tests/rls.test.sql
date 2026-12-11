-- RLS tests. Run with: pnpm db:test  (supabase test db)
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(27);

-- ---------- helpers (rolled back with the transaction) -----------------------
create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;

create function pg_temp.as_postgres() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ---------- fixtures (as postgres, bypassing RLS) ----------------------------
insert into auth.users (id, email, aud, role, is_anonymous) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', 'authenticated', 'authenticated', true),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local', 'authenticated', 'authenticated', false);

insert into public.photos (id, user_id, width, height) values
  ('a0000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 1080, 1350),
  ('b0000000-0000-0000-0000-00000000000b', '22222222-2222-2222-2222-222222222222', 1080, 1350);

insert into public.artworks (id, user_id, photo_id, style_id, subject_name) values
  ('a1000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111',
   'a0000000-0000-0000-0000-00000000000a', (select id from art_styles where slug = 'warli'), 'Maa'),
  ('b1000000-0000-0000-0000-00000000000b', '22222222-2222-2222-2222-222222222222',
   'b0000000-0000-0000-0000-00000000000b', (select id from art_styles where slug = 'madhubani'), 'Papa');

-- A's gift is still a draft (content editable); B's is paid and sent (content locked).
insert into public.gifts (id, artwork_id, sender_id, sender_name, recipient_name, share_slug, status, paid_at) values
  ('a2000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-00000000000a',
   '11111111-1111-1111-1111-111111111111', 'A', 'Maa', 'slug-aaaaaaaaaaaa', 'draft', null),
  ('b2000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-00000000000b',
   '22222222-2222-2222-2222-222222222222', 'B', 'Papa', 'slug-bbbbbbbbbbbb', 'sent', now());

insert into public.payments (gift_id, user_id, provider_order_id, amount_paise, status) values
  ('a2000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'order_A', 1900, 'captured'),
  ('b2000000-0000-0000-0000-00000000000b', '22222222-2222-2222-2222-222222222222', 'order_B', 1900, 'captured');

-- ---------- schema sanity ----------------------------------------------------
select ok(
  (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'),
  'RLS is enabled on every public table'
);
select is((select count(*)::int from public.profiles), 2, 'a profile is created for every auth user');
select throws_ok(
  $$insert into public.payments (provider_order_id, amount_paise) values ('order_bad', 1800)$$,
  '23514', null, 'amount_paise must be exactly 1900'
);

-- ---------- user A cannot see user B's data ---------------------------------
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');

select results_eq('select id from public.photos', $$values ('a0000000-0000-0000-0000-00000000000a'::uuid)$$,
  'A sees only own photos');
select results_eq('select id from public.artworks', $$values ('a1000000-0000-0000-0000-00000000000a'::uuid)$$,
  'A sees only own artworks');
select results_eq('select id from public.gifts', $$values ('a2000000-0000-0000-0000-00000000000a'::uuid)$$,
  'A sees only own gifts');
select results_eq('select provider_order_id from public.payments', $$values ('order_A')$$,
  'A sees only own payments');
select is_empty($$select 1 from public.profiles where id = '22222222-2222-2222-2222-222222222222'$$,
  'A cannot read B''s profile');

-- Updates against B's rows silently affect nothing.
update public.artworks set subject_name = 'hacked' where id = 'b1000000-0000-0000-0000-00000000000b';
update public.photos set width = 1 where id = 'b0000000-0000-0000-0000-00000000000b';
update public.gifts set message = 'hacked' where id = 'b2000000-0000-0000-0000-00000000000b';

-- A cannot create rows owned by B or attach B's photo/artwork.
select throws_ok(
  $$insert into public.photos (user_id, width, height) values ('22222222-2222-2222-2222-222222222222', 10, 10)$$,
  '42501', null, 'A cannot insert a photo owned by B'
);
select throws_ok(
  $$insert into public.artworks (photo_id) values ('b0000000-0000-0000-0000-00000000000b')$$,
  '42501', null, 'A cannot attach B''s photo to an artwork'
);
select lives_ok(
  $$insert into public.artworks (photo_id) values ('a0000000-0000-0000-0000-00000000000a')$$,
  'A can create an artwork from own photo (user_id defaults to auth.uid())'
);

-- Gift status and payment fields are server-only.
select throws_ok(
  $$update public.gifts set status = 'paid' where id = 'a2000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot mark own gift as paid'
);
select throws_ok(
  $$update public.gifts set share_slug = 'my-own-slug-123' where id = 'a2000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'A cannot choose a share slug'
);
select lives_ok(
  $$update public.gifts set message = 'Happy birthday Maa' where id = 'a2000000-0000-0000-0000-00000000000a'$$,
  'A can edit own gift message'
);

-- No client role can write payments or webhook events.
select throws_ok(
  $$insert into public.payments (user_id, provider_order_id, amount_paise) values (auth.uid(), 'order_x', 1900)$$,
  '42501', null, 'authenticated cannot insert a payment'
);
select throws_ok(
  $$update public.payments set status = 'refunded'$$,
  '42501', null, 'authenticated cannot update a payment'
);
select throws_ok(
  $$select * from public.webhook_events$$,
  '42501', null, 'authenticated cannot read webhook_events'
);
select throws_ok(
  $$insert into public.webhook_events (provider, event_id, payload) values ('razorpay', 'evt_1', '{}')$$,
  '42501', null, 'authenticated cannot insert webhook_events'
);
select throws_ok(
  $$insert into public.art_styles (slug, name, region) values ('fake', 'Fake', 'X')$$,
  '42501', null, 'authenticated cannot write art_styles'
);

-- ---------- anon (no session) ------------------------------------------------
select pg_temp.as_anon();

select throws_ok($$select * from public.gifts$$, '42501', null, 'anon cannot list gifts');
select throws_ok($$select * from public.payments$$, '42501', null, 'anon cannot read payments');
select throws_ok(
  $$insert into public.payments (provider_order_id, amount_paise) values ('order_y', 1900)$$,
  '42501', null, 'anon cannot insert a payment'
);
select throws_ok($$select * from public.photos$$, '42501', null, 'anon cannot read photos');
select is((select count(*)::int from public.art_styles), 4, 'anon can read the 4 active art styles (3 folk + classic)');

-- ---------- service-role-only effects + verification -------------------------
select pg_temp.as_postgres();
update public.art_styles set is_active = false where slug = 'warli';

select pg_temp.as_anon();
select is((select count(*)::int from public.art_styles), 3, 'inactive art styles are hidden from anon');

select pg_temp.as_postgres();
select is(
  (select subject_name from public.artworks where id = 'b1000000-0000-0000-0000-00000000000b'),
  'Papa', 'A''s update of B''s artwork changed nothing'
);
select is(
  (select message from public.gifts where id = 'b2000000-0000-0000-0000-00000000000b'),
  null, 'A''s update of B''s gift changed nothing'
);

select * from finish();
rollback;
