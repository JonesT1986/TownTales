-- Dec 23 2026: family trees get 10 free family photos; $29.99 once adds 50 more to that tree, for anyone in it. Additive; safe to run twice.
-- Run this LAST, after the book-orders function is deployed: it is the switch that turns the limit and the offer on.
-- One photo per person (family_people.photo_url) stays free and is not counted. Nothing already added is ever hidden or removed.
create table if not exists public.family_photo_packs (
  id uuid primary key default gen_random_uuid(),
  stripe_session_id text not null unique,          -- one pack per payment, however often Stripe repeats itself
  tree uuid references public.family_trees(id) on delete set null,
  photos int not null default 50 check (photos between 1 and 500),
  email text, amount_cents int, currency text,
  paid_at timestamptz not null default now()
);
create index if not exists family_photo_packs_tree on public.family_photo_packs (tree);
alter table public.family_photo_packs enable row level security;
revoke all on public.family_photo_packs from anon, authenticated;

create or replace function public.family_photo_limit(p_tree uuid) returns int
language sql stable security definer set search_path = public as $$
  select 10 + coalesce(sum(photos), 0)::int from family_photo_packs where tree = p_tree
$$;
revoke all on function public.family_photo_limit(uuid) from public, anon, authenticated;

-- For the tree's owner: how many are used and how many are allowed. Anyone else gets nothing.
create or replace function public.family_photo_room(p_tree uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('used', (select count(*) from family_photos f where f.tree = t.id), 'limit', family_photo_limit(t.id))
  from family_trees t where t.id = p_tree and t.owner = auth.uid()
$$;
revoke all on function public.family_photo_room(uuid) from public, anon;
grant execute on function public.family_photo_room(uuid) to authenticated;

-- For the payment page: does this tree exist? (The id is only ever shown to the tree's owner.)
create or replace function public.family_photo_checkout(p_tree uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'slug', slug, 'title', title) from family_trees where id = p_tree and status <> 'hidden'
$$;
revoke all on function public.family_photo_checkout(uuid) from public;
grant execute on function public.family_photo_checkout(uuid) to anon, authenticated;

create or replace function public.family_photos_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.tree = old.tree then return new; end if;
  perform pg_advisory_xact_lock(hashtext('family_photos:' || new.tree::text)); -- two uploads at once can't both take the last space
  if (select count(*) from family_photos where tree = new.tree) >= family_photo_limit(new.tree) then
    raise exception 'This tree has no family photo spaces left. You can add 50 more for $29.99 on the page where you edit your tree.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.family_photos_cap() from public, anon, authenticated;
drop trigger if exists family_photos_cap on public.family_photos;
create trigger family_photos_cap before insert or update of tree on public.family_photos for each row execute function public.family_photos_cap();
