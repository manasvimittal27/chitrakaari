-- =============================================================================
-- 0007 Phase 4: gifts, payments (Razorpay), sharing and the public gift page
--
--   Payment state machine (one payments row per Razorpay order), ranked so that
--   out-of-order webhooks never move a row backwards:
--       created(0) < failed(1) < authorized(2) < captured(3) < refunded(4)
--
--   Gift state machine:
--       draft -> awaiting_payment -> paid -> sent -> opened
--       paid | sent | opened -> revoked (terminal)
--
--   A gift becomes `paid` ONLY inside apply_payment_event() (service role), fed by the
--   verified Razorpay webhook or by reconciliation against the Razorpay API. A trigger
--   refuses `paid` unless a captured payment row exists for the gift.
-- =============================================================================

-- ---------- gifts ------------------------------------------------------------
alter table public.gifts
  add column pending_reply_to_gift_id uuid references public.gifts (id) on delete set null,
  add column sent_at timestamptz,
  add column revoked_at timestamptz,
  add constraint gifts_paid_has_slug check (
    status not in ('paid', 'sent', 'opened') or (paid_at is not null and share_slug is not null)
  ),
  add constraint gifts_revoked_at check ((status = 'revoked') = (revoked_at is not null)),
  add constraint gifts_voice_note_owned check (
    voice_note_path is null
    or (starts_with(voice_note_path, sender_id::text || '/') and char_length(voice_note_path) <= 200)
  ),
  add constraint gifts_not_reply_to_self check (
    reply_to_gift_id is distinct from id and pending_reply_to_gift_id is distinct from id
  );

create index gifts_pending_reply_to_gift_id_idx on public.gifts (pending_reply_to_gift_id);

-- Clients no longer insert gifts directly: create_gift_draft() generates the share slug and
-- resolves a reply link server-side. Content stays client-editable until payment.
revoke insert on public.gifts from authenticated;
drop policy if exists "gifts: insert own" on public.gifts;

-- Allowed status transitions, for every role (service role included).
create or replace function public.gifts_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Content is locked once paid: the recipient sees exactly what was paid for and checked.
  if old.status not in ('draft', 'awaiting_payment') and (
    new.sender_name is distinct from old.sender_name
    or new.recipient_name is distinct from old.recipient_name
    or new.message is distinct from old.message
    or new.voice_note_path is distinct from old.voice_note_path
    or new.artwork_id is distinct from old.artwork_id
    or new.share_slug is distinct from old.share_slug
  ) then
    raise exception 'gift content is locked after payment' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'draft' and new.status in ('awaiting_payment', 'paid'))
      or (old.status = 'awaiting_payment' and new.status = 'paid')
      or (old.status = 'paid' and new.status in ('sent', 'opened', 'revoked'))
      or (old.status = 'sent' and new.status in ('opened', 'revoked'))
      or (old.status = 'opened' and new.status = 'revoked')
    ) then
      raise exception 'gift status % -> % is not allowed', old.status, new.status using errcode = '23514';
    end if;

    if new.status = 'paid' and not exists (
      select 1 from public.payments p where p.gift_id = new.id and p.status = 'captured'
    ) then
      raise exception 'a gift can only be paid with a captured payment' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger gifts_guard
  before update on public.gifts
  for each row execute function public.gifts_guard();

-- ---------- payments ---------------------------------------------------------
alter table public.payments
  add column failure_code text check (char_length(failure_code) <= 100),
  add column failure_reason text check (char_length(failure_reason) <= 500),
  add column provider_refund_id text unique check (char_length(provider_refund_id) <= 64),
  add column refunded_at timestamptz,
  add constraint payments_order_id_shape check (provider_order_id ~ '^[A-Za-z0-9_]{1,64}$'),
  add constraint payments_payment_id_shape check (
    provider_payment_id is null or provider_payment_id ~ '^[A-Za-z0-9_]{1,64}$'
  );

-- At most one open order per gift, so a double tap can never create two payable orders.
create unique index payments_one_open_per_gift
  on public.payments (gift_id)
  where status in ('created', 'failed', 'authorized');

create index payments_open_created_at_idx
  on public.payments (created_at)
  where status in ('created', 'failed', 'authorized');

-- ---------- webhook_events ---------------------------------------------------
alter table public.webhook_events
  add column event_type text check (char_length(event_type) <= 64),
  add column source text not null default 'webhook' check (source in ('webhook', 'reconcile')),
  add column outcome text check (char_length(outcome) <= 64),
  add column processed_at timestamptz,
  add constraint webhook_events_event_id_short check (char_length(event_id) <= 128);

-- ---------- moderation_decisions (server-side safety check of final.png) -----
create table public.moderation_decisions (
  id uuid primary key default gen_random_uuid(),
  artwork_id uuid not null references public.artworks (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  checker text not null check (char_length(checker) <= 64),
  model_version text not null check (char_length(model_version) <= 64),
  verdict text not null check (verdict in ('allow', 'block')),
  scores jsonb not null default '{}'::jsonb check (pg_column_size(scores) <= 1024),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.moderation_decisions is
  'Image-safety decisions on final paintings. Service role only; no client grants or policies.';

alter table public.moderation_decisions enable row level security;
revoke all on public.moderation_decisions from anon, authenticated;
create index moderation_decisions_artwork_idx on public.moderation_decisions (artwork_id, created_at desc);
create index moderation_decisions_user_id_idx on public.moderation_decisions (user_id);
create trigger set_updated_at before update on public.moderation_decisions
  for each row execute function public.set_updated_at();

-- ---------- create_gift_draft (sender, own artwork) --------------------------
-- One gift per artwork. Creates it, or updates its text while still unpaid.
-- share_slug: 9 random bytes as URL-safe base64 = 12 chars, 72 bits.
create or replace function public.create_gift_draft(
  p_artwork_id uuid,
  p_sender_name text,
  p_recipient_name text,
  p_message text,
  p_reply_slug text
)
returns table (gift_id uuid, share_slug text, status public.gift_status)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_artwork public.artworks%rowtype;
  v_gift public.gifts%rowtype;
  v_reply uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select * into v_artwork from public.artworks a where a.id = p_artwork_id and a.user_id = v_uid;
  if not found then
    raise exception 'artwork not found' using errcode = 'P0002';
  end if;
  if v_artwork.status <> 'completed' then
    raise exception 'artwork is not finished' using errcode = '22023';
  end if;

  if p_reply_slug is not null then
    select g.id into v_reply from public.gifts g
    where g.share_slug = p_reply_slug and g.status in ('paid', 'sent', 'opened') and g.sender_id <> v_uid;
  end if;

  select * into v_gift from public.gifts g where g.artwork_id = p_artwork_id for update;

  if not found then
    insert into public.gifts (artwork_id, sender_id, sender_name, recipient_name, message,
                              share_slug, pending_reply_to_gift_id)
    values (p_artwork_id, v_uid, p_sender_name, p_recipient_name, nullif(p_message, ''),
            translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/', '-_'), v_reply)
    returning * into v_gift;
  elsif v_gift.status in ('draft', 'awaiting_payment') then
    update public.gifts g
    set sender_name = p_sender_name,
        recipient_name = p_recipient_name,
        message = nullif(p_message, ''),
        pending_reply_to_gift_id = coalesce(v_reply, g.pending_reply_to_gift_id)
    where g.id = v_gift.id
    returning * into v_gift;
  end if;
  -- Paid or later: returned unchanged (the compose page then moves on to sending).

  return query select v_gift.id, v_gift.share_slug, v_gift.status;
end;
$$;

revoke all on function public.create_gift_draft(uuid, text, text, text, text) from public, anon;
grant execute on function public.create_gift_draft(uuid, text, text, text, text) to authenticated;

-- ---------- mark_gift_shared (sender: first share click) ---------------------
create or replace function public.mark_gift_shared(p_gift_id uuid)
returns public.gift_status
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_status public.gift_status;
begin
  select g.status into v_status from public.gifts g
  where g.id = p_gift_id and g.sender_id = auth.uid()
  for update;
  if not found then
    raise exception 'gift not found' using errcode = 'P0002';
  end if;
  if v_status = 'paid' then
    update public.gifts g set status = 'sent', sent_at = now() where g.id = p_gift_id;
    return 'sent';
  end if;
  return v_status;
end;
$$;

revoke all on function public.mark_gift_shared(uuid) from public, anon;
grant execute on function public.mark_gift_shared(uuid) to authenticated;

-- ---------- revoke_my_gift (sender) ------------------------------------------
create or replace function public.revoke_my_gift(p_gift_id uuid)
returns public.gift_status
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_status public.gift_status;
begin
  select g.status into v_status from public.gifts g
  where g.id = p_gift_id and g.sender_id = auth.uid()
  for update;
  if not found then
    raise exception 'gift not found' using errcode = 'P0002';
  end if;
  if v_status in ('paid', 'sent', 'opened') then
    update public.gifts g set status = 'revoked', revoked_at = now() where g.id = p_gift_id;
    return 'revoked';
  end if;
  if v_status = 'revoked' then
    return v_status;
  end if;
  raise exception 'only a paid gift can be withdrawn' using errcode = '22023';
end;
$$;

revoke all on function public.revoke_my_gift(uuid) from public, anon;
grant execute on function public.revoke_my_gift(uuid) to authenticated;

-- ---------- record_gift_open (service role; bots filtered in TS) ------------
create or replace function public.record_gift_open(p_slug text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.gifts g
  set open_count = g.open_count + 1,
      first_opened_at = coalesce(g.first_opened_at, now()),
      status = 'opened'
  where g.share_slug = p_slug and g.status in ('paid', 'sent', 'opened');
  return found;
end;
$$;

revoke all on function public.record_gift_open(text) from public, anon, authenticated;
grant execute on function public.record_gift_open(text) to service_role;

-- ---------- apply_payment_event (service role: webhook + reconciliation) -----
-- Records the event and applies it in ONE transaction. A duplicate event id changes
-- nothing; if applying fails, nothing is recorded and Razorpay's retry is processed.
-- Returns an outcome string the caller logs and acts on.
create or replace function public.apply_payment_event(
  p_event_id text,
  p_event_type text,
  p_source text,
  p_order_id text,
  p_payment_id text,
  p_amount integer,
  p_currency text,
  p_error_code text,
  p_error_reason text,
  p_refund_id text,
  p_payload jsonb
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event_row uuid;
  v_payment public.payments%rowtype;
  v_gift public.gifts%rowtype;
  v_outcome text;
begin
  insert into public.webhook_events (provider, event_id, event_type, source, payload)
  values ('razorpay', p_event_id, p_event_type, p_source, p_payload)
  on conflict (provider, event_id) do nothing
  returning id into v_event_row;

  if v_event_row is null then
    return 'duplicate';
  end if;

  select * into v_payment from public.payments p where p.provider_order_id = p_order_id for update;
  if not found and p_payment_id is not null then
    select * into v_payment from public.payments p where p.provider_payment_id = p_payment_id for update;
  end if;

  if v_payment.id is null then
    v_outcome := 'unknown_order';

  elsif p_event_type in ('payment.captured', 'order.paid') then
    if p_amount is distinct from 1900 or p_currency is distinct from 'INR' then
      v_outcome := 'amount_mismatch';
    elsif v_payment.status = 'refunded' then
      v_outcome := 'stale';
    elsif v_payment.status = 'captured' then
      v_outcome := case
        when p_payment_id is null or v_payment.provider_payment_id = p_payment_id then 'already_applied'
        else 'duplicate_capture'
      end;
    else
      update public.payments p
      set status = 'captured',
          provider_payment_id = coalesce(p_payment_id, p.provider_payment_id),
          failure_code = null,
          failure_reason = null,
          raw_event = p_payload
      where p.id = v_payment.id;

      select * into v_gift from public.gifts g where g.id = v_payment.gift_id for update;
      if v_gift.id is null then
        v_outcome := 'captured_no_gift';
      elsif v_gift.status in ('draft', 'awaiting_payment') then
        update public.gifts g
        set status = 'paid',
            paid_at = now(),
            reply_to_gift_id = g.pending_reply_to_gift_id
        where g.id = v_gift.id;
        v_outcome := 'paid';
      else
        -- Paid already through another order (two tabs). The caller refunds this capture.
        v_outcome := 'duplicate_capture';
      end if;
    end if;

  elsif p_event_type = 'payment.authorized' then
    if v_payment.status in ('created', 'failed') then
      update public.payments p set status = 'authorized', raw_event = p_payload where p.id = v_payment.id;
      v_outcome := 'authorized';
    else
      v_outcome := 'stale';
    end if;

  elsif p_event_type = 'payment.failed' then
    if v_payment.status in ('created', 'failed') then
      update public.payments p
      set status = 'failed',
          failure_code = left(p_error_code, 100),
          failure_reason = left(p_error_reason, 500),
          raw_event = p_payload
      where p.id = v_payment.id;
      v_outcome := 'failed';
    else
      v_outcome := 'stale';
    end if;

  elsif p_event_type = 'refund.processed' then
    if v_payment.status = 'captured' then
      update public.payments p
      set status = 'refunded', provider_refund_id = p_refund_id, refunded_at = now(), raw_event = p_payload
      where p.id = v_payment.id;
      -- Withdraw the gift unless another captured payment still pays for it.
      update public.gifts g
      set status = 'revoked', revoked_at = now()
      where g.id = v_payment.gift_id
        and g.status in ('paid', 'sent', 'opened')
        and not exists (
          select 1 from public.payments p2
          where p2.gift_id = g.id and p2.status = 'captured' and p2.id <> v_payment.id
        );
      v_outcome := 'refunded';
    elsif v_payment.status = 'refunded' then
      v_outcome := 'already_applied';
    else
      v_outcome := 'stale';
    end if;

  else
    v_outcome := 'ignored';
  end if;

  update public.webhook_events e set outcome = v_outcome, processed_at = now() where e.id = v_event_row;
  return v_outcome;
end;
$$;

revoke all on function public.apply_payment_event(text, text, text, text, text, integer, text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.apply_payment_event(text, text, text, text, text, integer, text, text, text, text, jsonb)
  to service_role;

-- ---------- reconciliation schedule (Supabase pg_cron + pg_net) -------------
-- Vercel Hobby only runs daily crons, so Postgres calls /api/cron/reconcile-payments every
-- 15 minutes. The URL and secret come from Supabase Vault:
--   select vault.create_secret('https://<site>/api/cron/reconcile-payments', 'reconcile_payments_url');
--   select vault.create_secret('<CRON_SECRET>', 'cron_secret');
-- With either secret missing the job does nothing. Skipped where the extensions are absent.
create or replace function public.invoke_reconcile_payments()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'reconcile_payments_url'$q$ into v_url;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'$q$ into v_secret;
  if v_url is null or v_secret is null then
    return;
  end if;
  execute $q$select net.http_get(url := $1, headers := $2, timeout_milliseconds := 30000)$q$
    using v_url, jsonb_build_object('Authorization', 'Bearer ' || v_secret);
end;
$$;

revoke all on function public.invoke_reconcile_payments() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron;
    perform cron.schedule('reconcile-payments', '*/15 * * * *', 'select public.invoke_reconcile_payments()');
  else
    raise notice 'pg_cron/pg_net not available: reconcile-payments schedule skipped';
  end if;
end;
$$;
