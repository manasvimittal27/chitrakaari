-- =============================================================================
-- 0002 Row Level Security
-- RLS is ON for every public table. The service role bypasses RLS and is only
-- ever used from server code (src/lib/supabase/admin.ts).
--
-- Note: Supabase *anonymous* users (signInAnonymously) use the `authenticated`
-- role. The `anon` role below means "no session at all".
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.consents enable row level security;
alter table public.art_styles enable row level security;
alter table public.personas enable row level security;
alter table public.photos enable row level security;
alter table public.artworks enable row level security;
alter table public.outline_runs enable row level security;
alter table public.gifts enable row level security;
alter table public.payments enable row level security;
alter table public.webhook_events enable row level security;
alter table public.events enable row level security;
alter table public.reports enable row level security;

-- ---------- Defence in depth: the anon role gets nothing except catalogue reads
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select on public.art_styles, public.personas to anon;

-- ---------- Catalogue: public read of active rows, no client writes ----------
revoke insert, update, delete on public.art_styles, public.personas from authenticated;

create policy "art_styles: read active" on public.art_styles
  for select to anon, authenticated using (is_active);

create policy "personas: read active" on public.personas
  for select to anon, authenticated using (is_active);

-- ---------- profiles ---------------------------------------------------------
revoke delete on public.profiles from authenticated;
create policy "profiles: select own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles: insert own" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------- consents (append + revoke; never delete) -------------------------
revoke delete on public.consents from authenticated;
create policy "consents: select own" on public.consents
  for select to authenticated using (user_id = (select auth.uid()));
create policy "consents: insert own" on public.consents
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "consents: update own" on public.consents
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------- photos -----------------------------------------------------------
revoke delete on public.photos from authenticated;
create policy "photos: select own" on public.photos
  for select to authenticated using (user_id = (select auth.uid()));
create policy "photos: insert own" on public.photos
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "photos: update own" on public.photos
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------- artworks ---------------------------------------------------------
revoke delete on public.artworks from authenticated;
create policy "artworks: select own" on public.artworks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "artworks: insert own" on public.artworks
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and (photo_id is null or exists (
      select 1 from public.photos p where p.id = photo_id and p.user_id = (select auth.uid())
    ))
  );
create policy "artworks: update own" on public.artworks
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (photo_id is null or exists (
      select 1 from public.photos p where p.id = photo_id and p.user_id = (select auth.uid())
    ))
  );

-- ---------- outline_runs (ownership via parent artwork) ----------------------
revoke delete on public.outline_runs from authenticated;
create policy "outline_runs: select own" on public.outline_runs
  for select to authenticated using (exists (
    select 1 from public.artworks a where a.id = artwork_id and a.user_id = (select auth.uid())
  ));
create policy "outline_runs: insert own" on public.outline_runs
  for insert to authenticated with check (exists (
    select 1 from public.artworks a where a.id = artwork_id and a.user_id = (select auth.uid())
  ));
create policy "outline_runs: update own" on public.outline_runs
  for update to authenticated
  using (exists (select 1 from public.artworks a where a.id = artwork_id and a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.artworks a where a.id = artwork_id and a.user_id = (select auth.uid())));

-- ---------- gifts ------------------------------------------------------------
-- Never readable by anon. The public gift page reads through a server route
-- with the service role and returns only safe fields.
-- Column-level grants: a client may only write content fields. status, paid_at,
-- share_slug, open_count and first_opened_at are server-only, so nobody can
-- mark their own gift as paid.
revoke insert, update, delete on public.gifts from authenticated;
grant insert (artwork_id, sender_name, recipient_name, message, voice_note_path, reply_to_gift_id)
  on public.gifts to authenticated;
grant update (sender_name, recipient_name, message, voice_note_path)
  on public.gifts to authenticated;

create policy "gifts: select own" on public.gifts
  for select to authenticated using (sender_id = (select auth.uid()));
create policy "gifts: insert own" on public.gifts
  for insert to authenticated with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.artworks a where a.id = artwork_id and a.user_id = (select auth.uid())
    )
  );
create policy "gifts: update own" on public.gifts
  for update to authenticated
  using (sender_id = (select auth.uid()))
  with check (sender_id = (select auth.uid()));

-- ---------- payments: read own; writes only by the service role --------------
revoke insert, update, delete, truncate on public.payments from authenticated;
create policy "payments: select own" on public.payments
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------- webhook_events: service role only (no policies, no grants) -------
revoke all on public.webhook_events from authenticated;

-- ---------- events -----------------------------------------------------------
revoke update, delete on public.events from authenticated;
create policy "events: select own" on public.events
  for select to authenticated using (user_id = (select auth.uid()));
create policy "events: insert own" on public.events
  for insert to authenticated with check (user_id = (select auth.uid()));

-- ---------- reports ----------------------------------------------------------
revoke delete on public.reports from authenticated;
revoke update on public.reports from authenticated;
grant update (reason, details) on public.reports to authenticated;
create policy "reports: select own" on public.reports
  for select to authenticated using (reporter_id = (select auth.uid()));
create policy "reports: insert own" on public.reports
  for insert to authenticated with check (reporter_id = (select auth.uid()) and status = 'open');
create policy "reports: update own" on public.reports
  for update to authenticated
  using (reporter_id = (select auth.uid()))
  with check (reporter_id = (select auth.uid()));

-- Future tables must not silently become readable by anon.
alter default privileges in schema public revoke all on tables from anon;
