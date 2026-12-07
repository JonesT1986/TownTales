-- Family histories (Dec 7 2026): an upload can belong to a family in a town. Additive only, safe to run twice.
-- Entries are ordinary items: they wait in the same #admin review queue and show only once published.
alter table public.items add column if not exists family text check (family is null or char_length(family) between 2 and 60);
create index if not exists items_family_idx on public.items (town, lower(family)) where family is not null and status = 'published';
grant insert (family), select (family) on public.items to anon, authenticated;
