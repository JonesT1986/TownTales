-- Memorial video links (Dec 6 2026). Families can link a tribute or service video from the "Create this page" form.
-- YouTube and Vimeo play on the page (click to load, youtube-nocookie / Vimeo dnt); any other https link shows as a
-- plain "Watch the tribute video" link (rel="nofollow ugc"). Up to 3 published per page, reviewed like everything else.
-- On approval the admin function saves the video's title and copies its thumbnail into storage (honour/video/...),
-- so visitors' browsers don't contact YouTube or Vimeo until they press play.
-- A video link alone does NOT count as content: memorial_content_at ignores kind = 'video', so a page with only a
-- video stays noindex and out of the sitemap.
-- memorial_video_check() runs every 30 minutes (pg_cron) and re-checks each YouTube/Vimeo video about once a week
-- through its oEmbed endpoint: 400/401/403/404 (removed, private, or embedding turned off) hides it (status 'gone');
-- if it comes back, it shows again.

alter table memorial_contributions
  add column if not exists video_provider text check (video_provider in ('youtube', 'vimeo', 'link')),
  add column if not exists video_id text,          -- YouTube: 11-char id; Vimeo: "123456" or "123456/hash" (unlisted)
  add column if not exists video_title text,       -- from oEmbed at approval, or typed by the reviewer
  add column if not exists video_thumb text,       -- our copy in storage, set at approval
  add column if not exists video_check_req bigint, -- pg_net request id while a check is in flight
  add column if not exists video_check_sent timestamptz,
  add column if not exists video_checked_at timestamptz;

alter table memorial_contributions drop constraint if exists memorial_contributions_kind_check;
alter table memorial_contributions add constraint memorial_contributions_kind_check check (kind in ('bio', 'family', 'video'));
alter table memorial_contributions drop constraint if exists memorial_contributions_status_check;
alter table memorial_contributions add constraint memorial_contributions_status_check
  check (status in ('pending', 'published', 'declined', 'replaced', 'gone'));

-- One published biography and one family block per page; videos are capped at 3 in the functions instead.
drop index if exists memorial_contributions_one_published;
create unique index memorial_contributions_one_published on memorial_contributions (memorial_id, kind)
  where status = 'published' and kind in ('bio', 'family');
create unique index if not exists memorial_contributions_video_once on memorial_contributions (memorial_id, video_provider, video_id)
  where status = 'published' and kind = 'video' and video_id is not null;

grant select (video_provider, video_id, video_title, video_thumb) on memorial_contributions to anon, authenticated;

-- Videos don't make a page indexable on their own.
create or replace function memorial_content_at(p_id text, p_note text, p_note_at timestamptz)
returns timestamptz language sql stable set search_path = public as $$
  select max(t) from (
    select coalesce(reviewed_at, created_at) t from memorial_photos where memorial_id = p_id and status = 'published'
    union all
    select coalesce(published_at, paid_at, created_at) from honour_pages where memorial_id = p_id and status = 'published'
    union all
    select coalesce(reviewed_at, created_at) from memorial_contributions where memorial_id = p_id and status = 'published' and kind <> 'video'
    union all
    select p_note_at where length(btrim(coalesce(p_note, ''))) >= 250  -- NOTE_MIN
  ) s
$$;
revoke all on function memorial_content_at(text, text, timestamptz) from public, anon, authenticated;

-- Recognise a video link. provider null = not a usable link.
create or replace function memorial_video_parse(p_url text, out provider text, out vid text)
language plpgsql immutable set search_path = public as $$
declare u text := btrim(coalesce(p_url, '')); a text[];
begin
  if u = '' or length(u) > 500 or u ~ '\s' then return; end if;
  a := regexp_match(u, '^https?://(?:(?:www|m|music)\.)?(?:youtube\.com|youtube-nocookie\.com)/(?:watch\?(?:[^#]*&)?v=|shorts/|embed/|live/|v/)([A-Za-z0-9_-]{11})(?:[^A-Za-z0-9_-]|$)', 'i');
  if a is null then a := regexp_match(u, '^https?://youtu\.be/([A-Za-z0-9_-]{11})(?:[^A-Za-z0-9_-]|$)', 'i'); end if;
  if a is not null then provider := 'youtube'; vid := a[1]; return; end if;
  a := regexp_match(u, '^https?://(?:www\.)?vimeo\.com/(?:channels/[^/?#]+/|groups/[^/?#]+/videos/|showcase/[0-9]+/video/|video/)?([0-9]{5,12})(?:/([0-9a-f]{6,20}))?(?:[/?#]|$)', 'i');
  if a is null then
    a := regexp_match(u, '^https?://player\.vimeo\.com/video/([0-9]{5,12})(?:\?(?:[^#]*&)?h=([0-9a-f]{6,20}))?', 'i');
  end if;
  if a is not null then provider := 'vimeo'; vid := a[1] || coalesce('/' || lower(a[2]), ''); return; end if;
  if u ~* '^https?://[^/?#@\s]+\.[a-z]{2,}(?::[0-9]+)?(?:[/?#]|$)' then provider := 'link'; vid := null; end if;
end $$;
revoke all on function memorial_video_parse(text) from public, anon, authenticated;

-- Public form: adds p_video_url (default null, so the old form keeps working until the new script loads).
drop function if exists submit_memorial_page(text, text, text, text, text, text, text, text, text, text);
create or replace function submit_memorial_page(
  p_memorial_id text, p_bio text, p_family text, p_photo_url text, p_photo_caption text, p_photo_kind text,
  p_name text, p_email text, p_relation text, p_source text, p_video_url text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m record; code text; a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; i int; v record;
  bio text := btrim(coalesce(p_bio, '')); fam text := btrim(coalesce(p_family, ''));
  url text := btrim(coalesce(p_photo_url, '')); vurl text := btrim(coalesce(p_video_url, ''));
  em text := lower(btrim(coalesce(p_email, ''))); nm text := btrim(coalesce(p_name, ''));
begin
  select id, town into m from memorials where id = p_memorial_id and status = 'published';
  if m.id is null then return jsonb_build_object('ok', false, 'error', 'We couldn''t find that person.'); end if;
  if nm = '' or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'error', 'Please enter your name and a working email.'); end if;
  if bio = '' and fam = '' and url = '' and vurl = '' then
    return jsonb_build_object('ok', false, 'error', 'Please add a short biography, family connections, a photo or a video link.'); end if;
  if bio <> '' and length(bio) < 80 then
    return jsonb_build_object('ok', false, 'error', 'Please write a little more in the biography (at least 80 characters).'); end if;
  if length(bio) > 500 then
    return jsonb_build_object('ok', false, 'error', 'The biography can be up to 500 characters. For a longer life story, use an Honour Page.'); end if;
  if length(fam) > 250 then
    return jsonb_build_object('ok', false, 'error', 'Family connections can be up to 250 characters.'); end if;
  if url <> '' then
    if url not like 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/honour/photo/' || p_memorial_id || '/%' then
      return jsonb_build_object('ok', false, 'error', 'The photo didn''t upload properly. Please try again.'); end if;
    if exists (select 1 from memorial_photos where memorial_id = p_memorial_id and status = 'published') then
      return jsonb_build_object('ok', false, 'error', 'This person already has a photo. You can add more with an Honour Page.'); end if;
    if (select count(*) from memorial_photos where memorial_id = p_memorial_id and status = 'pending') >= 3 then
      return jsonb_build_object('ok', false, 'error', 'A photo for this person is already waiting for review.'); end if;
  end if;
  if vurl <> '' then
    v := memorial_video_parse(vurl);
    if v.provider is null then
      return jsonb_build_object('ok', false, 'error', 'Please paste the full video link, starting with https://'); end if;
    if (select count(*) from memorial_contributions where memorial_id = p_memorial_id and kind = 'video' and status = 'published') >= 3 then
      return jsonb_build_object('ok', false, 'error', 'This page already has 3 videos.'); end if;
    if (select count(*) from memorial_contributions where memorial_id = p_memorial_id and kind = 'video' and status = 'pending') >= 3 then
      return jsonb_build_object('ok', false, 'error', 'Several videos for this person are already waiting for review.'); end if;
    if exists (select 1 from memorial_contributions where memorial_id = p_memorial_id and kind = 'video' and status in ('pending', 'published')
                and ((v.vid is not null and video_provider = v.provider and video_id = v.vid) or (v.vid is null and body = vurl))) then
      return jsonb_build_object('ok', false, 'error', 'That video is already on this page or waiting for review.'); end if;
  end if;
  if (select count(*) from memorial_contributions where memorial_id = p_memorial_id and status = 'pending') >= 6 then
    return jsonb_build_object('ok', false, 'error', 'Several additions to this page are already waiting for review. Please try again in a few days.'); end if;
  if (select count(*) from memorial_contributions where contributor_email = em and created_at > now() - interval '1 day')
   + (select count(*) from memorial_photos where lower(email) = em and created_at > now() - interval '1 day') >= 20 then
    return jsonb_build_object('ok', false, 'error', 'That''s a lot for one day. Please send the rest tomorrow.'); end if;

  code := '';
  for i in 1..8 loop code := code || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;

  if bio <> '' then
    insert into memorial_contributions (memorial_id, town, kind, body, contributor_name, contributor_email, relationship, source, batch_code)
    values (m.id, m.town, 'bio', bio, left(nm, 120), left(em, 200), left(nullif(btrim(p_relation), ''), 80), left(nullif(btrim(p_source), ''), 300), code);
  end if;
  if fam <> '' then
    insert into memorial_contributions (memorial_id, town, kind, body, contributor_name, contributor_email, relationship, source, batch_code)
    values (m.id, m.town, 'family', fam, left(nm, 120), left(em, 200), left(nullif(btrim(p_relation), ''), 80), left(nullif(btrim(p_source), ''), 300), code);
  end if;
  if vurl <> '' then
    insert into memorial_contributions (memorial_id, town, kind, body, video_provider, video_id, contributor_name, contributor_email, relationship, source, batch_code)
    values (m.id, m.town, 'video', vurl, v.provider, v.vid, left(nm, 120), left(em, 200), left(nullif(btrim(p_relation), ''), 80), left(nullif(btrim(p_source), ''), 300), code);
  end if;
  if url <> '' then
    insert into memorial_photos (memorial_id, town, url, caption, kind, shared_by, relation, email, batch_code)
    values (m.id, m.town, url, left(nullif(btrim(p_photo_caption), ''), 200),
            case when p_photo_kind in ('portrait', 'headstone', 'other') then p_photo_kind else 'portrait' end,
            left(nm, 120), left(nullif(btrim(p_relation), ''), 80), left(em, 200), code);
  end if;
  return jsonb_build_object('ok', true, 'code', code);
end $$;
revoke all on function submit_memorial_page(text, text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function submit_memorial_page(text, text, text, text, text, text, text, text, text, text, text) to anon, authenticated;

-- Reviewer decision. Videos: no replacing, at most 3 published; title and thumbnail come from the admin function.
drop function if exists memorial_contribution_decide(uuid, boolean, text);
create or replace function memorial_contribution_decide(p_id uuid, p_ok boolean, p_body text,
  p_video_title text default null, p_video_thumb text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; b text := btrim(coalesce(p_body, '')); vt text := nullif(btrim(coalesce(p_video_title, '')), '');
begin
  select * into c from memorial_contributions where id = p_id for update;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'Not found'); end if;
  if not p_ok then
    update memorial_contributions set status = 'declined', reviewed_at = now() where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'declined');
  end if;
  if c.kind = 'video' then
    if c.status = 'published' then return jsonb_build_object('ok', true, 'status', 'published'); end if;
    if (select count(*) from memorial_contributions where memorial_id = c.memorial_id and kind = 'video' and status = 'published') >= 3 then
      return jsonb_build_object('ok', false, 'error', 'This page already has 3 videos. Decline this one, or remove another first.'); end if;
    if c.video_id is not null and exists (select 1 from memorial_contributions where memorial_id = c.memorial_id and kind = 'video'
        and status = 'published' and video_provider = c.video_provider and video_id = c.video_id) then
      return jsonb_build_object('ok', false, 'error', 'That video is already on this page. Decline this one.'); end if;
    if p_video_thumb is not null and p_video_thumb not like 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/honour/video/%' then
      return jsonb_build_object('ok', false, 'error', 'Bad thumbnail address.'); end if;
    update memorial_contributions set status = 'published', reviewed_at = now(), video_title = left(vt, 200),
           video_thumb = p_video_thumb, video_checked_at = now(), video_check_req = null
     where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'published');
  end if;
  if b <> '' and length(b) > 1500 then return jsonb_build_object('ok', false, 'error', 'Too long (1,500 characters at most).'); end if;
  update memorial_contributions set status = 'replaced'
   where memorial_id = c.memorial_id and kind = c.kind and status = 'published' and id <> p_id;
  update memorial_contributions set status = 'published', reviewed_at = now(), body = case when b <> '' then b else body end
   where id = p_id;
  return jsonb_build_object('ok', true, 'status', 'published');
end $$;
revoke all on function memorial_contribution_decide(uuid, boolean, text, text, text) from public, anon, authenticated;

-- Status page: adds "Video for ...". A video later hidden by the weekly check still shows as published here.
create or replace function submission_status(code text)
returns table (title text, kind text, status text, town text, rm text, created_at timestamptz)
language sql security definer set search_path = public as $$
  select * from (
    select i.title, i.kind, i.status, i.town, i.rm, i.created_at
      from items i
     where length(code) between 8 and 16 and i.batch_code = upper(code) and i.origin = 'community'
    union all
    select (case c.kind when 'bio' then 'Biography of ' when 'video' then 'Video for ' else 'Family connections for ' end) || m.name,
           c.kind, case when c.status in ('replaced', 'gone') then 'published' else c.status end, c.town, null::text, c.created_at
      from memorial_contributions c join memorials m on m.id = c.memorial_id
     where length(code) between 8 and 16 and c.batch_code = upper(code)
    union all
    select 'Photo of ' || m.name, 'photo', case p.status when 'rejected' then 'declined' else p.status end, p.town, null::text, p.created_at
      from memorial_photos p join memorials m on m.id = p.memorial_id
     where length(code) between 8 and 16 and p.batch_code = upper(code)
  ) x
  order by created_at
  limit 50;
$$;
revoke all on function submission_status(text) from public;
grant execute on function submission_status(text) to anon, authenticated;

-- Weekly "is this video still there?" check through oEmbed (pg_net is asynchronous: send now, read next run).
create or replace function memorial_video_check(p_batch int default 20)
returns void language plpgsql security definer set search_path = public, net as $$
declare r record; req bigint; page text;
begin
  -- 1. Read finished checks.
  for r in select c.id, c.memorial_id, c.status, c.video_provider, c.video_id, x.status_code
             from memorial_contributions c join net._http_response x on x.id = c.video_check_req
            where c.video_check_req is not null loop
    if r.status_code in (400, 401, 403, 404) then  -- YouTube answers 400 for a video id that no longer exists
      update memorial_contributions set status = case when status = 'published' then 'gone' else status end,
             video_check_req = null, video_checked_at = now() where id = r.id;
    elsif r.status_code = 200 then
      update memorial_contributions set
             status = case when status = 'gone'
                        and (select count(*) from memorial_contributions o where o.memorial_id = r.memorial_id and o.kind = 'video' and o.status = 'published') < 3
                        and not exists (select 1 from memorial_contributions o where o.memorial_id = r.memorial_id and o.kind = 'video' and o.status = 'published'
                                         and o.video_provider = r.video_provider and o.video_id = r.video_id)
                       then 'published' else status end,
             video_check_req = null, video_checked_at = now() where id = r.id;
    else  -- rate limit, timeout, server error: try again next run
      update memorial_contributions set video_check_req = null where id = r.id;
    end if;
  end loop;
  -- Requests that never got an answer.
  update memorial_contributions set video_check_req = null
   where video_check_req is not null and video_check_sent < now() - interval '2 hours';
  -- 2. Send this run's checks: each YouTube/Vimeo video about once a week.
  for r in select id, video_provider, video_id from memorial_contributions
            where kind = 'video' and video_provider in ('youtube', 'vimeo') and video_id is not null
              and status in ('published', 'gone') and video_check_req is null
              and coalesce(video_checked_at, reviewed_at, created_at) < now() - interval '7 days'
            order by coalesce(video_checked_at, reviewed_at, created_at) limit p_batch loop
    page := case r.video_provider when 'youtube' then 'https://www.youtube.com/watch?v=' || r.video_id else 'https://vimeo.com/' || r.video_id end;
    req := net.http_get(
      url := case r.video_provider when 'youtube' then 'https://www.youtube.com/oembed' else 'https://vimeo.com/api/oembed.json' end,
      params := jsonb_build_object('format', 'json', 'url', page),
      headers := jsonb_build_object('Referer', 'https://www.towntales.ca/'),
      timeout_milliseconds := 8000);
    update memorial_contributions set video_check_req = req, video_check_sent = now() where id = r.id;
  end loop;
end $$;
revoke all on function memorial_video_check(int) from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'memorial-video-check';
select cron.schedule('memorial-video-check', '7,37 * * * *', 'select public.memorial_video_check(20)');
