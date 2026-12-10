-- =============================================================================
-- 0005 Phase 1: photo intake
--   * consent kind for the 18+ declaration
--   * size guards on photo metadata (it must never be able to carry image bytes)
--   * Postgres-backed rate limiter (service role only)
--   * create_artwork_draft(): one transaction for photo metadata + artwork + consents,
--     SECURITY INVOKER so the caller's RLS policies apply
-- =============================================================================

alter type public.consent_kind add value if not exists 'age_18_plus';

-- ---------- photo metadata guards ---------------------------------------------
-- face_box is four numbers; quality is a handful of scores. Anything bigger is a bug or abuse.
alter table public.photos
  add constraint photos_face_box_small check (face_box is null or pg_column_size(face_box) <= 512),
  add constraint photos_quality_small check (quality is null or pg_column_size(quality) <= 2048),
  add constraint photos_dimensions_sane check (width <= 10000 and height <= 10000);

-- ---------- rate limiter ------------------------------------------------------
-- Fixed-window counters. One row per (key, window). Old windows are pruned opportunistically.
create table public.rate_limit_hits (
  key text not null check (char_length(key) between 1 and 200),
  window_start timestamptz not null,
  count integer not null default 0 check (count >= 0),
  primary key (key, window_start)
);
comment on table public.rate_limit_hits is
  'Fixed-window rate limit counters. Server-only: no client policies; use rate_limit_consume().';

alter table public.rate_limit_hits enable row level security;
-- Deliberately no policies: anon/authenticated can never read or write it.
revoke all on public.rate_limit_hits from anon, authenticated;

create index rate_limit_hits_window_idx on public.rate_limit_hits (window_start);

-- Atomically counts one hit for `p_key` in the current window and reports whether it is allowed.
-- A refused hit is not counted, so a blocked client cannot extend its own lockout.
create or replace function public.rate_limit_consume(p_key text, p_limit integer, p_window_seconds integer)
returns table (allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_count integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'rate_limit_consume: limit and window must be positive';
  end if;

  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into public.rate_limit_hits as r (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update
    set count = r.count + 1
    where r.count < p_limit
  returning r.count into v_count;

  -- Prune windows older than a day past this one (cheap, keeps the table tiny).
  if random() < 0.01 then
    delete from public.rate_limit_hits where window_start < now() - make_interval(secs => p_window_seconds) - interval '1 day';
  end if;

  if v_count is null then
    return query select false, 0, v_window + make_interval(secs => p_window_seconds);
  else
    return query select true, p_limit - v_count, v_window + make_interval(secs => p_window_seconds);
  end if;
end;
$$;

revoke all on function public.rate_limit_consume(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_consume(text, integer, integer) to service_role;

-- ---------- create_artwork_draft ---------------------------------------------
-- Runs as the caller (SECURITY INVOKER): every insert goes through the existing RLS policies.
-- p_artwork_id is generated on the device so IndexedDB can key the local intake by it;
-- a collision with someone else's id fails on the primary key, it never overwrites.
create or replace function public.create_artwork_draft(
  p_artwork_id uuid,
  p_subject_name text,
  p_relationship text,
  p_width integer,
  p_height integer,
  p_face_box jsonb,
  p_quality jsonb,
  p_consent_version text
)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_photo_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  insert into public.photos (user_id, width, height, face_box, quality)
  values (v_uid, p_width, p_height, p_face_box, p_quality)
  returning id into v_photo_id;

  insert into public.artworks (id, user_id, photo_id, subject_name, relationship, status)
  values (p_artwork_id, v_uid, v_photo_id, p_subject_name, p_relationship, 'draft');

  insert into public.consents (user_id, kind, version)
  values
    (v_uid, 'photo_permission'::public.consent_kind, p_consent_version),
    (v_uid, 'age_18_plus'::public.consent_kind, p_consent_version);

  return p_artwork_id;
end;
$$;

revoke all on function public.create_artwork_draft(uuid, text, text, integer, integer, jsonb, jsonb, text) from public, anon;
grant execute on function public.create_artwork_draft(uuid, text, text, integer, integer, jsonb, jsonb, text) to authenticated;
