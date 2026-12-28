-- Dec 28 2026: running out of AI credit no longer leaves timelines stuck for good.
-- Before: three "credit balance is too low" answers used up a town's three tries, so it was never rebuilt, even after a top-up.
-- Now: while the credit is out the nightly job tries ONE town. When that works, the stuck towns get their tries back
-- and rebuild 40 a night. Town office lookups also wait until a build has worked again.

create or replace function public.ai_credit_out() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(f.at > coalesce(o.at, '-infinity'::timestamptz), false)
  from (select max(timeline_error_at) at from towns where timeline_error ilike '%credit balance is too low%') f,
       (select max(timeline_built_at) at from towns where timeline_status = 'ready') o
$$;
revoke all on function public.ai_credit_out() from public, anon, authenticated;
grant execute on function public.ai_credit_out() to service_role;

create or replace function public.timeline_nightly_sweep(p_limit int default 40) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if ai_credit_out() then
    -- One town, the one that has waited longest, just to see whether the credit is back.
    update towns set rebuild_due_at = now() - interval '10 minutes' where slug = (
      select slug from towns where timeline_status = 'error' and rebuild_due_at is null
        and timeline_error ilike '%credit balance is too low%' order by timeline_error_at, slug limit 1);
    get diagnostics n = row_count;
    return n;
  end if;
  update towns set timeline_tries = 0
   where timeline_status = 'error' and timeline_tries > 0 and timeline_error ilike '%credit balance is too low%';
  perform refresh_town_rebuild_stats();
  with graded as (
    select t.slug, t.timeline_status, coalesce(s.uncovered, 0) as unc,
      timeline_grade(t.timeline_status, t.timeline_built_at, coalesce(s.items, 0), coalesce(s.uncovered, 0), coalesce(s.stale, 0),
        (s.newest is not null and (t.timeline_built_at is null or s.newest > t.timeline_built_at))) as g
    from towns t
    left join town_rebuild_stats s on s.slug = t.slug
    where t.rebuild_due_at is null and t.timeline_tries < 3
  ), pick as (
    select slug from graded where g = 'needs'
    order by (timeline_status = 'error'), unc desc, slug
    limit greatest(coalesce(p_limit, 40), 0)
  )
  update towns set rebuild_due_at = now() - interval '10 minutes' where slug in (select slug from pick);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.timeline_nightly_sweep(int) from public, anon, authenticated;
grant execute on function public.timeline_nightly_sweep(int) to service_role;

-- Town office lookups: same signal, instead of "an error in the last 26 hours".
do $$
declare d text := pg_get_functiondef('public.towns_research_sweep()'::regprocedure); d2 text;
begin
  d2 := replace(d, $q$if exists (select 1 from public.towns where timeline_error ilike '%credit balance is too low%' and timeline_error_at > now() - interval '26 hours') then$q$, 'if public.ai_credit_out() then');
  if d2 = d and d not like '%ai_credit_out%' then raise exception 'towns_research_sweep has changed; not patched'; end if;
  execute d2;
end $$;
