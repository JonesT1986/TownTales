-- History can belong to an RM alone (town null) or to an RM and towns.
alter table public.items alter column town drop not null;
alter table public.items add column if not exists rm text references public.rms(slug) on delete set null;
alter table public.items drop constraint if exists items_town_or_rm;
alter table public.items add constraint items_town_or_rm check (town is not null or rm is not null);
create index if not exists items_rm_idx on public.items (rm) where rm is not null;
grant select (rm), insert (rm) on public.items to anon, authenticated;
