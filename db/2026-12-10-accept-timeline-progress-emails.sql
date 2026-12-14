-- Dec 10 2026: "Accept the timeline" early orders, and 50/75/90/100% book progress emails.
-- NOT APPLIED YET. Apply only together with follow-notify v4 (it has the email wording for p50/p75/p90),
-- because follow_tick runs every 10 minutes and starts sending as soon as this is in.

-- 1. Accept the timeline: someone agrees to buy the book exactly as the timeline is today.
create table if not exists public.book_accepts (
  id uuid primary key default gen_random_uuid(),
  town text not null,
  name text not null,
  email text not null,
  pages integer not null default 0,
  progress jsonb,
  created_at timestamptz not null default now()
);
create index if not exists book_accepts_town on public.book_accepts(town, created_at desc);
alter table public.book_accepts enable row level security;
revoke all on public.book_accepts from anon, authenticated;

create or replace function public.accept_timeline(p_town text, p_name text, p_email text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_email text := lower(left(trim(coalesce(p_email,'')), 200)); v_name text := left(trim(coalesce(p_name,'')), 100); s jsonb; v_pages int;
begin
  if v_name = '' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'error', 'Please add your name and a real email.'); end if;
  if (select count(*) from book_accepts where email = v_email and created_at > now() - interval '1 day') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'Too many tries today. Please email towntalesinfo@gmail.com.'); end if;
  s := book_progress(p_town);
  if s is null then return jsonb_build_object('ok', false, 'error', 'No such town.'); end if;
  v_pages := coalesce((s->'levels'->0->>'have')::int, 0);
  insert into book_accepts(town, name, email, pages, progress) values (p_town, v_name, v_email, v_pages, s);
  return jsonb_build_object('ok', true, 'pages', v_pages);
end $$;
revoke all on function public.accept_timeline(text, text, text) from public;
grant execute on function public.accept_timeline(text, text, text) to anon, authenticated;

-- 2. Progress stages: p50/p75/p90 = share of the 64-page Book level's pages; 'book' (100%) = Book goal fully met.
create table if not exists public.book_interest_stage_sent (
  event_id bigint not null references public.book_stage_events(id) on delete cascade,
  email text not null,
  sent_at timestamptz not null default now(),
  primary key (event_id, email)
);
alter table public.book_interest_stage_sent enable row level security;
revoke all on public.book_interest_stage_sent from anon, authenticated;

-- 2a. Starting point: towns already past 50/75/90/100% are recorded SILENTLY, so nobody gets an email for a step
--     that happened before this went live. Only steps reached from now on are emailed.
do $$
declare t record; s jsonb; lv jsonb; pc numeric; st text;
begin
  for t in select distinct ref as town from follows where kind = 'town' union select distinct town from book_interest loop
    begin
      s := book_progress(t.town); if s is null then continue; end if;
      lv := s->'levels'->0; pc := 100.0 * (lv->>'have')::numeric / nullif((lv->>'pages')::numeric, 0);
      foreach st in array array['p50','p75','p90','book'] loop
        if (st = 'p50' and pc >= 50) or (st = 'p75' and pc >= 75) or (st = 'p90' and pc >= 90) or (st = 'book' and (lv->>'met')::boolean) then
          insert into book_stage_events(town, stage, silent) values (t.town, st, true) on conflict (town, stage) do nothing;
        end if;
      end loop;
    exception when others then null;
    end;
  end loop;
end $$;

create or replace function public.follow_check_book_stages()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare t record; s jsonb; e jsonb; n int := 0; got int; lv jsonb; pc numeric; top text; st text;
begin
  for t in select distinct ref as town from follows where kind = 'town' union select distinct town from book_interest loop
    begin
      s := book_progress(t.town);
      if s is null then continue; end if;
      lv := s->'levels'->0;
      pc := 100.0 * (lv->>'have')::numeric / nullif((lv->>'pages')::numeric, 0);
      top := case when (lv->>'met')::boolean then 'book' when pc >= 90 then 'p90' when pc >= 75 then 'p75' when pc >= 50 then 'p50' else null end;
      -- Only the highest new step is emailed; a lower step reached at the same moment is recorded silently.
      foreach st in array array['p50','p75','p90','book'] loop
        if (st = 'p50' and pc >= 50) or (st = 'p75' and pc >= 75) or (st = 'p90' and pc >= 90) or (st = 'book' and (lv->>'met')::boolean) then
          insert into book_stage_events(town, stage, silent) values (t.town, st, st <> top) on conflict (town, stage) do nothing;
          get diagnostics got = row_count; n := n + got;
        end if;
      end loop;
      for e in select * from jsonb_array_elements(coalesce(s->'levels', '[]'::jsonb)) loop
        if (e->>'met')::boolean and e->>'key' <> 'book' then
          insert into book_stage_events(town, stage) values (t.town, e->>'key') on conflict (town, stage) do nothing;
          get diagnostics got = row_count; n := n + got;
        end if;
      end loop;
      if exists (select 1 from town_books where slug = t.town) then
        insert into book_stage_events(town, stage) values (t.town, 'ready') on conflict (town, stage) do nothing;
        get diagnostics got = row_count; n := n + got;
      end if;
    exception when others then null;
    end;
  end loop;
  return n;
end $$;

-- People who asked for the book get p50/p75/p90/100% too (not big/ready: they already get the "it's ready" email).
-- Skipped if the same email follows the town with book emails on (no double copies), or is marked do-not-contact.
create or replace function public.book_interest_stage_pending(p_limit integer default 40)
returns table(event_id bigint, town_slug text, town_name text, stage text, email text, name text, unsub_token uuid, progress jsonb)
language sql security definer set search_path to 'public', 'auth' as $$
  select x.id, x.town, x.tname, x.stage, x.email, x.name, x.unsub_token, book_progress(x.town) from (
    select distinct on (e.id, lower(b.email)) e.id, e.town, t.name as tname, e.stage, lower(b.email) as email, b.name, b.unsub_token, e.reached_at
    from book_stage_events e
    join towns t on t.slug = e.town
    join book_interest b on b.town = e.town and b.updates_ok and b.created_at <= e.reached_at
    where not e.silent and e.stage in ('p50','p75','p90','book') and e.reached_at > now() - interval '14 days'
      and not exists (select 1 from book_interest_stage_sent s where s.event_id = e.id and s.email = lower(b.email))
      and not exists (select 1 from follows f join auth.users u on u.id = f.user_id where f.kind = 'town' and f.ref = e.town and f.email_ok and lower(u.email) = lower(b.email))
      and not exists (select 1 from people p where p.email = lower(b.email) and p.do_not_contact)
    order by e.id, lower(b.email), b.created_at
  ) x order by x.reached_at limit greatest(1, least(p_limit, 100));
$$;
create or replace function public.book_interest_stage_mark(p_event bigint, p_email text)
returns void language sql security definer set search_path to 'public' as $$
  insert into book_interest_stage_sent(event_id, email) values (p_event, lower(p_email)) on conflict do nothing;
$$;
revoke all on function public.book_interest_stage_pending(integer), public.book_interest_stage_mark(bigint, text) from public, anon, authenticated;
grant execute on function public.book_interest_stage_pending(integer), public.book_interest_stage_mark(bigint, text) to service_role;

create or replace function public.follow_tick()
returns void language plpgsql security definer set search_path to 'public', 'vault' as $$
declare v_url text; v_key text;
begin
  perform follow_check_book_stages();
  delete from page_changes where created_at < now() - interval '120 days';
  if exists (select 1 from follow_stage_pending(1)) or exists (select 1 from book_interest_stage_pending(1)) then
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'follow_notify_url';
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'follow_notify_key';
    if v_url is not null and v_key is not null then
      perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', v_key), body := '{"action":"send"}'::jsonb);
    end if;
  end if;
exception when others then null;
end $$;
