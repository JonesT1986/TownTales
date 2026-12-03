-- Dec 3, 2026 — Honour Page tiers + video add-on. NOT APPLIED YET. Additive only.
-- Tiers: basic ($9.99, 1 photo) · standard ($19.99, 3 photos) · full ($29, 6 photos + certificate)
--        bundle ($49 = full + 60 s video). Video add-on ($25) can be bought later for any page.
-- Existing Honour Pages were all sold at $29 with up to 6 photos, so they become tier 'full'.
-- Safe to apply before or after the code ships: code falls back when columns are missing.
begin;

alter table public.honour_pages
  add column if not exists tier text not null default 'full' check (tier in ('basic','standard','full','bundle')),
  add column if not exists video_state text not null default 'none' check (video_state in ('none','awaiting_payment','paid','ready')),
  add column if not exists video_uid text;                -- Cloudflare Stream video id (32 hex), set by admin; public once ready

-- Private order details (no public access, same as before)
alter table public.honour_orders
  add column if not exists expected_cents integer,        -- what the chosen tier should cost; webhook compares with what Stripe says was paid
  add column if not exists video_link text,               -- link the family gave for their video (Drive, Dropbox, etc.)
  add column if not exists video_amount_cents integer,
  add column if not exists video_session_id text;

-- Photo limit per tier (server side, so a edited form can't get around it)
create or replace function public.honour_photo_limit(p_tier text) returns int language sql immutable as $$
  select case p_tier when 'basic' then 1 when 'standard' then 3 else 6 end;
$$;
create or replace function public.honour_price_cents(p_tier text) returns int language sql immutable as $$
  select case p_tier when 'basic' then 999 when 'standard' then 1999 when 'bundle' then 4900 else 2900 end;
$$;

-- New submit_honour: same 7 arguments as before plus tier and video link (both optional → old callers still work as 'full').
drop function if exists public.submit_honour(text,text,jsonb,text,text,text,text);
create or replace function public.submit_honour(
  p_memorial_id text, p_story text, p_photos jsonb, p_placed_by text,
  p_purchaser_name text, p_purchaser_email text, p_relationship text,
  p_tier text default 'full', p_video_link text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_town text; v_id text; v_photos jsonb := '[]'; p jsonb;
  v_tier text := case when p_tier in ('basic','standard','full','bundle') then p_tier else 'full' end;
  v_max int; v_link text := nullif(left(trim(coalesce(p_video_link,'')), 500), '');
begin
  v_max := honour_photo_limit(v_tier);
  select town into v_town from memorials where id = p_memorial_id and status in ('pending','published');
  if v_town is null then
    return json_build_object('ok', false, 'error', 'We couldn''t find that person. Please go back and try again.');
  end if;
  if exists (select 1 from honour_pages where memorial_id = p_memorial_id and status = 'published') then
    return json_build_object('ok', false, 'error', 'This person already has an Honour Page.');
  end if;
  if coalesce(trim(p_purchaser_name),'') = ''
     or coalesce(trim(p_purchaser_email),'') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return json_build_object('ok', false, 'error', 'Please enter your name and a working email address.');
  end if;
  if coalesce(trim(p_story),'') = '' and coalesce(jsonb_array_length(case when jsonb_typeof(p_photos) = 'array' then p_photos end), 0) = 0 then
    return json_build_object('ok', false, 'error', 'Please add their story or at least one photo.');
  end if;
  if v_link is not null and v_link !~ '^https://' then v_link := null; end if;
  if jsonb_typeof(p_photos) = 'array' then
    if jsonb_array_length(p_photos) > v_max then
      return json_build_object('ok', false, 'error', format('This option includes up to %s photo%s. Please remove some, or choose a bigger option.', v_max, case when v_max = 1 then '' else 's' end));
    end if;
    for p in select value from jsonb_array_elements(p_photos) limit v_max loop
      if coalesce(p->>'url','') ~ '^https://zpqwrzsgpwwjrlbnfynn\.supabase\.co/storage/v1/object/public/honour/' then
        v_photos := v_photos || jsonb_build_array(jsonb_build_object(
          'url', left(p->>'url', 500), 'caption', nullif(left(trim(coalesce(p->>'caption','')), 200), '')));
      end if;
    end loop;
  end if;
  v_id := 'hp_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 24);
  insert into honour_pages (id, memorial_id, town, story, photos, placed_by, tier, video_state)
  values (v_id, p_memorial_id, v_town, nullif(left(trim(p_story), 6000), ''), v_photos,
          nullif(left(trim(p_placed_by), 200), ''), v_tier, case when v_tier = 'bundle' then 'awaiting_payment' else 'none' end);
  insert into honour_orders (honour_id, purchaser_name, purchaser_email, relationship, expected_cents, video_link)
  values (v_id, left(trim(p_purchaser_name), 120), lower(left(trim(p_purchaser_email), 200)),
          nullif(left(trim(p_relationship), 80), ''), honour_price_cents(v_tier), case when v_tier = 'bundle' then v_link end);
  return json_build_object('ok', true, 'id', v_id);
end $$;

-- Video add-on bought later, for a published Honour Page (any tier). Returns the id to use as the Stripe reference: 'hv_' + the page's 24 hex.
create or replace function public.submit_honour_video(
  p_memorial_id text, p_video_link text, p_name text, p_email text
) returns json
language plpgsql security definer set search_path = public as $$
declare v_id text; v_link text := nullif(left(trim(coalesce(p_video_link,'')), 500), '');
begin
  select id into v_id from honour_pages where memorial_id = p_memorial_id and status = 'published' limit 1;
  if v_id is null then return json_build_object('ok', false, 'error', 'This person needs a published Honour Page first.'); end if;
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_email),'') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return json_build_object('ok', false, 'error', 'Please enter your name and a working email address.'); end if;
  if v_link is null or v_link !~ '^https://' then
    return json_build_object('ok', false, 'error', 'Please paste a link to your video (it must start with https://).'); end if;
  if exists (select 1 from honour_pages where id = v_id and video_state in ('paid','ready')) then
    return json_build_object('ok', false, 'error', 'This page already has a video.'); end if;
  update honour_pages set video_state = 'awaiting_payment' where id = v_id;
  update honour_orders set video_link = v_link where honour_id = v_id;
  return json_build_object('ok', true, 'id', 'hv_' || substr(v_id, 4));
end $$;

revoke all on function public.submit_honour(text,text,jsonb,text,text,text,text,text,text) from public;
revoke all on function public.submit_honour_video(text,text,text,text) from public;
grant execute on function public.submit_honour(text,text,jsonb,text,text,text,text,text,text) to anon, authenticated;
grant execute on function public.submit_honour_video(text,text,text,text) to anon, authenticated;

commit;
