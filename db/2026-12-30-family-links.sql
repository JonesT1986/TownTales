-- Linking two family trees at the same person (Dec 30 2026). All new except family_notify_tick, which also looks for link emails.
-- Deploy the family-notify function first, then run this, then merge the site change.
-- One builder asks, the other says yes or no. Only a yes from both links the trees. Nothing is ever copied between trees.
create table if not exists public.family_links (
  id uuid primary key default gen_random_uuid(),
  from_tree uuid not null references public.family_trees(id) on delete cascade,
  from_person uuid not null references public.family_people(id) on delete cascade,
  to_tree uuid not null references public.family_trees(id) on delete cascade,
  to_person uuid not null references public.family_people(id) on delete cascade,
  status text not null default 'asked' check (status in ('asked', 'yes', 'no')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  asked_mail_at timestamptz,
  yes_mail_at timestamptz,
  check (from_tree <> to_tree)
);
create unique index if not exists family_links_pair_idx on public.family_links (least(from_person, to_person), greatest(from_person, to_person));
create index if not exists family_links_from_idx on public.family_links (from_tree, status);
create index if not exists family_links_to_idx on public.family_links (to_tree, status);
create index if not exists family_people_lastname_idx on public.family_people (mem_norm(surname)) where not living;
create index if not exists family_people_maidenname_idx on public.family_people (mem_norm(maiden)) where not living and maiden <> '';
alter table public.family_links enable row level security;
revoke all on public.family_links from anon, authenticated;

-- Do these two look like the same person? 0 = no. Same last or maiden name, a first name that fits, no years that disagree,
-- and something more: a year that agrees, the same remembrance page, or trees that share a town.
create or replace function public.family_alike(p family_people, q family_people) returns int language plpgsql stable set search_path = public as $$
declare g1 text := mem_norm(p.given); g2 text := mem_norm(q.given); f1 text; f2 text; pb int := coalesce(p.born_year, mem_year(p.born_label)); qb int := coalesce(q.born_year, mem_year(q.born_label));
  pd int := coalesce(p.died_year, mem_year(p.died_label)); qd int := coalesce(q.died_year, mem_year(q.died_label)); s int := 0; near boolean;
begin
  if p.living or q.living or g1 = '' or g2 = '' then return 0; end if;
  if p.memorial_id is not null and p.memorial_id = q.memorial_id then return 20; end if;
  if not (array_remove(array[mem_norm(p.surname), mem_norm(p.maiden)], '') && array_remove(array[mem_norm(q.surname), mem_norm(q.maiden)], '')) then return 0; end if;
  if abs(pb - qb) > 2 or abs(pd - qd) > 1 then return 0; end if;
  f1 := split_part(g1, ' ', 1); f2 := split_part(g2, ' ', 1);
  if f1 = f2 and length(f1) > 1 then s := 3;
  elsif (length(f1) > 1 and ' ' || g2 || ' ' like '% ' || f1 || ' %') or (length(f2) > 1 and ' ' || g1 || ' ' like '% ' || f2 || ' %') or (least(length(f1), length(f2)) = 1 and left(f1, 1) = left(f2, 1)) then s := 1;
  else return 0; end if;
  near := p.town = q.town or exists (select 1 from family_tree_towns a join family_tree_towns b on b.town = a.town where a.tree = p.tree and b.tree = q.tree);
  if pb is null or qb is null then if pd is null or qd is null then return case when s = 3 and near then 5 else 0 end; end if; end if;
  s := s + case when pb = qb then 3 when pb is not null and qb is not null then 1 else 0 end + case when pd = qd then 3 when pd is not null and qd is not null then 1 else 0 end + case when near then 2 else 0 end;
  return case when s >= 4 then s else 0 end;
end $$;

create or replace function public.family_link_person(p uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', q.id, 'name', trim(q.given || ' ' || q.surname), 'maiden', q.maiden, 'born', coalesce(nullif(q.born_label, ''), q.born_year::text), 'died', coalesce(nullif(q.died_label, ''), q.died_year::text), 'born_place', q.born_place,
    'slug', t.slug, 'title', t.title, 'owner_name', t.owner_name) from family_people q join family_trees t on t.id = q.tree where q.id = p;
$$;

-- Builder only, published trees only. state: asked = they are waiting for my answer, waiting = I asked, linked, maybe = looks alike and nobody has asked yet.
create or replace function public.family_links_mine(p_tree uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not family_owns(p_tree) or not exists (select 1 from family_trees where id = p_tree and status = 'published') then return '[]'::jsonb; end if;
  return (with old as (
      select l.id, case when l.from_tree = p_tree then l.from_person else l.to_person end mine, case when l.from_tree = p_tree then l.to_person else l.from_person end other,
        case when l.status = 'yes' then 'linked' when l.from_tree = p_tree then 'waiting' else 'asked' end state, 99 score
      from family_links l join family_people a on a.id = l.from_person join family_people b on b.id = l.to_person join family_trees o on o.id = case when l.from_tree = p_tree then l.to_tree else l.from_tree end
      where p_tree in (l.from_tree, l.to_tree) and l.status <> 'no' and o.status = 'published' and not a.living and not b.living limit 200),
    new as (
      select null::uuid id, x.mine, x.other, 'maybe' state, x.score from (
        select p.id mine, q.id other, family_alike(p, q) score from family_people p join family_people q on q.tree <> p.tree and not q.living
          and (mem_norm(q.surname) in (nullif(mem_norm(p.surname), ''), nullif(mem_norm(p.maiden), '')) or (q.maiden <> '' and mem_norm(q.maiden) in (nullif(mem_norm(p.surname), ''), nullif(mem_norm(p.maiden), ''))) or q.memorial_id = p.memorial_id)
        join family_trees t on t.id = q.tree and t.status = 'published' and t.owner is distinct from auth.uid()
        where p.tree = p_tree and not p.living) x
      where x.score > 0 and not exists (select 1 from family_links l where least(l.from_person, l.to_person) = least(x.mine, x.other) and greatest(l.from_person, l.to_person) = greatest(x.mine, x.other))
      order by x.score desc, x.mine, x.other limit 30)
    select coalesce(jsonb_agg(jsonb_build_object('link', id, 'state', state, 'person', mine, 'other', family_link_person(other)) order by array_position(array['asked', 'maybe', 'waiting', 'linked'], state), score desc), '[]'::jsonb) from (select * from old union all select * from new) z);
end $$;

-- Builder only. Yes asks the other builder, or accepts if they already asked. No says they're different people, takes back a question, or unlinks.
create or replace function public.family_link_say(p_person uuid, p_other uuid, p_yes boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare p family_people; q family_people; l family_links; asked_me boolean;
begin
  select * into p from family_people where id = p_person; select * into q from family_people where id = p_other;
  if p.id is null or auth.uid() is null or not family_owns(p.tree) then return jsonb_build_object('ok', false, 'error', 'Only the person who built this tree can do that.'); end if;
  if q.id is null or q.tree = p.tree or q.living or p.living or (select count(*) from family_trees where id in (p.tree, q.tree) and status = 'published') < 2 then
    return jsonb_build_object('ok', false, 'error', 'These two can''t be linked right now.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(least(p.id, q.id)::text || greatest(p.id, q.id)::text, 0));
  select * into l from family_links where least(from_person, to_person) = least(p.id, q.id) and greatest(from_person, to_person) = greatest(p.id, q.id) for update;
  asked_me := l.id is not null and l.to_person = p.id;
  if l.id is null then
    if coalesce(p_yes, false) then
      if family_alike(p, q) = 0 then return jsonb_build_object('ok', false, 'error', 'These two don''t look like the same person any more.'); end if;
      if (select count(*) from family_links k join family_trees t on t.id = k.from_tree where t.owner = auth.uid() and k.created_at > now() - interval '1 day' and k.status <> 'no') >= 20 then
        return jsonb_build_object('ok', false, 'error', 'That''s a lot for one day. Please do the rest tomorrow.'); end if;
    end if;
    insert into family_links (from_tree, from_person, to_tree, to_person, status, decided_at) values (p.tree, p.id, q.tree, q.id, case when coalesce(p_yes, false) then 'asked' else 'no' end, case when coalesce(p_yes, false) then null else now() end);
    return jsonb_build_object('ok', true, 'state', case when coalesce(p_yes, false) then 'waiting' else 'no' end);
  end if;
  if l.status = 'no' then return jsonb_build_object('ok', false, 'error', 'One of you already said these are different people.'); end if;
  if not coalesce(p_yes, false) then
    if l.status = 'asked' and not asked_me then delete from family_links where id = l.id; return jsonb_build_object('ok', true, 'state', 'maybe'); end if; -- took back my own question
    update family_links set status = 'no', decided_at = now() where id = l.id; return jsonb_build_object('ok', true, 'state', 'no'); end if;
  if l.status = 'asked' and asked_me then update family_links set status = 'yes', decided_at = now() where id = l.id; return jsonb_build_object('ok', true, 'state', 'linked'); end if;
  return jsonb_build_object('ok', true, 'state', case when l.status = 'yes' then 'linked' else 'waiting' end);
end $$;

-- Anyone: where else is this family? Only links both builders agreed to, between published trees, never anyone living.
create or replace function public.family_links_get(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('person', case when l.from_tree = t.id then l.from_person else l.to_person end, 'slug', o.slug, 'title', o.title, 'owner_name', o.owner_name) order by o.title), '[]'::jsonb)
  from family_trees t join family_links l on t.id in (l.from_tree, l.to_tree) and l.status = 'yes' join family_trees o on o.id = case when l.from_tree = t.id then l.to_tree else l.from_tree end
    join family_people a on a.id = l.from_person join family_people b on b.id = l.to_person
  where t.slug = p_slug and t.status = 'published' and o.status = 'published' and not a.living and not b.living;
$$;

-- Emails: one per tree at most once a day for questions, and one when the answer is yes. Sent by family-notify.
create or replace function public.family_links_pending() returns jsonb language sql stable security definer set search_path = public as $$
  with a as (select l.to_tree tree, array_agg(l.id) ids, count(*) n, min(trim(b.given || ' ' || b.surname)) name, min(f.owner_name) who from family_links l join family_people b on b.id = l.to_person join family_trees f on f.id = l.from_tree
      where l.status = 'asked' and l.asked_mail_at is null and l.created_at < now() - interval '5 minutes' and not exists (select 1 from family_links k where k.to_tree = l.to_tree and k.asked_mail_at > now() - interval '1 day') group by 1),
    y as (select l.from_tree tree, array_agg(l.id) ids, count(*) n, min(trim(b.given || ' ' || b.surname)) name, min(f.owner_name) who from family_links l join family_people b on b.id = l.from_person join family_trees f on f.id = l.to_tree
      where l.status = 'yes' and l.yes_mail_at is null and l.decided_at > now() - interval '7 days' group by 1)
  select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'ids', x.ids, 'n', x.n, 'name', x.name, 'who', x.who, 'slug', t.slug, 'title', t.title, 'owner', t.owner, 'owner_name', t.owner_name)), '[]'::jsonb)
  from (select 'asked' kind, * from a union all select 'yes', * from y) x join family_trees t on t.id = x.tree where t.status = 'published';
$$;
create or replace function public.family_links_mailed(p_kind text, p_ids uuid[]) returns void language sql security definer set search_path = public as $$
  update family_links set asked_mail_at = case when p_kind = 'asked' then now() else asked_mail_at end, yes_mail_at = case when p_kind = 'yes' then now() else yes_mail_at end where id = any(p_ids);
$$;
-- Same as before, plus: also wake family-notify when a link email is waiting.
create or replace function public.family_notify_tick() returns void language plpgsql security definer set search_path = public, vault as $$
declare v_url text; v_key text; p jsonb;
begin
  update family_suggestions set sent_at = now() where status = 'pending' and sent_at is null and created_at < now() - interval '24 hours';
  p := family_notify_pending();
  if jsonb_array_length(p -> 'invites') = 0 and jsonb_array_length(p -> 'reviews') = 0 and jsonb_array_length(family_links_pending()) = 0 then return; end if;
  select replace(decrypted_secret, 'follow-notify', 'family-notify') into v_url from vault.decrypted_secrets where name = 'follow_notify_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'follow_notify_key';
  if v_url is not null and v_key is not null then
    perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', v_key), body := '{"action":"send"}'::jsonb);
  end if;
end $$;
revoke all on function public.family_alike(family_people, family_people), public.family_link_person(uuid), public.family_links_mine(uuid), public.family_link_say(uuid, uuid, boolean), public.family_links_get(text), public.family_links_pending(), public.family_links_mailed(text, uuid[]), public.family_notify_tick() from public, anon, authenticated;
grant execute on function public.family_links_mine(uuid), public.family_link_say(uuid, uuid, boolean) to authenticated;
grant execute on function public.family_links_get(text) to anon, authenticated;
grant execute on function public.family_links_pending(), public.family_links_mailed(text, uuid[]) to service_role;
notify pgrst, 'reload schema';
