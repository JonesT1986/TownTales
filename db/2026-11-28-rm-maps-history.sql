-- Nov 28 2026: RM maps (dated, per RM) and "add history to the RM and these towns".
-- Run AFTER db/2026-11-27-rms.sql. Safe to run twice.

-- 1. Historic maps per RM. Loaded by Muse from rm-data/rm_maps.csv. Link-out by default; a picture is shown
--    only when image_cleared = true (the map is old enough or we have permission to show it).
create table if not exists public.rm_maps (
  id uuid primary key default gen_random_uuid(),
  rm text not null references public.rms(slug) on delete cascade,
  title text not null,
  year integer check (year between 1800 and 2100),
  year_label text,                                  -- "c. 1916", "1917–1930"
  map_type text,                                    -- cummins / township plan / school district / homesteader / railway / current RM map / other
  holder text,                                      -- who has it
  url text not null,                                -- a real link that was opened and checked
  covers_whole_rm text not null default 'unknown' check (covers_whole_rm in ('yes','part','unknown')),
  access text,                                      -- free online / for sale / in-person only
  copyright_note text,
  verified boolean not null default false,
  image_url text,
  image_cleared boolean not null default false,
  notes text,
  sort integer not null default 0,
  status text not null default 'published' check (status in ('published','hidden')),
  external_id text unique,                          -- Muse's own id so re-imports don't duplicate
  created_at timestamptz not null default now()
);
create index if not exists rm_maps_rm_idx on public.rm_maps (rm, year nulls last, sort);
alter table public.rm_maps enable row level security;
drop policy if exists "rm_maps public read" on public.rm_maps;
create policy "rm_maps public read" on public.rm_maps for select using (status = 'published');
grant select on public.rm_maps to anon, authenticated;

-- 2. "I know of a map" suggestions from visitors. Insert only; read in the Supabase table editor.
create table if not exists public.rm_map_suggestions (
  id uuid primary key default gen_random_uuid(),
  rm text not null references public.rms(slug) on delete cascade,
  title text not null,
  year_label text,
  link text,
  note text,
  name text,
  email text,
  created_at timestamptz not null default now(),
  done boolean not null default false
);
alter table public.rm_map_suggestions enable row level security;
drop policy if exists "rm_map_suggestions add" on public.rm_map_suggestions;
create policy "rm_map_suggestions add" on public.rm_map_suggestions for insert to anon, authenticated
  with check (exists (select 1 from public.rms r where r.slug = rm and not r.hidden)
    and length(title) <= 200 and length(coalesce(link,'')) <= 500 and length(coalesce(note,'')) <= 2000
    and length(coalesce(name,'')) <= 120 and length(coalesce(email,'')) <= 200);
grant insert (rm, title, year_label, link, note, name, email) on public.rm_map_suggestions to anon, authenticated;

-- 3. One piece of history, several places. Adding history on an RM page (or ticking "also on the RM" on a town
--    upload) saves one upload per chosen town, tied together by group_id. Approving or declining one of them
--    does the same for the rest, so Travis reviews it once.
alter table public.items add column if not exists group_id uuid;
grant select (group_id), insert (group_id) on public.items to anon, authenticated;
create index if not exists items_group_idx on public.items (group_id) where group_id is not null;

create or replace function public.items_group_sync() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Only siblings that are still waiting AND say exactly the same thing are moved, so nobody can ride along
  -- on an approval by borrowing a group id.
  update public.items s set status = new.status
   where s.group_id = new.group_id and s.id <> new.id and s.status = 'pending'
     and s.title is not distinct from new.title and s.body is not distinct from new.body;
  return null;
end $$;
drop trigger if exists items_group_sync on public.items;
create trigger items_group_sync after update of status on public.items for each row
  when (new.group_id is not null and new.status is distinct from old.status and new.status in ('published','declined'))
  execute function public.items_group_sync();
