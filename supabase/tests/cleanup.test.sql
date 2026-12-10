-- Stale-draft cleanup functions. Run with: pnpm db:test
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local', 'authenticated', 'authenticated');

-- updated_at is set by trigger on update only, so insert explicit timestamps.
insert into public.artworks (id, user_id, status, updated_at, final_path, preview_path) values
  ('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'draft', now() - interval '40 days', null, null),
  ('00000000-0000-0000-0000-0000000000a2', '11111111-1111-1111-1111-111111111111', 'painting', now() - interval '40 days', null, null),
  ('00000000-0000-0000-0000-0000000000a3', '11111111-1111-1111-1111-111111111111', 'completed', now() - interval '40 days',
    '11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-0000000000a3/final.png',
    '11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-0000000000a3/preview.jpg'),
  ('00000000-0000-0000-0000-0000000000a4', '11111111-1111-1111-1111-111111111111', 'draft', now() - interval '5 days', null, null),
  ('00000000-0000-0000-0000-0000000000a5', '11111111-1111-1111-1111-111111111111', 'draft', now() - interval '40 days', null, null);

insert into public.gifts (artwork_id, sender_id, sender_name, recipient_name) values
  ('00000000-0000-0000-0000-0000000000a5', '11111111-1111-1111-1111-111111111111', 'A', 'B');

select results_eq(
  $$select id from public.find_stale_draft_artworks(now() - interval '30 days') order by id$$,
  $$values ('00000000-0000-0000-0000-0000000000a1'::uuid), ('00000000-0000-0000-0000-0000000000a2'::uuid)$$,
  'finds only unfinished, giftless artworks older than the cutoff'
);

select results_eq(
  $$select * from public.delete_stale_draft_artworks(
      array['00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a3',
            '00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5']::uuid[],
      now() - interval '30 days')$$,
  $$values ('00000000-0000-0000-0000-0000000000a1'::uuid)$$,
  'delete re-checks conditions: completed, recent and gifted artworks survive'
);

select is(
  (select count(*)::int from public.artworks), 4, 'exactly one artwork was deleted'
);

select is_empty(
  $$select * from public.delete_stale_draft_artworks(array['00000000-0000-0000-0000-0000000000a1']::uuid[], now() - interval '30 days')$$,
  'a second run is a no-op (idempotent)'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select throws_ok(
  $$select * from public.find_stale_draft_artworks(now())$$, '42501', null,
  'clients cannot call the cleanup finder'
);
select throws_ok(
  $$select * from public.delete_stale_draft_artworks(array[]::uuid[], now())$$, '42501', null,
  'clients cannot call the cleanup delete'
);

select * from finish();
rollback;
