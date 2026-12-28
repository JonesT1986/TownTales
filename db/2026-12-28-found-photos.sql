-- Dec 28 2026: photos Muse finds wait here until Travis approves them. The table is private, so an unapproved photo's address
-- can't be read from the site. Approving copies the photo and its credit onto the item. Additive; safe to run twice.
create table if not exists public.found_photos (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  town text not null,
  image_url text not null check (image_url ~* '^https?://'),
  credit text not null default '',
  license text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  main_street boolean not null default false,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (item_id, image_url)  -- a declined photo that is sent again stays declined
);
create index if not exists found_photos_waiting on public.found_photos (created_at) where status = 'pending';
alter table public.found_photos enable row level security;
revoke all on public.found_photos from anon, authenticated;

alter table public.items add column if not exists image_credit text;
alter table public.items add column if not exists image_license text;
-- The public may only read named columns of items. Without this, every town page fails to load.
grant select (image_credit, image_license) on public.items to anon, authenticated;

-- Called by api/ingest after the items are saved. p_photos = [{external_id, title, source_url, image_url, credit, license}].
-- Saving an item can tidy its title or skip a repeat, so look by id first and then by title and source link.
create or replace function public.queue_found_photos(p_town text, p_photos jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare p jsonb; v_item uuid; v_url text; n int := 0; c int;
begin
  for p in select value from jsonb_array_elements(case when jsonb_typeof(p_photos) = 'array' then p_photos else '[]'::jsonb end) limit 200 loop
    v_url := left(btrim(coalesce(p->>'image_url', '')), 2000);
    continue when v_url !~* '^https?://[^\s]+$';
    v_item := null;
    if coalesce(p->>'external_id', '') <> '' then
      select id into v_item from items where town = p_town and external_id = p->>'external_id';
    end if;
    if v_item is null then
      select id into v_item from items where town = p_town and origin = 'muse'
        and lower(title) in (lower(coalesce(p->>'title', '')), lower(tt_fix_title(coalesce(p->>'title', ''))))
        and (coalesce(p->>'source_url', '') = '' or coalesce(source_url, '') = p->>'source_url')
        order by created_at desc limit 1;
    end if;
    continue when v_item is null;
    insert into found_photos (item_id, town, image_url, credit, license)
    values (v_item, p_town, v_url, left(btrim(coalesce(p->>'credit', '')), 300), left(btrim(coalesce(p->>'license', '')), 200))
    on conflict (item_id, image_url) do nothing;
    get diagnostics c = row_count; n := n + c;
  end loop;
  return n;
end $$;

-- Called by admin-hub. p_url is where the approved picture now lives (our own copy, or the original link).
create or replace function public.found_photo_decide(p_id uuid, p_ok boolean, p_url text, p_credit text, p_license text, p_main boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f found_photos; v_credit text := left(btrim(coalesce(p_credit, '')), 300); v_license text := left(btrim(coalesce(p_license, '')), 200);
begin
  select * into f from found_photos where id = p_id for update;
  if f.id is null then return jsonb_build_object('ok', false, 'error', 'That photo is no longer here.'); end if;
  if f.status <> 'pending' then return jsonb_build_object('ok', false, 'error', 'That photo was already ' || f.status || '.'); end if;
  if not coalesce(p_ok, false) then
    update found_photos set status = 'declined', decided_at = now() where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'declined');
  end if;
  if v_credit = '' then return jsonb_build_object('ok', false, 'error', 'Add who the photo is from first.'); end if;
  if coalesce(p_url, '') !~ '^https://' then return jsonb_build_object('ok', false, 'error', 'That picture has no safe (https) address.'); end if;
  perform set_config('tt.photo_ok', '1', true); -- tells the guard below that this one is approved
  update items set image_url = p_url, image_credit = v_credit, image_license = nullif(v_license, '') where id = f.item_id;
  if coalesce(p_main, false) then
    insert into town_goals (town, main_street_url, main_street_credit) values (f.town, p_url, v_credit || case when v_license <> '' then ' (' || v_license || ')' else '' end)
    on conflict (town) do update set main_street_url = excluded.main_street_url, main_street_credit = excluded.main_street_credit, updated_at = now();
  end if;
  update found_photos set status = 'approved', decided_at = now(), credit = v_credit, license = v_license, main_street = coalesce(p_main, false) where id = p_id;
  return jsonb_build_object('ok', true, 'status', 'approved');
end $$;
revoke all on function public.queue_found_photos(text, jsonb) from public, anon, authenticated;
revoke all on function public.found_photo_decide(uuid, boolean, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.queue_found_photos(text, jsonb) to service_role;
grant execute on function public.found_photo_decide(uuid, boolean, text, text, text, boolean) to service_role;

-- The guard: however a Muse photo reaches an item, it goes to the approval list instead of the page. api/ingest sends the credit
-- and license too; anything that sets items.image_url directly lands here with them blank.
create or replace function public.items_hold_found_photo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('tt.photo_ok', true), '') = '1' then return null; end if;
  insert into found_photos (item_id, town, image_url) values (new.id, new.town, left(btrim(new.image_url), 2000)) on conflict (item_id, image_url) do nothing;
  update items set image_url = case when tg_op = 'UPDATE' then coalesce(old.image_url, '') else '' end where id = new.id;
  return null;
end $$;
revoke all on function public.items_hold_found_photo() from public, anon, authenticated;
drop trigger if exists items_hold_found_photo_ins on public.items;
create trigger items_hold_found_photo_ins after insert on public.items for each row
  when (new.origin = 'muse' and new.town is not null and new.image_url ~* '^https?://') execute function public.items_hold_found_photo();
drop trigger if exists items_hold_found_photo_upd on public.items;
create trigger items_hold_found_photo_upd after update of image_url on public.items for each row
  when (pg_trigger_depth() = 0 and new.origin = 'muse' and new.town is not null and new.image_url ~* '^https?://' and new.image_url is distinct from old.image_url) execute function public.items_hold_found_photo();
