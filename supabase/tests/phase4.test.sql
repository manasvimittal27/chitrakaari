-- Phase 4: gifts, payment state machine, webhook idempotency, sharing, opens, revoke.
-- Run with: pnpm db:test  (supabase test db)
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(46);

create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end $$;

create function pg_temp.as_postgres() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Shorthand for a Razorpay event through the service-role function.
create function pg_temp.evt(p_id text, p_type text, p_order text, p_payment text, p_amount integer default 1900,
                            p_source text default 'webhook', p_refund text default null)
returns text language sql as $$
  select public.apply_payment_event(p_id, p_type, p_source, p_order, p_payment, p_amount, 'INR',
                                    case when p_type = 'payment.failed' then 'BAD_REQUEST_ERROR' end,
                                    case when p_type = 'payment.failed' then 'Payment failed' end,
                                    p_refund, jsonb_build_object('event', p_type));
$$;
grant execute on function pg_temp.evt(text, text, text, text, integer, text, text) to service_role, authenticated;

-- ---------- fixtures ---------------------------------------------------------
insert into auth.users (id, email, aud, role, is_anonymous) values
  ('41111111-1111-1111-1111-111111111111', 'a4@test.local', 'authenticated', 'authenticated', false),
  ('42222222-2222-2222-2222-222222222222', 'b4@test.local', 'authenticated', 'authenticated', false);

insert into public.artworks (id, user_id, status, final_path, preview_path) values
  ('4a000000-0000-0000-0000-000000000001', '41111111-1111-1111-1111-111111111111', 'completed',
   '41111111-1111-1111-1111-111111111111/4a000000-0000-0000-0000-000000000001/final.png',
   '41111111-1111-1111-1111-111111111111/4a000000-0000-0000-0000-000000000001/preview.jpg'),
  ('4a000000-0000-0000-0000-000000000002', '41111111-1111-1111-1111-111111111111', 'completed',
   '41111111-1111-1111-1111-111111111111/4a000000-0000-0000-0000-000000000002/final.png',
   '41111111-1111-1111-1111-111111111111/4a000000-0000-0000-0000-000000000002/preview.jpg'),
  ('4a000000-0000-0000-0000-000000000003', '41111111-1111-1111-1111-111111111111', 'painting', null, null),
  ('4b000000-0000-0000-0000-000000000001', '42222222-2222-2222-2222-222222222222', 'completed',
   '42222222-2222-2222-2222-222222222222/4b000000-0000-0000-0000-000000000001/final.png',
   '42222222-2222-2222-2222-222222222222/4b000000-0000-0000-0000-000000000001/preview.jpg');

-- B's live gift, which A replies to.
insert into public.gifts (id, artwork_id, sender_id, sender_name, recipient_name, share_slug, status, paid_at) values
  ('4bb00000-0000-0000-0000-000000000001', '4b000000-0000-0000-0000-000000000001',
   '42222222-2222-2222-2222-222222222222', 'Bina', 'Asha', 'bbbbbbbbbbbb', 'sent', now());

-- ---------- grants -----------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.moderation_decisions'::regclass),
  'RLS is on for moderation_decisions');

select pg_temp.as_user('41111111-1111-1111-1111-111111111111');
select throws_ok($$select * from public.moderation_decisions$$, '42501', null,
  'clients cannot read moderation decisions');
select throws_ok(
  $$insert into public.gifts (artwork_id, sender_name, recipient_name) values ('4a000000-0000-0000-0000-000000000002', 'A', 'B')$$,
  '42501', null, 'clients cannot insert gifts directly');
select throws_ok(
  $$select public.apply_payment_event('e', 'payment.captured', 'webhook', 'order_x', 'pay_x', 1900, 'INR', null, null, null, '{}')$$,
  '42501', null, 'clients cannot apply payment events');
select throws_ok($$select public.record_gift_open('bbbbbbbbbbbb')$$, '42501', null,
  'clients cannot record gift opens');

-- ---------- create_gift_draft -------------------------------------------------
select throws_ok(
  $$select * from public.create_gift_draft('4b000000-0000-0000-0000-000000000001', 'A', 'B', 'hi', null)$$,
  'P0002', null, 'IDOR: cannot create a gift on another user''s artwork');
select throws_ok(
  $$select * from public.create_gift_draft('4a000000-0000-0000-0000-000000000003', 'A', 'B', 'hi', null)$$,
  '22023', null, 'cannot create a gift before the painting is finished');

create temp table g1 on commit drop as
  select * from public.create_gift_draft('4a000000-0000-0000-0000-000000000001', 'Asha', 'Bina', 'For you', 'bbbbbbbbbbbb');
grant select on g1 to authenticated, service_role;
select is((select status::text from g1), 'draft', 'a new gift starts as draft');
select matches((select share_slug from g1), '^[A-Za-z0-9_-]{12}$', 'share slug is 12 URL-safe characters');
select is(
  (select count(*)::int from public.create_gift_draft('4a000000-0000-0000-0000-000000000001', 'Asha', 'Bina', 'Edited', null)),
  1, 'calling again updates the same gift');
select is((select count(*)::int from public.gifts where artwork_id = '4a000000-0000-0000-0000-000000000001'), 1,
  'still one gift per artwork');
select is((select message from public.gifts where id = (select gift_id from g1)), 'Edited', 'draft text is editable');
select is((select pending_reply_to_gift_id from public.gifts where id = (select gift_id from g1)),
  '4bb00000-0000-0000-0000-000000000001'::uuid, 'reply link is kept as pending, not set yet');
select is((select reply_to_gift_id from public.gifts where id = (select gift_id from g1)), null,
  'reply_to_gift_id stays empty until paid');

-- ---------- order creation (service role, as createOrder does) ----------------
select pg_temp.as_service();
insert into public.payments (gift_id, user_id, provider_order_id, amount_paise)
  values ((select gift_id from g1), '41111111-1111-1111-1111-111111111111', 'order_A1', 1900);
update public.gifts set status = 'awaiting_payment' where id = (select gift_id from g1);
select throws_ok(
  $$insert into public.payments (gift_id, user_id, provider_order_id, amount_paise)
    values ((select gift_id from g1), '41111111-1111-1111-1111-111111111111', 'order_A1b', 1900)$$,
  '23505', null, 'only one open order per gift (double tap is safe)');
select throws_ok(
  $$insert into public.payments (gift_id, user_id, provider_order_id, amount_paise)
    values (null, null, 'order_cheap', 100)$$,
  '23514', null, 'amount check 1900 still enforced');
select throws_ok(
  $$update public.gifts set status = 'paid', paid_at = now() where id = (select gift_id from g1)$$,
  '42501', null, 'even the service role cannot set paid without a captured payment');

-- ---------- webhook events -----------------------------------------------------
select is(pg_temp.evt('evt_1', 'payment.failed', 'order_A1', 'pay_fail1'), 'failed', 'payment.failed recorded');
select is((select status::text from public.payments where provider_order_id = 'order_A1'), 'failed', 'payment is failed');
select is((select status::text from public.gifts where id = (select gift_id from g1)), 'awaiting_payment',
  'gift stays awaiting payment after a failure (retry reuses the order)');
select is(pg_temp.evt('evt_2', 'payment.captured', 'order_A1', 'pay_ok1', 1800), 'amount_mismatch',
  'a capture with the wrong amount is rejected');
select is((select status::text from public.gifts where id = (select gift_id from g1)), 'awaiting_payment',
  'wrong amount does not pay the gift');
select is(pg_temp.evt('evt_3', 'payment.captured', 'order_A1', 'pay_ok1'), 'paid', 'payment.captured pays the gift');
select is(pg_temp.evt('evt_3', 'payment.captured', 'order_A1', 'pay_ok1'), 'duplicate', 'same event id is a duplicate');
select is((select count(*)::int from public.webhook_events where event_id = 'evt_3'), 1, 'duplicate event stored once');
select is(pg_temp.evt('evt_4', 'order.paid', 'order_A1', 'pay_ok1'), 'already_applied',
  'order.paid after payment.captured changes nothing');
select is(pg_temp.evt('evt_5', 'payment.failed', 'order_A1', 'pay_late'), 'stale',
  'an out-of-order failure after capture is stale');
select results_eq(
  $$select p.status::text, p.provider_payment_id, g.status::text, g.paid_at is not null, g.reply_to_gift_id
    from public.payments p join public.gifts g on g.id = p.gift_id where p.provider_order_id = 'order_A1'$$,
  $$values ('captured', 'pay_ok1', 'paid', true, '4bb00000-0000-0000-0000-000000000001'::uuid)$$,
  'captured payment, paid gift with paid_at, reply link set on payment');
select is(pg_temp.evt('evt_6', 'payment.captured', 'order_unknown', 'pay_zzz'), 'unknown_order', 'unknown order is recorded only');
select is((select outcome from public.webhook_events where event_id = 'evt_3'), 'paid', 'outcome is stored on the event');

-- ---------- content lock, sharing, opens ----------------------------------------
select pg_temp.as_user('41111111-1111-1111-1111-111111111111');
select throws_ok($$update public.gifts set message = 'changed' where id = (select gift_id from g1)$$,
  '42501', null, 'gift text is locked after payment');

select pg_temp.as_user('42222222-2222-2222-2222-222222222222');
select throws_ok($$select public.mark_gift_shared((select gift_id from g1))$$, 'P0002', null,
  'IDOR: another user cannot mark my gift shared');
select throws_ok($$select public.revoke_my_gift((select gift_id from g1))$$, 'P0002', null,
  'IDOR: another user cannot revoke my gift');

select pg_temp.as_user('41111111-1111-1111-1111-111111111111');
select is(public.mark_gift_shared((select gift_id from g1))::text, 'sent', 'first share moves paid -> sent');
select is(public.mark_gift_shared((select gift_id from g1))::text, 'sent', 'sharing again is a no-op');

select pg_temp.as_service();
select ok(public.record_gift_open((select share_slug from g1)), 'an open is recorded');
select ok(public.record_gift_open((select share_slug from g1)), 'a second open is recorded');
select results_eq(
  $$select status::text, open_count, first_opened_at is not null from public.gifts where id = (select gift_id from g1)$$,
  $$values ('opened', 2, true)$$, 'gift is opened, counted twice, first open time kept');

select pg_temp.as_user('41111111-1111-1111-1111-111111111111');
select is(public.revoke_my_gift((select gift_id from g1))::text, 'revoked', 'the sender can withdraw a gift');
select pg_temp.as_service();
select ok(not public.record_gift_open((select share_slug from g1)), 'a withdrawn gift is not counted');
select throws_ok($$update public.gifts set status = 'paid' where id = (select gift_id from g1)$$,
  '23514', null, 'revoked is terminal');

-- ---------- reconciliation + refunds -------------------------------------------
select pg_temp.as_user('41111111-1111-1111-1111-111111111111');
create temp table g2 on commit drop as
  select * from public.create_gift_draft('4a000000-0000-0000-0000-000000000002', 'Asha', 'Chotu', null, null);
grant select on g2 to authenticated, service_role;
select pg_temp.as_service();
insert into public.payments (gift_id, user_id, provider_order_id, amount_paise)
  values ((select gift_id from g2), '41111111-1111-1111-1111-111111111111', 'order_A2', 1900);
update public.gifts set status = 'awaiting_payment' where id = (select gift_id from g2);

select is(pg_temp.evt('reconcile:pay_ok2:captured', 'payment.captured', 'order_A2', 'pay_ok2', 1900, 'reconcile'), 'paid',
  'reconciliation pays a gift whose webhook was missed');
select is(pg_temp.evt('evt_late', 'payment.captured', 'order_A2', 'pay_ok2'), 'already_applied',
  'the late real webhook is then a no-op');
select is(pg_temp.evt('evt_refund', 'refund.processed', 'order_A2', 'pay_ok2', 1900, 'webhook', 'rfnd_1'), 'refunded',
  'refund.processed marks the payment refunded');
select results_eq(
  $$select p.status::text, p.provider_refund_id, g.status::text from public.payments p
    join public.gifts g on g.id = p.gift_id where p.provider_order_id = 'order_A2'$$,
  $$values ('refunded', 'rfnd_1', 'revoked')$$, 'a refunded gift is withdrawn');
select is(pg_temp.evt('evt_cap_after_refund', 'payment.captured', 'order_A2', 'pay_ok2'), 'stale',
  'a capture replayed after a refund is stale');

select * from finish();
rollback;
