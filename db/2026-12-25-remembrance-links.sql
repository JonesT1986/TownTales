-- Dec 25 2026: remembrance pages for people whose cemetery isn't loaded. Safe to run twice. Run BEFORE the site change goes live.
-- 1. A family tree builder can send a person who has died to a town's remembrance pages (family_add_memorial). It waits for approval like any other.
-- 2. The family form can carry a typed cemetery name (submit_memorial, new last argument; old callers are unaffected).
-- 3. Possible matches between family entries and cemetery records, with merge (memorial_matches, memorial_merge). Admin only.

alter table public.memorials add column if not exists merged_into text references public.memorials(id) on delete set null;
create index if not exists memorials_merged_idx on public.memorials (merged_into) where merged_into is not null;

-- ---------- 2: typed cemetery name ----------
drop function if exists public.submit_memorial(text, text, text, text, text, text, text, text, text, text, text, text, text);
create or replace function public.submit_memorial(p_town text, p_cemetery_id text, p_name text, p_maiden_name text, p_birth_date_label text, p_birth_place text, p_death_date_label text, p_death_place text, p_note text, p_submitter_name text, p_submitter_email text, p_relationship text, p_attestation text, p_cemetery_name text default null)
returns json language plpgsql security definer set search_path to 'public' as $$
declare
  v_id text; v_cem text := nullif(trim(p_cemetery_id), ''); v_cem_name text; nz text := '';
begin
  if not exists (select 1 from towns where slug = p_town and not hidden) then
    return json_build_object('ok', false, 'error', 'Unknown town.');
  end if;
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_submitter_name),'') = ''
     or coalesce(trim(p_submitter_email),'') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     or coalesce(trim(p_attestation),'') = '' then
    return json_build_object('ok', false, 'error', 'Please fill in the name, your name, a valid email, and the source.');
  end if;
  if v_cem is not null then
    select name into v_cem_name from cemeteries where id = v_cem and town = p_town;
    if v_cem_name is null then v_cem := null; end if;
  end if;
  if v_cem is null then
    v_cem_name := nullif(left(regexp_replace(trim(coalesce(p_cemetery_name, '')), '\s+', ' ', 'g'), 120), '');
    -- typed the name of one that is loaded: use that one
    if v_cem_name is not null then
      select id, name into v_cem, v_cem_name from (
        select c.id, c.name, 0 o from cemeteries c where c.town = p_town and lower(trim(c.name)) = lower(v_cem_name)
        union all select null, v_cem_name, 1) x order by o limit 1;
    end if;
  end if;
  if exists (
    select 1 from memorials m
    where m.town = p_town and m.status in ('published','pending')
      and lower(trim(m.name)) = lower(trim(p_name))
      and coalesce(trim(m.birth_date_label), nz) = coalesce(trim(p_birth_date_label), nz)
      and coalesce(trim(m.death_date_label), nz) = coalesce(trim(p_death_date_label), nz)
      and coalesce(m.cemetery_id, nz) = coalesce(v_cem, nz)
  ) then
    return json_build_object('ok', false, 'duplicate', true,
      'error', 'This person is already listed (or waiting for review) with the same dates in this cemetery.');
  end if;
  v_id := 'm-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into memorials (id, town, cemetery_id, cemetery_name, name, maiden_name,
    birth_date_label, birth_place, death_date_label, death_place, note, tier, source, status)
  values (v_id, p_town, v_cem, v_cem_name, left(trim(p_name),200), nullif(left(trim(p_maiden_name),200),''),
    nullif(left(trim(p_birth_date_label),60),''), nullif(left(trim(p_birth_place),200),''),
    nullif(left(trim(p_death_date_label),60),''), nullif(left(trim(p_death_place),200),''),
    nullif(left(trim(p_note),1500),''), 'community',
    'Submitted by ' || left(trim(p_submitter_name),120)
      || coalesce(' (' || nullif(left(trim(p_relationship),80),'') || ')', '')
      || ' — ' || left(trim(p_attestation),500),
    'pending');
  insert into memorial_submissions (memorial_id, submitter_name, submitter_email, relationship, attestation)
  values (v_id, left(trim(p_submitter_name),120), lower(left(trim(p_submitter_email),200)),
          nullif(left(trim(p_relationship),80),''), left(trim(p_attestation),500));
  return json_build_object('ok', true, 'id', v_id);
end $$;
revoke all on function public.submit_memorial(text, text, text, text, text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.submit_memorial(text, text, text, text, text, text, text, text, text, text, text, text, text, text) to anon, authenticated, service_role;

-- ---------- 1: from a family tree ----------
create or replace function public.family_add_memorial(p_person uuid, p_town text, p_source text, p_relationship text default null, p_cemetery text default null)
returns json language plpgsql security definer set search_path to 'public' as $$
declare p family_people; t family_trees; em text; r json;
begin
  select * into p from family_people where id = p_person for update;
  if p.id is not null then select * into t from family_trees where id = p.tree; end if;
  if auth.uid() is null or t.id is null or t.owner is distinct from auth.uid() then
    return json_build_object('ok', false, 'error', 'Only the person who built this tree can do that.'); end if;
  if p.living then return json_build_object('ok', false, 'error', 'Remembrance pages are only for people who have died.'); end if;
  if p.memorial_id is not null and exists (select 1 from memorials where id = p.memorial_id and status in ('published', 'pending')) then
    return json_build_object('ok', false, 'error', 'This person already has a remembrance page, or one is waiting for approval.'); end if;
  if coalesce(trim(p_source), '') = '' then return json_build_object('ok', false, 'error', 'Please tell us how you know this.'); end if;
  select email into em from auth.users where id = auth.uid();
  if (select count(*) from memorial_submissions where submitter_email = lower(em) and created_at > now() - interval '1 day') >= 40 then
    return json_build_object('ok', false, 'error', 'That''s a lot of people for one day. Please send the rest tomorrow.'); end if;
  r := submit_memorial(p_town, null, concat_ws(' ', nullif(trim(p.given), ''), nullif(trim(p.surname), '')), p.maiden,
    p.born_label, p.born_place, p.died_label, p.died_place, null,
    coalesce(nullif(trim(t.owner_name), ''), 'the builder of ' || t.title), em, p_relationship, p_source, p_cemetery);
  if (r ->> 'ok')::boolean then update family_people set memorial_id = r ->> 'id' where id = p.id; end if;
  return r;
end $$;
revoke all on function public.family_add_memorial(uuid, text, text, text, text) from public, anon;
grant execute on function public.family_add_memorial(uuid, text, text, text, text) to authenticated;

-- Changed back to "living" before anyone approved it: take the request back, so a living person never gets a page.
create or replace function public.family_living_again() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.living and not old.living and new.memorial_id is not null then
    update memorials set status = 'declined' where id = new.memorial_id and status = 'pending'
      and exists (select 1 from memorial_submissions s join family_trees t on t.id = new.tree join auth.users u on u.id = t.owner
                  where s.memorial_id = new.memorial_id and s.submitter_email = lower(u.email));
  end if;
  return null;
end $$;
revoke all on function public.family_living_again() from public, anon, authenticated;
drop trigger if exists family_people_living_again on public.family_people;
create trigger family_people_living_again after update of living on public.family_people for each row execute function public.family_living_again();

-- Tell the tree's builder which people are still waiting for approval (patches the live function, so nothing newer in it is lost).
do $do$
declare d text := pg_get_functiondef('public.family_get(text)'::regprocedure); a text := '''history_town'', p.history_town,';
begin
  if position('memorial_waiting' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'family_get has changed: memorial_waiting not added'; end if;
  execute replace(d, a, '''memorial_waiting'', mine and exists (select 1 from memorials m where m.id = p.memorial_id and m.status = ''pending''),
          ' || a);
end $do$;

-- ---------- 3: possible matches and merge (admin only, used by the admin-hub function) ----------
create table if not exists public.memorial_not_same (family_id text not null references public.memorials(id) on delete cascade,
  record_id text not null references public.memorials(id) on delete cascade, created_at timestamptz not null default now(), primary key (family_id, record_id));
create table if not exists public.memorial_merges (id bigint generated always as identity primary key, kept text not null, merged text not null,
  before jsonb not null, created_at timestamptz not null default now()); -- both records as they were, so a wrong merge can be put back
alter table public.memorial_not_same enable row level security;
alter table public.memorial_merges enable row level security;
revoke all on public.memorial_not_same, public.memorial_merges from public, anon, authenticated;
grant all on public.memorial_not_same, public.memorial_merges to service_role;

-- "Smith, John Jr." and "John Smith" both become "john smith"
create or replace function public.mem_norm(n text) returns text language sql immutable set search_path to 'public' as $$
  select trim(regexp_replace(regexp_replace(regexp_replace(
    translate(lower(regexp_replace(coalesce(n, ''), '^\s*([^,]+),\s*(.+)$', '\2 \1')), 'àâäáãåçéèêëíìîïñóòôöõøúùûüýÿ’''"', 'aaaaaaceeeeiiiinoooooouuuuyy'),
    '[^a-z ]+', ' ', 'g'), '\m(jr|sr|mr|mrs|miss|dr|rev)\M', ' ', 'g'), '\s+', ' ', 'g'));
$$;
create or replace function public.mem_year(s text) returns int language sql immutable set search_path to 'public' as $$ select substring(s from '(1[6-9][0-9]{2}|20[0-9]{2})')::int $$;

create or replace view public.memorial_matches as
with fam as materialized (
  select m.*, mem_norm(m.name) n, mem_norm(m.maiden_name) mn, mem_year(m.birth_date_label) b, mem_year(m.death_date_label) d
  from memorials m where m.status in ('pending', 'published') and m.merged_into is null and exists (select 1 from memorial_submissions s where s.memorial_id = m.id)
), rec as materialized (
  select m.*, mem_norm(m.name) n, mem_norm(m.maiden_name) mn, mem_year(m.birth_date_label) b, mem_year(m.death_date_label) d
  from memorials m where m.town in (select town from fam) and m.status = 'published' and m.merged_into is null
    and not exists (select 1 from memorial_submissions s where s.memorial_id = m.id)
), pairs as (
  select f.id family_id, r.id record_id, f.town, f.status family_status,
    split_part(f.n, ' ', 1) = split_part(r.n, ' ', 1) and split_part(f.n, ' ', -1) = split_part(r.n, ' ', -1) same_name,
    f.b fb, f.d fd, r.b rb, r.d rd,
    jsonb_build_object('name', f.name, 'maiden', f.maiden_name, 'born', f.birth_date_label, 'died', f.death_date_label, 'cemetery', f.cemetery_name, 'source', f.source) family,
    jsonb_build_object('name', r.name, 'maiden', r.maiden_name, 'born', r.birth_date_label, 'died', r.death_date_label, 'cemetery', r.cemetery_name, 'source', r.source) record
  from fam f join rec r on r.town = f.town
  where position(' ' in f.n) > 0 and position(' ' in r.n) > 0
    -- last name: the same, close in spelling, or a maiden name
    and (split_part(f.n, ' ', -1) = split_part(r.n, ' ', -1) or split_part(r.n, ' ', -1) = nullif(f.mn, '') or split_part(f.n, ' ', -1) = nullif(r.mn, '')
      or extensions.similarity(split_part(f.n, ' ', -1), split_part(r.n, ' ', -1)) >= 0.33)
    -- first name: the same, an initial, close in spelling, or used as a middle name
    and (split_part(f.n, ' ', 1) = split_part(r.n, ' ', 1)
      or (least(length(split_part(f.n, ' ', 1)), length(split_part(r.n, ' ', 1))) = 1 and left(f.n, 1) = left(r.n, 1))
      or extensions.similarity(split_part(f.n, ' ', 1), split_part(r.n, ' ', 1)) >= 0.4
      or (' ' || r.n || ' ') like '% ' || split_part(f.n, ' ', 1) || ' %' or (' ' || f.n || ' ') like '% ' || split_part(r.n, ' ', 1) || ' %')
    and (f.d is null or r.d is null or abs(f.d - r.d) <= 2) and (f.b is null or r.b is null or abs(f.b - r.b) <= 3)
    and not exists (select 1 from memorial_not_same x where x.family_id = f.id and x.record_id = r.id)
)
select family_id, record_id, town, family_status, family, record,
  same_name and fd = rd and (fb = rb or fb is null or rb is null) is true as strong
from pairs where same_name or fd is not null and rd is not null or fb is not null and rb is not null;
revoke all on public.memorial_matches from public, anon, authenticated;
grant select on public.memorial_matches to service_role;

-- Same person: the family's page stays, with its photos, words and tree links, and takes the cemetery from the record. The record is hidden, never deleted.
create or replace function public.memorial_merge(p_family text, p_record text) returns json language plpgsql security definer set search_path to 'public' as $$
declare f memorials; r memorials; left_over int := 0;
begin
  perform 1 from memorials where id in (p_family, p_record) order by id for update;
  select * into f from memorials where id = p_family; select * into r from memorials where id = p_record;
  if f.id is null or r.id is null or f.id = r.id or f.town <> r.town or f.merged_into is not null or r.merged_into is not null
     or f.status not in ('pending', 'published') or r.status <> 'published'
     or not exists (select 1 from memorial_submissions where memorial_id = f.id) or exists (select 1 from memorial_submissions where memorial_id = r.id) then
    return json_build_object('ok', false, 'error', 'These two can no longer be merged. Refresh the list.'); end if;
  if exists (select 1 from honour_pages where memorial_id = f.id and status in ('paid', 'published')) and exists (select 1 from honour_pages where memorial_id = r.id and status in ('paid', 'published')) then
    return json_build_object('ok', false, 'error', 'Both have a paid Honour Page, so they can''t be merged automatically.'); end if;

  insert into memorial_merges (kept, merged, before) values (f.id, r.id, jsonb_build_object('family', to_jsonb(f), 'record', to_jsonb(r),
    'photos', (select jsonb_agg(id) from memorial_photos where memorial_id = r.id), 'words', (select jsonb_agg(id) from memorial_contributions where memorial_id = r.id),
    'honour', (select jsonb_agg(id) from honour_pages where memorial_id = r.id), 'tree_people', (select jsonb_agg(id) from family_people where memorial_id = r.id)));

  -- a page holds one free photo, one biography and one family list; the family's own comes first and the other stays with the hidden record
  update memorial_photos x set memorial_id = f.id where x.memorial_id = r.id
    and not (x.status = 'published' and exists (select 1 from memorial_photos y where y.memorial_id = f.id and y.status = 'published'));
  update memorial_contributions x set memorial_id = f.id where x.memorial_id = r.id
    and not (x.status = 'published' and exists (select 1 from memorial_contributions y where y.memorial_id = f.id and y.status = 'published' and y.kind = x.kind
      and (x.kind <> 'video' or (y.video_provider, y.video_id) is not distinct from (x.video_provider, x.video_id))));
  update honour_pages set memorial_id = f.id where memorial_id = r.id;
  update family_people set memorial_id = f.id where memorial_id = r.id;
  update follows x set ref = f.id, path = '/' || f.town || '/remembrance/' || f.id where x.kind = 'memorial' and x.ref = r.id
    and not exists (select 1 from follows y where y.user_id = x.user_id and y.kind = 'memorial' and y.ref = f.id);
  select (select count(*) from memorial_photos where memorial_id = r.id and status = 'published') + (select count(*) from memorial_contributions where memorial_id = r.id and status = 'published') into left_over;

  update memorials set merged_into = f.id, status = 'declined' where id = r.id;
  update memorials set status = 'published',
    cemetery_id = coalesce(r.cemetery_id, f.cemetery_id), cemetery_name = coalesce(nullif(r.cemetery_name, ''), f.cemetery_name),
    maiden_name = coalesce(nullif(f.maiden_name, ''), r.maiden_name), birth_place = coalesce(nullif(f.birth_place, ''), r.birth_place), death_place = coalesce(nullif(f.death_place, ''), r.death_place),
    -- the family's date, unless the record gives the same year in more detail
    birth_date_label = case when coalesce(f.birth_date_label, '') = '' or (mem_year(f.birth_date_label) = mem_year(r.birth_date_label) and f.birth_date_label ~ '^\s*\d{4}\s*$') then coalesce(nullif(r.birth_date_label, ''), f.birth_date_label) else f.birth_date_label end,
    death_date_label = case when coalesce(f.death_date_label, '') = '' or (mem_year(f.death_date_label) = mem_year(r.death_date_label) and f.death_date_label ~ '^\s*\d{4}\s*$') then coalesce(nullif(r.death_date_label, ''), f.death_date_label) else f.death_date_label end,
    note = coalesce(nullif(f.note, ''), r.note), source = f.source || '. Cemetery record: ' || r.source, source_url = coalesce(nullif(f.source_url, ''), r.source_url)
  where id = f.id;
  return json_build_object('ok', true, 'id', f.id, 'left_over', left_over);
end $$;
revoke all on function public.memorial_merge(text, text) from public, anon, authenticated;
grant execute on function public.memorial_merge(text, text) to service_role;

-- Loading the same cemetery again must not bring a merged record back.
create or replace function public.memorial_stay_merged() returns trigger language plpgsql set search_path to 'public' as $$
begin if new.merged_into is not null then new.status := 'declined'; end if; return new; end $$;
drop trigger if exists memorials_stay_merged on public.memorials;
create trigger memorials_stay_merged before update on public.memorials for each row execute function public.memorial_stay_merged();

-- Old links to a merged record go to the page that was kept.
create or replace function public.memorial_merged_to(p_id text) returns setof text language sql stable security definer set search_path to 'public' as $$
  select k.id from memorials m join memorials k on k.id = m.merged_into and k.status = 'published' where m.id = p_id;
$$;
revoke all on function public.memorial_merged_to(text) from public;
grant execute on function public.memorial_merged_to(text) to anon, authenticated, service_role;
