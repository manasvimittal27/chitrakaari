-- =============================================================================
-- 0004 Cleanup helpers for the stale-draft cron (service role only)
-- A "stale draft" is an artwork that is not completed, has no gift, and has not
-- been touched for the retention window. Selection and deletion re-check every
-- condition, so a gift created mid-run is never cascaded away.
-- =============================================================================

create or replace function public.find_stale_draft_artworks(cutoff timestamptz, max_rows integer default 200)
returns table (
  id uuid,
  user_id uuid,
  outline_path text,
  regions_path text,
  stroke_log_path text,
  preview_path text,
  final_path text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, a.user_id, a.outline_path, a.regions_path, a.stroke_log_path, a.preview_path, a.final_path
  from public.artworks a
  where a.status <> 'completed'
    and a.updated_at < cutoff
    and not exists (select 1 from public.gifts g where g.artwork_id = a.id)
  order by a.updated_at
  limit greatest(1, least(max_rows, 1000));
$$;

create or replace function public.delete_stale_draft_artworks(artwork_ids uuid[], cutoff timestamptz)
returns setof uuid
language sql
volatile
security invoker
set search_path = ''
as $$
  delete from public.artworks a
  where a.id = any (artwork_ids)
    and a.status <> 'completed'
    and a.updated_at < cutoff
    and not exists (select 1 from public.gifts g where g.artwork_id = a.id)
  returning a.id;
$$;

revoke all on function public.find_stale_draft_artworks(timestamptz, integer) from public, anon, authenticated;
revoke all on function public.delete_stale_draft_artworks(uuid[], timestamptz) from public, anon, authenticated;
grant execute on function public.find_stale_draft_artworks(timestamptz, integer) to service_role;
grant execute on function public.delete_stale_draft_artworks(uuid[], timestamptz) to service_role;
