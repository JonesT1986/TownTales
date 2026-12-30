-- "Message this family" (Dec 30 2026). The person who built a tree is ASKED whether relatives may contact them. Nothing is on until they say yes.
-- Run once BEFORE merging the site change. All new; nothing existing is changed.
-- family_contact: the builder's answer and, if they choose, their own phone number. Private: no policies, so visitors can never read it.
create table if not exists public.family_contact (
  tree uuid primary key references public.family_trees(id) on delete cascade,
  ok boolean not null default false,
  phone text,
  agreed_at timestamptz,
  updated_at timestamptz not null default now()
);
-- family_contact_log: who wrote to which tree. Used for daily limits, and so the builder can send their number to that person.
-- The message itself is not kept.
create table if not exists public.family_contact_log (
  id uuid primary key default gen_random_uuid(),
  tree uuid not null references public.family_trees(id) on delete cascade,
  from_name text not null,
  from_email text not null,
  ip text,
  created_at timestamptz not null default now(),
  number_sent_at timestamptz
);
create index if not exists family_contact_log_tree_idx on public.family_contact_log (tree, created_at desc);
create index if not exists family_contact_log_email_idx on public.family_contact_log (from_email, created_at desc);
create index if not exists family_contact_log_ip_idx on public.family_contact_log (ip, created_at desc);
alter table public.family_contact enable row level security;
alter table public.family_contact_log enable row level security;
revoke all on public.family_contact, public.family_contact_log from anon, authenticated;

-- Builder only: what did I answer? 'asked' is false until they have answered once.
create or replace function public.family_contact_mine(p_tree uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null or not family_owns(p_tree) then null
    else coalesce((select jsonb_build_object('asked', true, 'ok', c.ok, 'phone', c.phone) from family_contact c where c.tree = p_tree), jsonb_build_object('asked', false, 'ok', false, 'phone', null)) end;
$$;

-- Builder only: save the answer. Saying no also removes the number.
create or replace function public.family_contact_save(p_tree uuid, p_ok boolean, p_phone text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare ph text := nullif(trim(coalesce(p_phone, '')), ''); yes boolean := coalesce(p_ok, false);
begin
  if auth.uid() is null or not family_owns(p_tree) then return jsonb_build_object('ok', false, 'error', 'Only the person who built this tree can change this.'); end if;
  if not yes then ph := null; end if;
  if ph is not null and (length(ph) > 30 or ph !~ '^[0-9+(). x-]+$' or length(regexp_replace(ph, '\D', '', 'g')) not between 7 and 15) then
    return jsonb_build_object('ok', false, 'error', 'That phone number doesn''t look right.'); end if;
  insert into family_contact (tree, ok, phone, agreed_at) values (p_tree, yes, ph, case when yes then now() end)
  on conflict (tree) do update set ok = excluded.ok, phone = excluded.phone, updated_at = now(),
    agreed_at = case when not excluded.ok then null when family_contact.ok then family_contact.agreed_at else now() end;
  return jsonb_build_object('ok', true);
end $$;

-- Anyone: does this tree take messages? Only ever answers yes or no.
create or replace function public.family_contact_open(p_slug text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from family_trees t join family_contact c on c.tree = t.id where t.slug = p_slug and t.status = 'published' and c.ok);
$$;
revoke all on function public.family_contact_mine(uuid), public.family_contact_save(uuid, boolean, text), public.family_contact_open(text) from public, anon, authenticated;
grant execute on function public.family_contact_mine(uuid), public.family_contact_save(uuid, boolean, text) to authenticated;
grant execute on function public.family_contact_open(text) to anon, authenticated;
notify pgrst, 'reload schema';
