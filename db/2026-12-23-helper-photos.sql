-- Dec 23 2026: relatives invited to a tree can add and remove family photos once the tree has the paid photo pack.
-- Nothing changes until the person who built the tree accepts it, the same as every other suggestion.
-- Run AFTER 2026-12-23-family-photo-limit.sql (uses its tables). Safe to run twice.
-- Also fixes a bug: accepting a new person with no sex given failed, because empty was turned into null in a column that can't be null.
alter table public.family_suggestions drop constraint if exists family_suggestions_kind_check;
alter table public.family_suggestions add constraint family_suggestions_kind_check check (kind in ('add', 'edit', 'remove', 'photo_add', 'photo_remove'));

create or replace function public.family_photos_paid(p_tree uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from family_photo_packs where tree = p_tree);
$$;
revoke all on function public.family_photos_paid(uuid) from public, anon, authenticated;

-- Spaces, for the builder and for joined helpers. "waiting" = photos helpers have picked that the builder hasn't decided on.
create or replace function public.family_photo_room(p_tree uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('used', (select count(*) from family_photos f where f.tree = t.id), 'limit', family_photo_limit(t.id), 'paid', family_photos_paid(t.id),
    'waiting', (select count(*) from family_suggestions s where s.tree = t.id and s.kind = 'photo_add' and s.status = 'pending'))
  from family_trees t where t.id = p_tree and auth.uid() is not null and (t.owner = auth.uid() or family_helps(t.id));
$$;
revoke all on function public.family_photo_room(uuid) from public, anon;
grant execute on function public.family_photo_room(uuid) to authenticated;

-- A helper picks a photo to add ({url, caption, year, people:[ids]}) or asks to remove one ({photo: id}).
create or replace function public.family_suggest_photo(p_tree uuid, p_kind text, p_data jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb; nm text; u text := coalesce(p_data ->> 'url', ''); ph uuid; r jsonb;
begin
  if auth.uid() is null or not family_helps(p_tree) then return jsonb_build_object('ok', false, 'error', 'You are not a helper on this tree.'); end if;
  if not family_photos_paid(p_tree) then return jsonb_build_object('ok', false, 'error', 'Adding photos together opens up once this tree has the photo pack.'); end if;
  perform pg_advisory_xact_lock(hashtext('family_photos:' || p_tree::text));
  if (select count(*) from family_suggestions where tree = p_tree and by_user = auth.uid() and status = 'pending') >= 100 then return jsonb_build_object('ok', false, 'error', 'You already have 100 suggestions waiting. Please wait for the builder to review them.'); end if;
  if p_kind = 'photo_add' then
    -- only a photo this helper uploaded to their own folder
    if u !~ ('^https://zpqwrzsgpwwjrlbnfynn\.supabase\.co/storage/v1/object/public/family/' || auth.uid()::text || '/[A-Za-z0-9._-]+$') then return jsonb_build_object('ok', false, 'error', 'That photo did not upload properly. Please try again.'); end if;
    r := family_photo_room(p_tree);
    if (r ->> 'used')::int + (r ->> 'waiting')::int >= (r ->> 'limit')::int then return jsonb_build_object('ok', false, 'error', 'There are no photo spaces left on this tree.'); end if;
    d := jsonb_build_object('url', u, 'caption', left(trim(coalesce(p_data ->> 'caption', '')), 200), 'year', left(trim(coalesce(p_data ->> 'year', '')), 30),
      'people', coalesce((select jsonb_agg(p.id) from family_people p where p.tree = p_tree and p.id::text in (select jsonb_array_elements_text(case when jsonb_typeof(p_data -> 'people') = 'array' then p_data -> 'people' else '[]'::jsonb end))), '[]'::jsonb));
  elsif p_kind = 'photo_remove' then
    select id into ph from family_photos where tree = p_tree and id::text = p_data ->> 'photo';
    if ph is null then return jsonb_build_object('ok', false, 'error', 'That photo is no longer on the tree.'); end if;
    if exists (select 1 from family_suggestions where tree = p_tree and kind = 'photo_remove' and status = 'pending' and data ->> 'photo' = ph::text) then return jsonb_build_object('ok', false, 'error', 'Someone has already asked to remove that photo.'); end if;
    d := jsonb_build_object('photo', ph);
  else return jsonb_build_object('ok', false, 'error', 'Unknown change.'); end if;
  select coalesce(nullif(raw_user_meta_data ->> 'name', ''), split_part(email, '@', 1)) into nm from auth.users where id = auth.uid();
  insert into family_suggestions (tree, by_user, by_name, kind, data) values (p_tree, auth.uid(), left(nm, 80), p_kind, d);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.family_suggest_photo(uuid, text, jsonb) from public, anon;
grant execute on function public.family_suggest_photo(uuid, text, jsonb) to authenticated;

-- Family photos: joined helpers now see all of them, like they see all the people. Visitors still never see a photo that shows someone living.
create or replace function public.family_photos_get(p_slug text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t family_trees; mine boolean;
begin
  select * into t from family_trees where slug = p_slug;
  if not found then return '[]'::jsonb; end if;
  mine := coalesce(auth.uid() is not null and (t.owner = auth.uid() or (t.status <> 'hidden' and family_helps(t.id))), false);
  if t.status <> 'published' and not mine then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'url', f.url, 'caption', f.caption, 'year', f.year_label,
      'people', coalesce((select jsonb_agg(fp.person) from family_photo_people fp where fp.photo = f.id), '[]'::jsonb)) order by f.created_at)
    from family_photos f where f.tree = t.id
      and (mine or not exists (select 1 from family_photo_people fp join family_people p on p.id = fp.person where fp.photo = f.id and p.living))), '[]'::jsonb);
end $$;

-- Both lists now carry the picture for a "remove this photo" suggestion.
create or replace function family_suggestions_list(p_tree uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is not null and family_owns(p_tree) then coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'by', s.by_name, 'at', s.created_at, 'data', s.data, 'person', s.person,
      'photo', (select jsonb_build_object('url', f.url, 'caption', f.caption) from family_photos f where s.kind = 'photo_remove' and f.id::text = s.data ->> 'photo'),
      'person_name', (select trim(coalesce(p.given, '') || ' ' || coalesce(p.surname, '')) from family_people p where p.id = s.person),
      'before', (select to_jsonb(p) - 'tree' - 'created_at' - 'updated_at' - 'photo_url' from family_people p where p.id = s.person)) order by s.created_at)
    from family_suggestions s where s.tree = p_tree and s.status = 'pending' and s.sent_at is not null), '[]'::jsonb) else '[]'::jsonb end;
$$;

create or replace function family_my_unsent(p_tree uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is not null and family_helps(p_tree) then coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'data', s.data, 'person', s.person,
    'photo', (select jsonb_build_object('url', f.url, 'caption', f.caption) from family_photos f where s.kind = 'photo_remove' and f.id::text = s.data ->> 'photo'),
      'person_name', (select trim(coalesce(p.given, '') || ' ' || coalesce(p.surname, '')) from family_people p where p.id = s.person)) order by s.created_at)
    from family_suggestions s where s.tree = p_tree and s.by_user = auth.uid() and s.status = 'pending' and s.sent_at is null), '[]'::jsonb) else '[]'::jsonb end;
$$;

-- The builder accepts or declines. Accepting makes the change.
create or replace function family_suggestion_decide(p_id uuid, p_accept boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare s family_suggestions; d jsonb; v_photo uuid;
begin
  select * into s from family_suggestions where id = p_id and status = 'pending';
  if not found or s.sent_at is null or auth.uid() is null or not family_owns(s.tree) then return jsonb_build_object('ok', false, 'error', 'That suggestion is no longer waiting.'); end if;
  if p_accept then
    d := s.data;
    if s.kind = 'add' then
      insert into family_people (tree, given, surname, maiden, sex, born_label, born_year, born_place, died_label, died_year, died_place, living, bio, parent1, parent2)
      values (s.tree, d ->> 'given', coalesce(d ->> 'surname', ''), coalesce(d ->> 'maiden', ''), coalesce(d ->> 'sex', ''), coalesce(d ->> 'born_label', ''), (d ->> 'born_year')::int, coalesce(d ->> 'born_place', ''), coalesce(d ->> 'died_label', ''), (d ->> 'died_year')::int, coalesce(d ->> 'died_place', ''),
        coalesce((d ->> 'living')::boolean, true), coalesce(d ->> 'bio', ''),
        case when exists (select 1 from family_people where id = (d ->> 'parent1')::uuid and tree = s.tree) then (d ->> 'parent1')::uuid end,
        case when exists (select 1 from family_people where id = (d ->> 'parent2')::uuid and tree = s.tree) then (d ->> 'parent2')::uuid end);
    elsif s.kind = 'edit' then
      update family_people p set
        given = case when d ? 'given' then d ->> 'given' else p.given end, surname = case when d ? 'surname' then d ->> 'surname' else p.surname end,
        maiden = case when d ? 'maiden' then d ->> 'maiden' else p.maiden end, sex = case when d ? 'sex' then coalesce(d ->> 'sex', '') else p.sex end,
        born_label = case when d ? 'born_label' then d ->> 'born_label' else p.born_label end, born_year = case when d ? 'born_year' then (d ->> 'born_year')::int else p.born_year end,
        born_place = case when d ? 'born_place' then d ->> 'born_place' else p.born_place end, died_label = case when d ? 'died_label' then d ->> 'died_label' else p.died_label end,
        died_year = case when d ? 'died_year' then (d ->> 'died_year')::int else p.died_year end, died_place = case when d ? 'died_place' then d ->> 'died_place' else p.died_place end,
        living = case when d ? 'living' then (d ->> 'living')::boolean else p.living end, bio = case when d ? 'bio' then d ->> 'bio' else p.bio end,
        parent1 = case when d ? 'parent1' then case when exists (select 1 from family_people q where q.id = (d ->> 'parent1')::uuid and q.tree = s.tree and q.id <> p.id) then (d ->> 'parent1')::uuid end else p.parent1 end,
        parent2 = case when d ? 'parent2' then case when exists (select 1 from family_people q where q.id = (d ->> 'parent2')::uuid and q.tree = s.tree and q.id <> p.id) then (d ->> 'parent2')::uuid end else p.parent2 end,
        updated_at = now()
      where p.id = s.person and p.tree = s.tree;
    elsif s.kind = 'remove' then
      delete from family_people where id = s.person and tree = s.tree;
    elsif s.kind = 'photo_add' then
      if (select count(*) from family_photos where tree = s.tree) >= family_photo_limit(s.tree) then
        return jsonb_build_object('ok', false, 'error', 'There are no family photo spaces left. Remove a photo or add 50 more, then accept this one.');
      end if;
      insert into family_photos (tree, url, caption, year_label) values (s.tree, d ->> 'url', nullif(d ->> 'caption', ''), nullif(d ->> 'year', '')) returning id into v_photo;
      insert into family_photo_people (photo, person) select v_photo, p.id from family_people p where p.tree = s.tree and p.id::text in (select jsonb_array_elements_text(d -> 'people')) on conflict do nothing;
    elsif s.kind = 'photo_remove' then
      delete from family_photos where id = (d ->> 'photo')::uuid and tree = s.tree;
    end if;
  end if;
  update family_suggestions set status = case when p_accept then 'accepted' else 'declined' end, decided_at = now() where id = p_id;
  update family_trees set updated_at = now() where id = s.tree and p_accept;
  return jsonb_build_object('ok', true);
end $$;
