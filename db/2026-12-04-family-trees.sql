-- Dec 4, 2026 — Family trees. NOT APPLIED YET. Additive only.
-- A family builds a tree (up to 60 people) from people they know. Anyone who rests in the town's records can be linked to
-- their remembrance record (so visitors can check the headstone photo). Living people are stored by first name + birth year only.
-- Free to submit; a volunteer checks it before it is public.
begin;

create table if not exists public.family_trees (
  id text primary key,                                   -- 'ft_' + 24 hex
  town text not null references public.towns(slug),
  title text not null,                                   -- e.g. "The Whitfield family"
  placed_by text,
  people jsonb not null default '[]',                    -- [{id,name,born,died,living,memorial,parent,spouse}]
  status text not null default 'pending' check (status in ('pending','published','declined')),
  created_at timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists family_trees_town_idx on public.family_trees (town, status);

create table if not exists public.family_tree_orders (   -- private contact details, no public access
  tree_id text primary key references public.family_trees(id) on delete cascade,
  submitter_name text not null,
  submitter_email text not null,
  relationship text,
  created_at timestamptz not null default now()
);

alter table public.family_trees enable row level security;
alter table public.family_tree_orders enable row level security;
grant select on public.family_trees to anon, authenticated;
revoke all on public.family_tree_orders from anon, authenticated;
drop policy if exists "public read published trees" on public.family_trees;
create policy "public read published trees" on public.family_trees for select using (status = 'published');

create or replace function public.submit_family_tree(
  p_town text, p_title text, p_placed_by text, p_people jsonb,
  p_name text, p_email text, p_relationship text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_id text; el jsonb; v_clean jsonb := '[]'; v_ids text[] := '{}';
  v_pid text; v_name text; v_born int; v_died int; v_living boolean; v_mem text; v_par text; v_sp text;
  n int := 0;
begin
  if not exists (select 1 from towns where slug = p_town and hidden = false) then
    return json_build_object('ok', false, 'error', 'We couldn''t find that town.'); end if;
  if coalesce(trim(p_title),'') = '' then return json_build_object('ok', false, 'error', 'Please give the tree a title, like "The Whitfield family".'); end if;
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_email),'') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return json_build_object('ok', false, 'error', 'Please enter your name and a working email address.'); end if;
  if jsonb_typeof(p_people) <> 'array' or jsonb_array_length(p_people) < 2 then
    return json_build_object('ok', false, 'error', 'Add at least two people.'); end if;
  if jsonb_array_length(p_people) > 60 then return json_build_object('ok', false, 'error', 'A tree can have up to 60 people.'); end if;

  -- pass 1: clean each person
  for el in select value from jsonb_array_elements(p_people) loop
    v_pid := left(regexp_replace(coalesce(el->>'id',''), '[^a-z0-9]', '', 'g'), 12);
    v_name := left(trim(coalesce(el->>'name','')), 120);
    if v_pid = '' or v_name = '' or v_pid = any(v_ids) then
      return json_build_object('ok', false, 'error', 'Every person needs a name.'); end if;
    v_ids := v_ids || v_pid;
    v_living := coalesce((el->>'living')::boolean, false);
    v_born := case when (el->>'born') ~ '^\d{4}$' and (el->>'born')::int between 1500 and 2100 then (el->>'born')::int end;
    v_died := case when not v_living and (el->>'died') ~ '^\d{4}$' and (el->>'died')::int between 1500 and 2100 then (el->>'died')::int end;
    if v_living then v_name := split_part(v_name, ' ', 1); end if;     -- living people: first name only
    v_mem := nullif(left(trim(coalesce(el->>'memorial','')), 40), '');
    if v_mem is not null and not v_living and not exists (select 1 from memorials where id = v_mem and town = p_town and status = 'published') then v_mem := null; end if;
    if v_living then v_mem := null; end if;
    v_clean := v_clean || jsonb_build_array(jsonb_build_object('id', v_pid, 'name', v_name, 'born', v_born, 'died', v_died,
      'living', v_living, 'memorial', v_mem,
      'parent', nullif(left(regexp_replace(coalesce(el->>'parent',''), '[^a-z0-9]', '', 'g'), 12), ''),
      'spouse', nullif(left(regexp_replace(coalesce(el->>'spouse',''), '[^a-z0-9]', '', 'g'), 12), '')));
  end loop;
  -- pass 2: parent / spouse must point at someone in the list (and not at themselves)
  v_clean := (select coalesce(jsonb_agg(
      e || jsonb_build_object(
        'parent', case when (e->>'parent') = any(v_ids) and (e->>'parent') <> (e->>'id') then e->'parent' else null end,
        'spouse', case when (e->>'spouse') = any(v_ids) and (e->>'spouse') <> (e->>'id') then e->'spouse' else null end)
    ), '[]') from jsonb_array_elements(v_clean) e);

  v_id := 'ft_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 24);
  insert into family_trees (id, town, title, placed_by, people)
  values (v_id, p_town, left(trim(p_title), 120), nullif(left(trim(p_placed_by), 200), ''), v_clean);
  insert into family_tree_orders (tree_id, submitter_name, submitter_email, relationship)
  values (v_id, left(trim(p_name), 120), lower(left(trim(p_email), 200)), nullif(left(trim(p_relationship), 80), ''));
  return json_build_object('ok', true, 'id', v_id);
end $$;

revoke all on function public.submit_family_tree(text,text,text,jsonb,text,text,text) from public;
grant execute on function public.submit_family_tree(text,text,text,jsonb,text,text,text) to anon, authenticated;
commit;
