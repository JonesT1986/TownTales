-- Dec 6, 2026 — Follow button: follow towns, RMs and memorial pages; in-app notifications; book-stage celebration emails.
-- APPLIED to production Dec 6 2026 (migrations follow_2026_12_06 + follow_rm_label_2026_12_06). Additive only; safe to run twice. Nothing here can block an upload: every trigger swallows its own errors.
--
-- follows            one row per (signed-in user, page). Owner-only (RLS).
-- page_changes       what changed on a page that somebody follows. Written by triggers ONLY when the page has followers.
-- book_stage_events  a town's book reached a stage (Book / Hardcover / Big Book goals, or the finished book).
-- book_stage_sent    which follower was emailed about which stage (once each).
-- follow_tick()      every 10 min (pg_cron): spots newly reached stages, then asks the follow-notify edge function to email.
begin;

create table if not exists public.follows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('town','rm','memorial')),
  ref text not null,                       -- town slug, rm slug, or memorial id
  label text not null,                     -- "Wapella", "RM of Martin No. 122", "Jane Doe"
  path text not null,                      -- where the page lives, set by follow_add (never by the browser)
  email_ok boolean not null default true,  -- book-stage emails
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  unique (user_id, kind, ref)
);
create index if not exists follows_target_idx on public.follows (kind, ref);
alter table public.follows enable row level security;
drop policy if exists follows_owner on public.follows;
create policy follows_owner on public.follows for select using (user_id = auth.uid());
revoke all on public.follows from anon, authenticated;
grant select on public.follows to authenticated;       -- writes go through the functions below

create table if not exists public.page_changes (
  id bigint generated always as identity primary key,
  kind text not null,
  ref text not null,
  what text not null,
  title text,
  created_at timestamptz not null default now()
);
create index if not exists page_changes_target_idx on public.page_changes (kind, ref, created_at desc);
alter table public.page_changes enable row level security;
revoke all on public.page_changes from anon, authenticated;

create table if not exists public.book_stage_events (
  id bigint generated always as identity primary key,
  town text not null references public.towns(slug) on update cascade on delete cascade,
  stage text not null check (stage in ('book','hardcover','big','ready')),
  reached_at timestamptz not null default now(),
  silent boolean not null default false,   -- baseline rows: a stage reached before anyone followed. Never emailed.
  unique (town, stage)
);
alter table public.book_stage_events enable row level security;
revoke all on public.book_stage_events from anon, authenticated;

create table if not exists public.book_stage_sent (
  event_id bigint not null references public.book_stage_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table public.book_stage_sent enable row level security;
revoke all on public.book_stage_sent from anon, authenticated;

-- ---------------------------------------------------------------- logging a change (only if someone follows the page)
create or replace function public.follow_log(p_kind text, p_ref text, p_what text, p_title text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_ref is null or p_ref = '' then return; end if;
  if exists (select 1 from follows where kind = p_kind and ref = p_ref) then
    insert into page_changes(kind, ref, what, title) values (p_kind, p_ref, p_what, left(coalesce(p_title, ''), 160));
  end if;
exception when others then null;   -- never get in the way of a save
end $$;

create or replace function public.follow_trg_items() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    perform follow_log('town', new.town, 'New history added', new.title);
    if new.rm is not null and new.rm <> '' then perform follow_log('rm', new.rm, 'New history added', new.title); end if;
  end if;
  return null;
exception when others then return null;
end $$;
drop trigger if exists follow_items on public.items;
create trigger follow_items after insert or update of status on public.items for each row execute function public.follow_trg_items();

create or replace function public.follow_trg_places() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    perform follow_log('rm', new.rm, 'New place added', new.name);
  end if;
  return null;
exception when others then return null;
end $$;
drop trigger if exists follow_rm_places on public.rm_places;
create trigger follow_rm_places after insert or update of status on public.rm_places for each row execute function public.follow_trg_places();

create or replace function public.follow_trg_sports() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    perform follow_log('town', new.town, case tg_table_name when 'teams' then 'New team added' else 'New athlete added' end, new.name);
  end if;
  return null;
exception when others then return null;
end $$;
drop trigger if exists follow_teams on public.teams;
create trigger follow_teams after insert or update of status on public.teams for each row execute function public.follow_trg_sports();
drop trigger if exists follow_athletes on public.athletes;
create trigger follow_athletes after insert or update of status on public.athletes for each row execute function public.follow_trg_sports();

-- Memorial pages: a photo, an Honour Page, or a life story note is added.
create or replace function public.follow_trg_memorial_photo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    perform follow_log('memorial', new.memorial_id, 'New photo added', new.caption);
  end if;
  return null;
exception when others then return null;
end $$;
drop trigger if exists follow_memorial_photos on public.memorial_photos;
create trigger follow_memorial_photos after insert or update of status on public.memorial_photos for each row execute function public.follow_trg_memorial_photo();

create or replace function public.follow_trg_honour() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    perform follow_log('memorial', new.memorial_id, 'An Honour Page was added', null);
  end if;
  return null;
exception when others then return null;
end $$;
drop trigger if exists follow_honour on public.honour_pages;
create trigger follow_honour after insert or update of status on public.honour_pages for each row execute function public.follow_trg_honour();

create or replace function public.follow_trg_memorial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.has_content is true and old.has_content is distinct from true then
    perform follow_log('memorial', new.id, 'A life story was added', null);
  elsif tg_op = 'UPDATE' and new.has_content is true and old.note is distinct from new.note then
    perform follow_log('memorial', new.id, 'The notes were updated', null);
  end if;
  return null;
exception when others then return null;
end $$;
drop trigger if exists follow_memorials on public.memorials;
create trigger follow_memorials after update of has_content, note on public.memorials for each row execute function public.follow_trg_memorial();

-- ---------------------------------------------------------------- the follow / unfollow / list functions (signed-in users only)
create or replace function public.follow_add(p_kind text, p_ref text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); v_label text; v_path text; n int; s jsonb;
begin
  if uid is null then return jsonb_build_object('ok', false, 'error', 'login'); end if;
  if p_kind = 'town' then
    select name, '/' || slug into v_label, v_path from towns where slug = p_ref and hidden = false;
  elsif p_kind = 'rm' then
    select coalesce(full_name,
             case when coalesce(kind_label, 'Rural Municipality') ilike 'rural municipality'
                  then 'RM of ' || name || coalesce(' No. ' || number, '')
                  else kind_label || ' of ' || name end),
           '/rm/' || slug into v_label, v_path from rms where slug = p_ref and hidden = false;
  elsif p_kind = 'memorial' then
    select name, '/' || town || '/remembrance/' || id into v_label, v_path from memorials where id = p_ref and status = 'published';
  else
    return jsonb_build_object('ok', false, 'error', 'Unknown page type.');
  end if;
  if v_label is null then return jsonb_build_object('ok', false, 'error', 'That page could not be found.'); end if;
  select count(*) into n from follows where user_id = uid;
  if n >= 300 and not exists (select 1 from follows where user_id = uid and kind = p_kind and ref = p_ref) then
    return jsonb_build_object('ok', false, 'error', 'You can follow up to 300 pages.');
  end if;
  insert into follows(user_id, kind, ref, label, path) values (uid, p_kind, p_ref, v_label, v_path)
    on conflict (user_id, kind, ref) do nothing;
  -- A town the user follows: note which book stages it has already reached, so only NEW stages bring an email.
  if p_kind = 'town' then
    begin
      s := book_progress(p_ref);
      insert into book_stage_events(town, stage, silent)
        select p_ref, e->>'key', true from jsonb_array_elements(coalesce(s->'levels', '[]'::jsonb)) e where (e->>'met')::boolean
        on conflict (town, stage) do nothing;
      if exists (select 1 from town_books where slug = p_ref) then
        insert into book_stage_events(town, stage, silent) values (p_ref, 'ready', true) on conflict (town, stage) do nothing;
      end if;
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('ok', true, 'label', v_label);
end $$;

create or replace function public.follow_remove(p_kind text, p_ref text) returns jsonb
language sql security definer set search_path = public as $$
  with d as (delete from follows where user_id = auth.uid() and kind = p_kind and ref = p_ref returning 1)
  select jsonb_build_object('ok', auth.uid() is not null);
$$;

create or replace function public.follow_set_email(p_kind text, p_ref text, p_on boolean) returns jsonb
language sql security definer set search_path = public as $$
  with u as (update follows set email_ok = coalesce(p_on, true) where user_id = auth.uid() and kind = p_kind and ref = p_ref returning 1)
  select jsonb_build_object('ok', auth.uid() is not null);
$$;

-- Is this page followed by me? (for the button)
create or replace function public.follow_state(p_kind text, p_ref text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('signed_in', auth.uid() is not null,
    'following', exists (select 1 from follows where user_id = auth.uid() and kind = p_kind and ref = p_ref));
$$;

-- Everything the bell needs: every followed page with what is new since the user last looked.
create or replace function public.follow_feed() returns jsonb
language sql stable security definer set search_path = public as $$
with me as (select * from follows where user_id = auth.uid()),
ch as (
  select me.id as fid, c.what, c.title, c.created_at, 'change' as type, null::text as stage
  from me join page_changes c on c.kind = me.kind and c.ref = me.ref and c.created_at > me.seen_at
  union all
  select me.id, 'The book reached a new stage', null, e.reached_at, 'stage', e.stage
  from me join book_stage_events e on me.kind = 'town' and e.town = me.ref and not e.silent and e.reached_at > me.seen_at
),
agg as (
  select fid, count(*) as n, max(created_at) as latest,
    (select jsonb_agg(jsonb_build_object('what', x.what, 'title', x.title, 'stage', x.stage, 'at', x.created_at) order by x.created_at desc)
       from (select * from ch c2 where c2.fid = ch.fid order by c2.created_at desc limit 4) x) as recent
  from ch group by fid
)
select coalesce(jsonb_build_object(
  'unseen', coalesce((select sum(n) from agg), 0),
  'follows', coalesce((select jsonb_agg(jsonb_build_object('kind', me.kind, 'ref', me.ref, 'label', me.label, 'path', me.path, 'email_ok', me.email_ok,
        'unseen', coalesce(agg.n, 0), 'latest', agg.latest, 'recent', coalesce(agg.recent, '[]'::jsonb)) order by agg.latest desc nulls last, me.created_at desc)
        from me left join agg on agg.fid = me.id), '[]'::jsonb)
), jsonb_build_object('unseen', 0, 'follows', '[]'::jsonb));
$$;

create or replace function public.follow_mark_seen(p_kind text default null, p_ref text default null) returns jsonb
language sql security definer set search_path = public as $$
  with u as (update follows set seen_at = now()
    where user_id = auth.uid() and (p_kind is null or kind = p_kind) and (p_ref is null or ref = p_ref) returning 1)
  select jsonb_build_object('ok', auth.uid() is not null);
$$;

-- ---------------------------------------------------------------- book stages → emails
-- Finds stages reached since the last check. Only towns somebody follows are checked (book_progress is not cheap).
create or replace function public.follow_check_book_stages() returns int
language plpgsql security definer set search_path = public as $$
declare t record; s jsonb; e jsonb; n int := 0; got int;
begin
  for t in select distinct ref from follows where kind = 'town' loop
    begin
      s := book_progress(t.ref);
      for e in select * from jsonb_array_elements(coalesce(s->'levels', '[]'::jsonb)) loop
        if (e->>'met')::boolean then
          insert into book_stage_events(town, stage) values (t.ref, e->>'key') on conflict (town, stage) do nothing;
          get diagnostics got = row_count; n := n + got;
        end if;
      end loop;
      if exists (select 1 from town_books where slug = t.ref) then
        insert into book_stage_events(town, stage) values (t.ref, 'ready') on conflict (town, stage) do nothing;
        get diagnostics got = row_count; n := n + got;
      end if;
    exception when others then null;
    end;
  end loop;
  return n;
end $$;

-- Who still needs a celebration email. Only followers who were already following when the stage was reached.
create or replace function public.follow_stage_pending(p_limit int default 40) returns table (
  event_id bigint, town_slug text, town_name text, stage text, user_id uuid, email text, name text, progress jsonb)
language sql security definer set search_path = public, auth as $$
  select e.id, e.town, t.name, e.stage, f.user_id, u.email::text,
         coalesce(nullif(u.raw_user_meta_data->>'name', ''), '')::text, book_progress(e.town)
  from book_stage_events e
  join towns t on t.slug = e.town
  join follows f on f.kind = 'town' and f.ref = e.town and f.email_ok and f.created_at <= e.reached_at
  join auth.users u on u.id = f.user_id and u.email is not null
  where not e.silent and e.reached_at > now() - interval '14 days'
    and not exists (select 1 from book_stage_sent s where s.event_id = e.id and s.user_id = f.user_id)
  order by e.reached_at, f.created_at
  limit greatest(1, least(p_limit, 100));
$$;

create or replace function public.follow_stage_mark(p_event bigint, p_user uuid) returns void
language sql security definer set search_path = public as $$
  insert into book_stage_sent(event_id, user_id) values (p_event, p_user) on conflict do nothing;
$$;

-- Runs from pg_cron. Needs two Vault secrets: follow_notify_url and follow_notify_key (see DEPLOY-2026-12-06-follow.md).
create or replace function public.follow_tick() returns void
language plpgsql security definer set search_path = public, vault as $$
declare v_url text; v_key text;
begin
  perform follow_check_book_stages();
  delete from page_changes where created_at < now() - interval '120 days';
  if exists (select 1 from follow_stage_pending(1)) then
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'follow_notify_url';
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'follow_notify_key';
    if v_url is not null and v_key is not null then
      perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', v_key), body := '{"action":"send"}'::jsonb);
    end if;
  end if;
exception when others then null;
end $$;

revoke all on function public.follow_log(text,text,text,text), public.follow_trg_items(), public.follow_trg_places(), public.follow_trg_sports(),
  public.follow_trg_memorial_photo(), public.follow_trg_honour(), public.follow_trg_memorial(),
  public.follow_check_book_stages(), public.follow_stage_pending(int), public.follow_stage_mark(bigint, uuid), public.follow_tick() from public, anon, authenticated;
revoke all on function public.follow_add(text,text), public.follow_remove(text,text), public.follow_set_email(text,text,boolean),
  public.follow_state(text,text), public.follow_feed(), public.follow_mark_seen(text,text) from public, anon;
grant execute on function public.follow_add(text,text), public.follow_remove(text,text), public.follow_set_email(text,text,boolean),
  public.follow_state(text,text), public.follow_feed(), public.follow_mark_seen(text,text) to authenticated;
grant execute on function public.follow_state(text,text) to anon;   -- so a signed-out visitor's button still works
grant execute on function public.follow_stage_pending(int), public.follow_stage_mark(bigint, uuid) to service_role;

commit;

-- Scheduling (run once, separately; see the deploy note):
--   select cron.schedule('follow-tick', '*/10 * * * *', 'select public.follow_tick()');
