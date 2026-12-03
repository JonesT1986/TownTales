-- Dec 5, 2026 — private edit links for Honour Pages and family trees. NOT APPLIED YET. Apply AFTER 2026-12-03 and 2026-12-04.
-- No accounts: each order/tree gets a random secret (edit_key). It is emailed to the person who placed it and is never public.
-- Edits to something still being reviewed apply straight away. Edits to a PUBLISHED page/tree are saved as 'pending'
-- and only go live when a volunteer approves them (so nothing unchecked can appear on a page that was approved).
begin;

alter table public.honour_orders add column if not exists edit_key text not null default replace(gen_random_uuid()::text, '-', '');
alter table public.family_tree_orders add column if not exists edit_key text not null default replace(gen_random_uuid()::text, '-', '');
-- Edits to a published page/tree wait here (private: the public tables stay free of unreviewed text).
--   honour: {story, placed_by, photos}   tree: {title, placed_by, people}
create table if not exists public.pending_edits (
  target_id text primary key,                         -- 'hp_…' or 'ft_…'
  kind text not null check (kind in ('honour','tree')),
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.pending_edits enable row level security;
revoke all on public.pending_edits from anon, authenticated;

-- Used by the "send me my link again" form to limit how often one address can be emailed. No public access.
create table if not exists public.edit_link_requests (email text not null, at timestamptz not null default now());
create index if not exists edit_link_requests_email_idx on public.edit_link_requests (email, at);
alter table public.edit_link_requests enable row level security;
revoke all on public.edit_link_requests from anon, authenticated;

-- ---------- Honour Page ----------
create or replace function public.honour_edit_get(p_id text, p_key text) returns json
language plpgsql stable security definer set search_path = public as $$
declare h honour_pages%rowtype; o honour_orders%rowtype; v_name text; v_pend jsonb;
begin
  select * into h from honour_pages where id = p_id;
  select data into v_pend from pending_edits where target_id = p_id;
  select * into o from honour_orders where honour_id = p_id;
  if h.id is null or o.honour_id is null or p_key is null or o.edit_key <> p_key or h.status = 'declined' then
    return json_build_object('ok', false); end if;
  select name into v_name from memorials where id = h.memorial_id;
  return json_build_object('ok', true, 'id', h.id, 'town', h.town, 'memorial_id', h.memorial_id, 'name', v_name, 'tier', h.tier, 'status', h.status,
    'max_photos', honour_photo_limit(h.tier), 'has_pending', v_pend is not null,
    'story', case when v_pend is not null then v_pend->>'story' else h.story end,
    'placed_by', case when v_pend is not null then v_pend->>'placed_by' else h.placed_by end,
    'photos', case when v_pend is not null then coalesce(v_pend->'photos', '[]'::jsonb) else h.photos end);
end $$;

create or replace function public.honour_edit_save(p_id text, p_key text, p_story text, p_photos jsonb, p_placed_by text) returns json
language plpgsql security definer set search_path = public as $$
declare h honour_pages%rowtype; o honour_orders%rowtype; v_max int; v_photos jsonb := '[]'; p jsonb; v_story text; v_by text;
begin
  select * into h from honour_pages where id = p_id;
  select * into o from honour_orders where honour_id = p_id;
  if h.id is null or o.honour_id is null or p_key is null or o.edit_key <> p_key or h.status = 'declined' then
    return json_build_object('ok', false, 'error', 'This link isn''t working. Use "send me my link again" to get a new one.'); end if;
  v_max := honour_photo_limit(h.tier);
  if jsonb_typeof(p_photos) = 'array' then
    if jsonb_array_length(p_photos) > v_max then
      return json_build_object('ok', false, 'error', format('This option includes up to %s photo%s.', v_max, case when v_max = 1 then '' else 's' end)); end if;
    for p in select value from jsonb_array_elements(p_photos) loop
      if coalesce(p->>'url','') ~ '^https://zpqwrzsgpwwjrlbnfynn\.supabase\.co/storage/v1/object/public/honour/' then
        v_photos := v_photos || jsonb_build_array(jsonb_build_object('url', left(p->>'url', 500), 'caption', nullif(left(trim(coalesce(p->>'caption','')), 200), '')));
      end if;
    end loop;
  end if;
  v_story := nullif(left(trim(coalesce(p_story,'')), 6000), '');
  v_by := nullif(left(trim(coalesce(p_placed_by,'')), 200), '');
  if v_story is null and jsonb_array_length(v_photos) = 0 then
    return json_build_object('ok', false, 'error', 'Please keep their story or at least one photo.'); end if;
  if h.status = 'published' then
    insert into pending_edits (target_id, kind, data) values (p_id, 'honour', jsonb_build_object('story', v_story, 'placed_by', v_by, 'photos', v_photos))
      on conflict (target_id) do update set data = excluded.data, created_at = now();
    return json_build_object('ok', true, 'applied', false);
  end if;
  update honour_pages set story = v_story, placed_by = v_by, photos = v_photos where id = p_id;
  delete from pending_edits where target_id = p_id;
  return json_build_object('ok', true, 'applied', true);
end $$;

-- ---------- Family tree ----------
-- The cleaning rules from submit_family_tree, shared with editing. Returns {ok:true, people:[…]} or {ok:false, error}.
create or replace function public.family_clean_people(p_town text, p_people jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare el jsonb; v_clean jsonb := '[]'; v_ids text[] := '{}';
  v_pid text; v_name text; v_born int; v_died int; v_living boolean; v_mem text;
begin
  if jsonb_typeof(p_people) <> 'array' or jsonb_array_length(p_people) < 2 then return jsonb_build_object('ok', false, 'error', 'Add at least two people.'); end if;
  if jsonb_array_length(p_people) > 60 then return jsonb_build_object('ok', false, 'error', 'A tree can have up to 60 people.'); end if;
  for el in select value from jsonb_array_elements(p_people) loop
    v_pid := left(regexp_replace(coalesce(el->>'id',''), '[^a-z0-9]', '', 'g'), 12);
    v_name := left(trim(coalesce(el->>'name','')), 120);
    if v_pid = '' or v_name = '' or v_pid = any(v_ids) then return jsonb_build_object('ok', false, 'error', 'Every person needs a name.'); end if;
    v_ids := v_ids || v_pid;
    v_living := coalesce((el->>'living')::boolean, false);
    v_born := case when (el->>'born') ~ '^\d{4}$' and (el->>'born')::int between 1500 and 2100 then (el->>'born')::int end;
    v_died := case when not v_living and (el->>'died') ~ '^\d{4}$' and (el->>'died')::int between 1500 and 2100 then (el->>'died')::int end;
    if v_living then v_name := split_part(v_name, ' ', 1); end if;
    v_mem := nullif(left(trim(coalesce(el->>'memorial','')), 40), '');
    if v_mem is not null and not v_living and not exists (select 1 from memorials where id = v_mem and town = p_town and status = 'published') then v_mem := null; end if;
    if v_living then v_mem := null; end if;
    v_clean := v_clean || jsonb_build_array(jsonb_build_object('id', v_pid, 'name', v_name, 'born', v_born, 'died', v_died, 'living', v_living, 'memorial', v_mem,
      'parent', nullif(left(regexp_replace(coalesce(el->>'parent',''), '[^a-z0-9]', '', 'g'), 12), ''),
      'spouse', nullif(left(regexp_replace(coalesce(el->>'spouse',''), '[^a-z0-9]', '', 'g'), 12), '')));
  end loop;
  v_clean := (select coalesce(jsonb_agg(e || jsonb_build_object(
        'parent', case when (e->>'parent') = any(v_ids) and (e->>'parent') <> (e->>'id') then e->'parent' else null end,
        'spouse', case when (e->>'spouse') = any(v_ids) and (e->>'spouse') <> (e->>'id') then e->'spouse' else null end)), '[]') from jsonb_array_elements(v_clean) e);
  return jsonb_build_object('ok', true, 'people', v_clean);
end $$;
revoke all on function public.family_clean_people(text, jsonb) from public;   -- internal only

create or replace function public.tree_edit_get(p_id text, p_key text) returns json
language plpgsql stable security definer set search_path = public as $$
declare t family_trees%rowtype; o family_tree_orders%rowtype; v_pend jsonb;
begin
  select * into t from family_trees where id = p_id;
  select * into o from family_tree_orders where tree_id = p_id;
  select data into v_pend from pending_edits where target_id = p_id;
  if t.id is null or o.tree_id is null or p_key is null or o.edit_key <> p_key or t.status = 'declined' then return json_build_object('ok', false); end if;
  return json_build_object('ok', true, 'id', t.id, 'town', t.town, 'status', t.status, 'has_pending', v_pend is not null,
    'title', case when v_pend is not null then v_pend->>'title' else t.title end,
    'placed_by', case when v_pend is not null then v_pend->>'placed_by' else t.placed_by end,
    'people', case when v_pend is not null then v_pend->'people' else t.people end);
end $$;

create or replace function public.tree_edit_save(p_id text, p_key text, p_title text, p_placed_by text, p_people jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare t family_trees%rowtype; o family_tree_orders%rowtype; c jsonb; v_title text := left(trim(coalesce(p_title,'')), 120); v_by text := nullif(left(trim(coalesce(p_placed_by,'')), 200), '');
begin
  select * into t from family_trees where id = p_id;
  select * into o from family_tree_orders where tree_id = p_id;
  if t.id is null or o.tree_id is null or p_key is null or o.edit_key <> p_key or t.status = 'declined' then
    return json_build_object('ok', false, 'error', 'This link isn''t working. Use "send me my link again" to get a new one.'); end if;
  if v_title = '' then return json_build_object('ok', false, 'error', 'Please give the tree a title.'); end if;
  c := family_clean_people(t.town, p_people);
  if not (c->>'ok')::boolean then return json_build_object('ok', false, 'error', c->>'error'); end if;
  if t.status = 'published' then
    insert into pending_edits (target_id, kind, data) values (p_id, 'tree', jsonb_build_object('title', v_title, 'placed_by', v_by, 'people', c->'people'))
      on conflict (target_id) do update set data = excluded.data, created_at = now();
    return json_build_object('ok', true, 'applied', false);
  end if;
  update family_trees set title = v_title, placed_by = v_by, people = c->'people' where id = p_id;
  delete from pending_edits where target_id = p_id;
  return json_build_object('ok', true, 'applied', true);
end $$;

-- New trees use the shared cleaning rules (same behaviour as before).
create or replace function public.submit_family_tree(
  p_town text, p_title text, p_placed_by text, p_people jsonb, p_name text, p_email text, p_relationship text
) returns json language plpgsql security definer set search_path = public as $$
declare v_id text; c jsonb;
begin
  if not exists (select 1 from towns where slug = p_town and hidden = false) then return json_build_object('ok', false, 'error', 'We couldn''t find that town.'); end if;
  if coalesce(trim(p_title),'') = '' then return json_build_object('ok', false, 'error', 'Please give the tree a title, like "The Whitfield family".'); end if;
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_email),'') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return json_build_object('ok', false, 'error', 'Please enter your name and a working email address.'); end if;
  c := family_clean_people(p_town, p_people);
  if not (c->>'ok')::boolean then return json_build_object('ok', false, 'error', c->>'error'); end if;
  v_id := 'ft_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 24);
  insert into family_trees (id, town, title, placed_by, people) values (v_id, p_town, left(trim(p_title), 120), nullif(left(trim(p_placed_by), 200), ''), c->'people');
  insert into family_tree_orders (tree_id, submitter_name, submitter_email, relationship) values (v_id, left(trim(p_name), 120), lower(left(trim(p_email), 200)), nullif(left(trim(p_relationship), 80), ''));
  return json_build_object('ok', true, 'id', v_id);
end $$;

revoke all on function public.honour_edit_get(text,text), public.honour_edit_save(text,text,text,jsonb,text),
  public.tree_edit_get(text,text), public.tree_edit_save(text,text,text,text,jsonb) from public;
grant execute on function public.honour_edit_get(text,text), public.honour_edit_save(text,text,text,jsonb,text),
  public.tree_edit_get(text,text), public.tree_edit_save(text,text,text,text,jsonb) to anon, authenticated;
commit;
