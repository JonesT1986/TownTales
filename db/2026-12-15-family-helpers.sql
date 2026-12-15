-- Family tree helpers (Dec 14 2026).
-- The person who built a tree stays its only owner (full control, can delete it). They can invite helpers by email.
-- A helper can SEE the whole tree (including living people) and SEND SUGGESTIONS (add / change / remove a person).
-- Nothing changes in the tree until the owner accepts. A helper's suggestions stay private to them until they press "I'm finished"
-- (family_submit); then the owner gets ONE email for everything sent (so a helper adding ten people sends one email, not ten).
-- Safety net: suggestions a helper forgot to send go out by themselves after 24 hours.
-- Everything goes through the functions below; the two tables have row security on and no policies, so nobody can read or write them directly.
-- Independent of 2026-12-15-family-tree-picture.sql (does not touch family_get). Needs pg_net + the vault secrets follow_notify_url / follow_notify_key (already set).

create table if not exists family_helpers (
  id uuid primary key default gen_random_uuid(),
  tree uuid not null references family_trees(id) on delete cascade,
  email text not null,
  user_id uuid,
  token uuid not null default gen_random_uuid(),
  invited_at timestamptz not null default now(),
  invite_sent_at timestamptz,
  joined_at timestamptz,
  unique (tree, email)
);
create table if not exists family_suggestions (
  id uuid primary key default gen_random_uuid(),
  tree uuid not null references family_trees(id) on delete cascade,
  by_user uuid not null,
  by_name text,
  kind text not null check (kind in ('add', 'edit', 'remove')),
  person uuid,
  data jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  decided_at timestamptz,
  notified_at timestamptz
);
alter table family_suggestions add column if not exists sent_at timestamptz;
create index if not exists family_suggestions_tree_idx on family_suggestions (tree, status);
alter table family_helpers enable row level security;
alter table family_suggestions enable row level security;

create or replace function family_helps(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from family_helpers where tree = t and user_id = auth.uid() and joined_at is not null);
$$;

-- Owner invites someone by email (max 10 helpers per tree).
create or replace function family_invite(p_tree uuid, p_email text) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if auth.uid() is null or not family_owns(p_tree) then return jsonb_build_object('ok', false, 'error', 'Only the person who built this tree can invite helpers.'); end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(e) > 200 then return jsonb_build_object('ok', false, 'error', 'Please type a real email address.'); end if;
  if (select count(*) from family_helpers where tree = p_tree) >= 10 then return jsonb_build_object('ok', false, 'error', 'A tree can have up to 10 helpers.'); end if;
  if exists (select 1 from family_helpers where tree = p_tree and email = e) then return jsonb_build_object('ok', false, 'error', 'That person is already invited.'); end if;
  insert into family_helpers (tree, email) values (p_tree, e);
  return jsonb_build_object('ok', true);
end $$;

create or replace function family_helpers_list(p_tree uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is not null and family_owns(p_tree)
    then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'email', email, 'joined', joined_at is not null) order by invited_at) from family_helpers where tree = p_tree), '[]'::jsonb)
    else '[]'::jsonb end;
$$;

create or replace function family_helper_remove(p_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  select tree into t from family_helpers where id = p_id;
  if t is null or auth.uid() is null or not family_owns(t) then return jsonb_build_object('ok', false); end if;
  delete from family_helpers where id = p_id;
  update family_suggestions set status = 'declined', decided_at = now() where tree = t and status = 'pending' and by_user not in (select user_id from family_helpers where tree = t and user_id is not null);
  return jsonb_build_object('ok', true);
end $$;

-- A helper opens the link in their invite email (signed in with the invited address) and joins.
create or replace function family_join(p_token uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare h family_helpers; me text := lower(coalesce(auth.jwt() ->> 'email', '')); tr family_trees;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'error', 'Please sign in first.'); end if;
  select * into h from family_helpers where token = p_token;
  if not found then return jsonb_build_object('ok', false, 'error', 'This invitation is no longer valid.'); end if;
  if h.email <> me then return jsonb_build_object('ok', false, 'error', 'This invitation was sent to ' || h.email || '. Please sign in with that email address.'); end if;
  update family_helpers set user_id = auth.uid(), joined_at = coalesce(joined_at, now()) where id = h.id;
  select * into tr from family_trees where id = h.tree;
  return jsonb_build_object('ok', true, 'slug', tr.slug, 'title', tr.title);
end $$;

-- Trees I help with.
create or replace function family_helping() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', t.slug, 'title', t.title, 'owner_name', t.owner_name) order by t.title), '[]'::jsonb)
  from family_helpers h join family_trees t on t.id = h.tree where h.user_id = auth.uid() and h.joined_at is not null and t.status <> 'hidden';
$$;

-- The whole tree for a helper (living people in full, because a helper may need to correct them). Same shape as family_get; 'helper' is true.
create or replace function family_helper_view(p_slug text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t family_trees;
begin
  select * into t from family_trees where slug = p_slug and status <> 'hidden';
  if not found or auth.uid() is null or not family_helps(t.id) then return null; end if;
  return jsonb_build_object(
    'id', t.id, 'slug', t.slug, 'title', t.title, 'surname', t.surname, 'intro', t.intro, 'owner_name', t.owner_name, 'status', t.status,
    'mine', false, 'helper', true, 'updated_at', t.updated_at,
    'towns', coalesce((select jsonb_agg(jsonb_build_object('slug', w.slug, 'name', w.name, 'prov', w.prov) order by w.name) from family_tree_towns ft join towns w on w.slug = ft.town where ft.tree = t.id), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'given', p.given, 'surname', p.surname, 'maiden', p.maiden, 'sex', p.sex,
        'born_label', p.born_label, 'born_year', p.born_year, 'born_place', p.born_place, 'died_label', p.died_label, 'died_year', p.died_year, 'died_place', p.died_place,
        'living', p.living, 'bio', p.bio, 'photo_url', p.photo_url, 'parent1', p.parent1, 'parent2', p.parent2) order by p.born_year nulls last, p.created_at)
      from family_people p where p.tree = t.id), '[]'::jsonb),
    'unions', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'a', u.a, 'b', u.b, 'label', u.label)) from family_unions u where u.tree = t.id), '[]'::jsonb)
  );
end $$;

-- Only these person fields can be suggested (text is trimmed and length-limited).
create or replace function family_clean_person(d jsonb) returns jsonb language plpgsql immutable as $$
declare o jsonb := '{}'::jsonb; k text; v text; lim int;
begin
  foreach k in array array['given', 'surname', 'maiden', 'born_label', 'born_place', 'died_label', 'died_place', 'bio'] loop
    if d ? k then
      lim := case k when 'bio' then 2000 when 'born_label' then 40 when 'died_label' then 40 when 'born_place' then 120 when 'died_place' then 120 else 80 end;
      v := left(trim(coalesce(d ->> k, '')), lim);
      if k = 'given' and v = '' then continue; end if; -- a first name can't be blank
      o := o || jsonb_build_object(k, v);
    end if;
  end loop;
  foreach k in array array['born_year', 'died_year'] loop
    if d ? k then
      if coalesce(d ->> k, '') ~ '^\d{4}$' and (d ->> k)::int between 1000 and 2100 then o := o || jsonb_build_object(k, (d ->> k)::int); else o := o || jsonb_build_object(k, null); end if;
    end if;
  end loop;
  if d ? 'living' then o := o || jsonb_build_object('living', coalesce(d ->> 'living', '') in ('true', 't', '1')); end if;
  foreach k in array array['parent1', 'parent2'] loop
    if d ? k then
      if coalesce(d ->> k, '') ~ '^[0-9a-f-]{36}$' then o := o || jsonb_build_object(k, d ->> k); else o := o || jsonb_build_object(k, null); end if;
    end if;
  end loop;
  if d ? 'sex' and upper(coalesce(d ->> 'sex', '')) in ('', 'M', 'F', 'X') then o := o || jsonb_build_object('sex', upper(coalesce(d ->> 'sex', ''))); end if;
  return o;
end $$;

-- A helper writes a suggestion. It stays with the helper (not visible to the owner, no email) until family_submit.
create or replace function family_suggest(p_tree uuid, p_kind text, p_person uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb := family_clean_person(coalesce(p_data, '{}'::jsonb)); nm text;
begin
  if auth.uid() is null or not family_helps(p_tree) then return jsonb_build_object('ok', false, 'error', 'You are not a helper on this tree.'); end if;
  if p_kind not in ('add', 'edit', 'remove') then return jsonb_build_object('ok', false, 'error', 'Unknown change.'); end if;
  if p_kind in ('edit', 'remove') and not exists (select 1 from family_people where id = p_person and tree = p_tree) then return jsonb_build_object('ok', false, 'error', 'That person is not in this tree.'); end if;
  if p_kind = 'add' and coalesce(d ->> 'given', '') = '' then return jsonb_build_object('ok', false, 'error', 'Please give a first name.'); end if;
  if p_kind = 'edit' and d = '{}'::jsonb then return jsonb_build_object('ok', false, 'error', 'Nothing was changed.'); end if;
  if (select count(*) from family_suggestions where tree = p_tree and by_user = auth.uid() and status = 'pending') >= 50 then return jsonb_build_object('ok', false, 'error', 'You already have 50 suggestions waiting. Please wait for the tree owner to review them.'); end if;
  select coalesce(nullif(raw_user_meta_data ->> 'name', ''), split_part(email, '@', 1)) into nm from auth.users where id = auth.uid();
  insert into family_suggestions (tree, by_user, by_name, kind, person, data) values (p_tree, auth.uid(), left(nm, 80), p_kind, case when p_kind = 'add' then null else p_person end, d);
  return jsonb_build_object('ok', true);
end $$;

-- Owner: what is waiting (with the person's current name so it is clear who it is about).
create or replace function family_suggestions_list(p_tree uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is not null and family_owns(p_tree) then coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'by', s.by_name, 'at', s.created_at, 'data', s.data, 'person', s.person,
      'person_name', (select trim(coalesce(p.given, '') || ' ' || coalesce(p.surname, '')) from family_people p where p.id = s.person),
      'before', (select to_jsonb(p) - 'tree' - 'created_at' - 'updated_at' - 'photo_url' from family_people p where p.id = s.person)) order by s.created_at)
    from family_suggestions s where s.tree = p_tree and s.status = 'pending' and s.sent_at is not null), '[]'::jsonb) else '[]'::jsonb end;
$$;

-- Owner accepts or declines. Accepting makes the change.
create or replace function family_suggestion_decide(p_id uuid, p_accept boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare s family_suggestions; d jsonb;
begin
  select * into s from family_suggestions where id = p_id and status = 'pending';
  if not found or s.sent_at is null or auth.uid() is null or not family_owns(s.tree) then return jsonb_build_object('ok', false, 'error', 'That suggestion is no longer waiting.'); end if;
  if p_accept then
    d := s.data;
    if s.kind = 'add' then
      insert into family_people (tree, given, surname, maiden, sex, born_label, born_year, born_place, died_label, died_year, died_place, living, bio, parent1, parent2)
      values (s.tree, d ->> 'given', d ->> 'surname', d ->> 'maiden', nullif(d ->> 'sex', ''), d ->> 'born_label', (d ->> 'born_year')::int, d ->> 'born_place', d ->> 'died_label', (d ->> 'died_year')::int, d ->> 'died_place',
        coalesce((d ->> 'living')::boolean, false), d ->> 'bio',
        case when exists (select 1 from family_people where id = (d ->> 'parent1')::uuid and tree = s.tree) then (d ->> 'parent1')::uuid end,
        case when exists (select 1 from family_people where id = (d ->> 'parent2')::uuid and tree = s.tree) then (d ->> 'parent2')::uuid end);
    elsif s.kind = 'edit' then
      update family_people p set
        given = case when d ? 'given' then d ->> 'given' else p.given end, surname = case when d ? 'surname' then d ->> 'surname' else p.surname end,
        maiden = case when d ? 'maiden' then d ->> 'maiden' else p.maiden end, sex = case when d ? 'sex' then nullif(d ->> 'sex', '') else p.sex end,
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
    end if;
  end if;
  update family_suggestions set status = case when p_accept then 'accepted' else 'declined' end, decided_at = now() where id = p_id;
  update family_trees set updated_at = now() where id = s.tree and p_accept;
  return jsonb_build_object('ok', true);
end $$;

-- The helper presses "I'm finished": everything they wrote on this tree goes to the owner, who gets one email.
create or replace function family_submit(p_tree uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null or not family_helps(p_tree) then return jsonb_build_object('ok', false, 'error', 'You are not a helper on this tree.'); end if;
  update family_suggestions set sent_at = now() where tree = p_tree and by_user = auth.uid() and status = 'pending' and sent_at is null;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'sent', n);
end $$;

-- A helper's own suggestions on a tree that are written but not sent yet.
create or replace function family_my_unsent(p_tree uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is not null and family_helps(p_tree) then coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'data', s.data, 'person', s.person,
    'person_name', (select trim(coalesce(p.given, '') || ' ' || coalesce(p.surname, '')) from family_people p where p.id = s.person)) order by s.created_at)
    from family_suggestions s where s.tree = p_tree and s.by_user = auth.uid() and s.status = 'pending' and s.sent_at is null), '[]'::jsonb) else '[]'::jsonb end;
$$;

-- A helper takes back one they haven't sent yet.
create or replace function family_withdraw(p_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  delete from family_suggestions where id = p_id and by_user = auth.uid() and sent_at is null and status = 'pending';
  return jsonb_build_object('ok', true);
end $$;

-- Cron helper: what needs an email right now. Invites go out at once. Suggestion emails go out once a helper has pressed
-- "I'm finished" (sent_at is set); everything sent and not yet announced on that tree goes in one email.
create or replace function family_notify_pending() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'email', h.email, 'token', h.token, 'title', t.title, 'owner_name', t.owner_name)) from family_helpers h join family_trees t on t.id = h.tree where h.invite_sent_at is null and h.joined_at is null), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('tree', t.id, 'slug', t.slug, 'title', t.title, 'owner', t.owner, 'owner_name', t.owner_name, 'n', x.n, 'by', x.bys))
      from (select tree, count(*) n, array_agg(distinct by_name) bys from family_suggestions where status = 'pending' and sent_at is not null and notified_at is null group by tree) x
      join family_trees t on t.id = x.tree), '[]'::jsonb));
$$;
revoke all on function family_notify_pending() from public, anon, authenticated;

create or replace function family_notify_tick() returns void language plpgsql security definer set search_path = public, vault as $$
declare v_url text; v_key text; p jsonb;
begin
  -- Safety net: a helper who wrote suggestions and never pressed "I'm finished" still gets them to the owner after 24 hours.
  update family_suggestions set sent_at = now() where status = 'pending' and sent_at is null and created_at < now() - interval '24 hours';
  p := family_notify_pending();
  if jsonb_array_length(p -> 'invites') = 0 and jsonb_array_length(p -> 'reviews') = 0 then return; end if;
  select replace(decrypted_secret, 'follow-notify', 'family-notify') into v_url from vault.decrypted_secrets where name = 'follow_notify_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'follow_notify_key';
  if v_url is not null and v_key is not null then
    perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', v_key), body := '{"action":"send"}'::jsonb);
  end if;
end $$;
revoke all on function family_notify_tick() from public, anon, authenticated;

-- Used only by the family-notify edge function (service role).
create or replace function family_notify_done(p_invites uuid[], p_trees uuid[]) returns void language sql security definer set search_path = public as $$
  update family_helpers set invite_sent_at = now() where id = any(p_invites);
  update family_suggestions set notified_at = now() where tree = any(p_trees) and status = 'pending' and sent_at is not null and notified_at is null;
$$;
revoke all on function family_notify_done(uuid[], uuid[]) from public, anon, authenticated;

grant execute on function family_helps(uuid), family_invite(uuid, text), family_helpers_list(uuid), family_helper_remove(uuid), family_join(uuid), family_helping(),
  family_helper_view(text), family_suggest(uuid, text, uuid, jsonb), family_submit(uuid), family_my_unsent(uuid), family_withdraw(uuid), family_suggestions_list(uuid), family_suggestion_decide(uuid, boolean) to authenticated;

do $g$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then
  grant execute on function family_notify_pending(), family_notify_done(uuid[], uuid[]) to service_role; end if; end $g$;

-- Run the check every 5 minutes (needs pg_cron):
--   select cron.schedule('family-notify-tick', '*/5 * * * *', 'select family_notify_tick()');
