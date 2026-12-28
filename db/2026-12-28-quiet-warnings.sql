-- Dec 28 2026: numbers for the top of the morning summary, and far fewer calls to api/contact. Safe to run twice.
create or replace function public.tt_quiet_stats() returns jsonb
language sql stable security definer set search_path = public as $$
  with u as (
    select created_at from items where origin = 'community' and coalesce(external_id, '') not like 'clip:%'
    union all select created_at from clippings
    union all select created_at from memorial_photos
    union all select created_at from memorial_contributions
    union all select m.created_at from memorials m join memorial_submissions s on s.memorial_id = m.id
    union all select created_at from book_uploads
  )
  select jsonb_build_object(
    'uploads_24h', (select count(*) from u where created_at > now() - interval '24 hours'),
    'uploads_3d', (select count(*) from u where created_at > now() - interval '3 days'),
    'uploads_7d', (select count(*) from u where created_at > now() - interval '7 days'),
    'last_upload_at', (select max(created_at) from u),
    'trees_24h', (select count(*) from family_trees where created_at > now() - interval '24 hours'),
    'trees_7d', (select count(*) from family_trees where created_at > now() - interval '7 days'),
    'upload_errors_24h', (select coalesce(jsonb_agg(jsonb_build_object('step', x.step, 'n', x.n, 'towns', x.towns) order by x.n desc), '[]')
                          from (select step, count(*) n, string_agg(distinct town, ', ') towns from upload_errors where created_at > now() - interval '24 hours' group by step) x),
    'photos_waiting', (select count(*) from found_photos where status = 'pending'),
    'ai_out_of_credit', (select count(*) from towns where timeline_status = 'error' and timeline_error ilike '%credit balance is too low%' and not coalesce(hidden, false))
  );
$$;
revoke all on function public.tt_quiet_stats() from public, anon, authenticated;

-- The morning summary gets these along with everything it already had.
do $$ declare d text := pg_get_functiondef('public.tt_digest(text, integer)'::regprocedure); begin
  if position('tt_quiet_stats' in d) = 0 then
    if position('return out;' in d) = 0 then raise exception 'tt_digest has changed; add tt_quiet_stats by hand'; end if;
    execute replace(d, 'return out;', 'return out || public.tt_quiet_stats();');
  end if;
end $$;

-- api/contact looks up town offices, 60 a day at most. This sweep used to call it 10 times every 5 minutes (2,880 a day) even
-- after the 60 were used up. Now it only asks for what is left today, and waits while the AI account has no credit
-- (each failed try counted against the town, so towns were being marked "not found" without ever being looked up).
do $$ declare d text := pg_get_functiondef('public.towns_research_sweep()'::regprocedure); begin
  if position('v_left' in d) = 0 then
    if (length(d) - length(replace(d, 'limit 10 loop', ''))) / length('limit 10 loop') <> 2 or position('/functions/v1/api/contact' in d) = 0 then raise exception 'towns_research_sweep has changed; edit by hand'; end if;
    d := replace(d, 'declare r record;', 'declare r record; v_left int;');
    d := replace(d, '  for r in select slug from public.towns where contact_status = ''queued''',
      '  select greatest(0, 60 - count(*)) into v_left from public.towns where contact_checked_at >= now() - interval ''24 hours'';' || chr(10) ||
      '  if exists (select 1 from public.towns where timeline_error ilike ''%credit balance is too low%'' and timeline_error_at > now() - interval ''26 hours'') then v_left := 0; end if;' || chr(10) ||
      '  for r in select slug from public.towns where contact_status = ''queued''');
    d := left(d, position('v_left from public.towns' in d)) || replace(substr(d, position('v_left from public.towns' in d) + 1), 'limit 10 loop', 'limit least(10, v_left) loop');
    execute d;
  end if;
end $$;
