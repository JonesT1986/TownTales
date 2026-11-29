-- First owners of each parcel, from federal land-grant records. Loaded from CSV; read-only on the site.
create table if not exists public.rm_first_owners (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  rm text not null references public.rms(slug) on delete cascade,
  township integer not null,
  range integer not null,
  meridian text not null,
  section integer not null check (section between 1 and 36),
  quarter text check (quarter in ('NE','NW','SE','SW')),
  part text not null,
  grantee_name text not null,
  grant_reference text,
  grant_date date,
  source_name text not null,
  source_url text,
  notes text,
  sort integer not null,
  status text not null default 'published',
  external_id text not null unique
);
create index if not exists rm_first_owners_rm_sort_idx on public.rm_first_owners (rm, sort);
alter table public.rm_first_owners enable row level security;
drop policy if exists "rm_first_owners public read" on public.rm_first_owners;
create policy "rm_first_owners public read" on public.rm_first_owners for select using (status = 'published');
grant select on public.rm_first_owners to anon, authenticated;
