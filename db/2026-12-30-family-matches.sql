-- "Is this your family?" (Dec 30 2026): people in a family tree who look like someone in Cemetery & Remembrance. Run once BEFORE merging the site change. All new.
-- Nothing is ever joined by itself: the person who built the tree says yes or no to each one.
create table if not exists public.family_not_match (
  person uuid not null references public.family_people(id) on delete cascade,
  memorial_id text not null references public.memorials(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (person, memorial_id)
);
alter table public.family_not_match enable row level security;
revoke all on public.family_not_match from anon, authenticated;
create index if not exists family_people_memorial_idx on public.family_people (memorial_id) where memorial_id is not null;

-- Builder only. Up to 3 records per person and 30 people. Never looks at anyone marked living.
-- Needs the same last name (or maiden name), a first name that fits, no years that disagree, and either a year that agrees or the same town.
create or replace function public.family_matches(p_tree uuid) returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null or not family_owns(p_tree) then return '[]'::jsonb; end if;
  return (with who as materialized (
      select p.id, p.given, p.surname, p.maiden, p.created_at, mem_norm(p.given) g, split_part(mem_norm(p.given), ' ', 1) g1, mem_norm(p.surname) s, mem_norm(p.maiden) mn,
        coalesce(p.born_year, mem_year(p.born_label)) b, coalesce(p.died_year, mem_year(p.died_label)) d, p.born_label, p.died_label, p.town
      from family_people p where p.tree = p_tree and not p.living and p.memorial_id is null and mem_norm(p.given) <> '' and length(mem_norm(p.surname) || mem_norm(p.maiden)) > 1),
    ln as (select id, s as l, trim(surname) as raw from who where length(s) > 1 union select id, mn, trim(maiden) from who where length(mn) > 1),
    rec as materialized (
      select ln.id pid, ln.l, m.id, m.town, m.name, m.cemetery_name, m.cemetery_id, m.birth_date_label, m.death_date_label, mem_norm(m.name) n, mem_norm(m.maiden_name) rm, mem_year(m.birth_date_label) b, mem_year(m.death_date_label) d
      from ln join memorials m on m.name ilike '%' || replace(replace(replace(ln.raw, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      where m.status = 'published' and m.merged_into is null),
    hit as (
      select distinct on (w.id, r.id) w.id person, r.*, w.created_at,
        (split_part(r.n, ' ', 1) = w.g1) as exact,
        (r.town = w.town or exists (select 1 from family_tree_towns ft where ft.tree = p_tree and ft.town = r.town)) as near,
        (case when split_part(r.n, ' ', 1) = w.g1 then 3 else 1 end) + (case when w.d = r.d then 3 when w.d is not null and r.d is not null then 1 else 0 end)
          + (case when w.b = r.b then 3 when w.b is not null and r.b is not null then 1 else 0 end)
          + (case when r.town = w.town or exists (select 1 from family_tree_towns ft where ft.tree = p_tree and ft.town = r.town) then 2 else 0 end)
          + (case when r.rm <> '' and r.rm = w.mn then 2 else 0 end) as score,
        (w.d is not null and r.d is not null) or (w.b is not null and r.b is not null) as years
      from who w join rec r on r.pid = w.id
      where right(r.n, length(r.l) + 1) = ' ' || r.l
        and (split_part(r.n, ' ', 1) = w.g1 or (length(w.g1) > 1 and (' ' || r.n || ' ') like '% ' || w.g1 || ' %' and split_part(r.n, ' ', 1) <> w.g1)
          or (least(length(split_part(r.n, ' ', 1)), length(w.g1)) = 1 and left(r.n, 1) = left(w.g1, 1)))
        and (w.d is null or r.d is null or abs(w.d - r.d) <= 1) and (w.b is null or r.b is null or abs(w.b - r.b) <= 2)
        and not exists (select 1 from family_not_match x where x.person = w.id and x.memorial_id = r.id)
        and not exists (select 1 from family_people q where q.tree = p_tree and q.memorial_id = r.id)),
    good as (select h.*, row_number() over (partition by person order by score desc, name, id) k from hit h where (years and (exact or score >= 4)) or (exact and near)),
    per as (select g.person, max(g.score) top, min(g.created_at) c, jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'born', g.birth_date_label, 'died', g.death_date_label, 'town', g.town,
        'town_name', (select t.name || ', ' || t.prov from towns t where t.slug = g.town), 'cemetery', coalesce(nullif(g.cemetery_name, ''), (select c.name from cemeteries c where c.id = g.cemetery_id))) order by g.k) recs
      from good g where g.k <= 3 group by g.person order by max(g.score) desc, min(g.created_at) limit 30)
    select coalesce(jsonb_agg(jsonb_build_object('person', person, 'records', recs) order by top desc, c), '[]'::jsonb) from per);
end $$;

-- Builder only. Yes links them and fills in only what the tree had left empty. No is remembered.
create or replace function public.family_match_decide(p_person uuid, p_memorial text, p_yes boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare p family_people; m memorials;
begin
  select * into p from family_people where id = p_person for update;
  if p.id is null or auth.uid() is null or not family_owns(p.tree) then return jsonb_build_object('ok', false, 'error', 'Only the person who built this tree can do that.'); end if;
  select * into m from memorials where id = p_memorial and status = 'published' and merged_into is null;
  if m.id is null then return jsonb_build_object('ok', false, 'error', 'That record isn''t there any more.'); end if;
  if not coalesce(p_yes, false) then insert into family_not_match (person, memorial_id) values (p.id, m.id) on conflict do nothing; return jsonb_build_object('ok', true); end if;
  if p.living then return jsonb_build_object('ok', false, 'error', 'This person is marked as living.'); end if;
  if p.memorial_id is not null then return jsonb_build_object('ok', false, 'error', 'This person is already connected to a remembrance page.'); end if;
  update family_people set memorial_id = m.id, town = coalesce(town, m.town),
    born_label = case when trim(born_label) = '' then left(coalesce(m.birth_date_label, ''), 40) else born_label end, born_year = coalesce(born_year, mem_year(case when trim(born_label) = '' then m.birth_date_label else born_label end)),
    died_label = case when trim(died_label) = '' then left(coalesce(m.death_date_label, ''), 40) else died_label end, died_year = coalesce(died_year, mem_year(case when trim(died_label) = '' then m.death_date_label else died_label end)),
    born_place = case when trim(born_place) = '' then left(coalesce(m.birth_place, ''), 120) else born_place end, died_place = case when trim(died_place) = '' then left(coalesce(m.death_place, ''), 120) else died_place end
    where id = p.id;
  return jsonb_build_object('ok', true);
end $$;

-- Anyone: which remembrance pages are on a published tree. One short list the site keeps for 5 minutes, so search engines reading thousands of pages don't each cost a lookup.
create or replace function public.memorial_trees() returns table (memorial_id text, slug text, title text, owner_name text) language sql stable security definer set search_path = public as $$
  select distinct p.memorial_id, t.slug, t.title, t.owner_name from family_people p join family_trees t on t.id = p.tree
  where p.memorial_id is not null and not p.living and t.status = 'published' order by 1, 3 limit 1000;
$$;
revoke all on function public.family_matches(uuid), public.family_match_decide(uuid, text, boolean), public.memorial_trees() from public, anon, authenticated;
grant execute on function public.family_matches(uuid), public.family_match_decide(uuid, text, boolean) to authenticated;
grant execute on function public.memorial_trees() to anon, authenticated;
notify pgrst, 'reload schema';
