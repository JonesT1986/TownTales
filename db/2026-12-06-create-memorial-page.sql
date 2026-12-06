-- "Create this page" (Dec 6 2026, step 2 of the memorial-page plan).
-- Anyone can add to a memorial page, free: a short biography (80-500 characters), family connections, and the
-- one free photo (memorial_photos, as before). Nothing is public until a reviewer approves it. Each send gets a
-- status code, checked at /#status-<code> like the upload form. Approval sets memorials.has_content through the
-- triggers from 2026-12-06-memorial-has-content.sql, so the page becomes indexable and enters the sitemap.
-- Honour Pages (paid: full story, 6 photos, "Placed by", certificate) are unchanged.

create table if not exists memorial_contributions (
  id uuid primary key default gen_random_uuid(),
  memorial_id text not null references memorials(id) on delete cascade,
  town text not null,
  kind text not null check (kind in ('bio', 'family')),
  body text not null,
  contributor_name text not null,
  contributor_email text not null,          -- private: never granted to the public role
  relationship text,
  source text,
  batch_code text,
  status text not null default 'pending' check (status in ('pending', 'published', 'declined', 'replaced')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists memorial_contributions_mem_idx on memorial_contributions (memorial_id);
create index if not exists memorial_contributions_pending_idx on memorial_contributions (created_at) where status = 'pending';
create index if not exists memorial_contributions_code_idx on memorial_contributions (batch_code) where batch_code is not null;
create unique index if not exists memorial_contributions_one_published on memorial_contributions (memorial_id, kind) where status = 'published';

alter table memorial_contributions enable row level security;
drop policy if exists memorial_contributions_read on memorial_contributions;
create policy memorial_contributions_read on memorial_contributions for select using (status = 'published');
revoke all on memorial_contributions from anon, authenticated;
grant select (id, memorial_id, town, kind, body, contributor_name, relationship, source, status, created_at, reviewed_at)
  on memorial_contributions to anon, authenticated;

-- The free photo now carries the same status code.
alter table memorial_photos add column if not exists batch_code text;
create index if not exists memorial_photos_code_idx on memorial_photos (batch_code) where batch_code is not null;

-- Content now also includes an approved biography or family connections.
create or replace function memorial_content_at(p_id text, p_note text, p_note_at timestamptz)
returns timestamptz language sql stable set search_path = public as $$
  select max(t) from (
    select coalesce(reviewed_at, created_at) t from memorial_photos where memorial_id = p_id and status = 'published'
    union all
    select coalesce(published_at, paid_at, created_at) from honour_pages where memorial_id = p_id and status = 'published'
    union all
    select coalesce(reviewed_at, created_at) from memorial_contributions where memorial_id = p_id and status = 'published'
    union all
    select p_note_at where length(btrim(coalesce(p_note, ''))) >= 250  -- NOTE_MIN
  ) s
$$;
revoke all on function memorial_content_at(text, text, timestamptz) from public, anon, authenticated;

drop trigger if exists memorial_contributions_content on memorial_contributions;
create trigger memorial_contributions_content after insert or delete or update of status, memorial_id, reviewed_at on memorial_contributions
  for each row execute function memorial_content_child_trg();

-- Public form: one call sends everything, returns the status code.
create or replace function submit_memorial_page(
  p_memorial_id text, p_bio text, p_family text, p_photo_url text, p_photo_caption text, p_photo_kind text,
  p_name text, p_email text, p_relation text, p_source text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m record; code text; a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; i int;
  bio text := btrim(coalesce(p_bio, '')); fam text := btrim(coalesce(p_family, ''));
  url text := btrim(coalesce(p_photo_url, '')); em text := lower(btrim(coalesce(p_email, ''))); nm text := btrim(coalesce(p_name, ''));
begin
  select id, town into m from memorials where id = p_memorial_id and status = 'published';
  if m.id is null then return jsonb_build_object('ok', false, 'error', 'We couldn''t find that person.'); end if;
  if nm = '' or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'error', 'Please enter your name and a working email.'); end if;
  if bio = '' and fam = '' and url = '' then
    return jsonb_build_object('ok', false, 'error', 'Please add a short biography, family connections or a photo.'); end if;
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
  if url <> '' then
    insert into memorial_photos (memorial_id, town, url, caption, kind, shared_by, relation, email, batch_code)
    values (m.id, m.town, url, left(nullif(btrim(p_photo_caption), ''), 200),
            case when p_photo_kind in ('portrait', 'headstone', 'other') then p_photo_kind else 'portrait' end,
            left(nm, 120), left(nullif(btrim(p_relation), ''), 80), left(em, 200), code);
  end if;
  return jsonb_build_object('ok', true, 'code', code);
end $$;
revoke all on function submit_memorial_page(text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function submit_memorial_page(text, text, text, text, text, text, text, text, text, text) to anon, authenticated;

-- Reviewer decision (admin edge function, service role only). Approving replaces the page's earlier
-- biography or family block of the same kind, in one transaction. p_body: the reviewer's edited text, or null.
create or replace function memorial_contribution_decide(p_id uuid, p_ok boolean, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; b text := btrim(coalesce(p_body, ''));
begin
  select * into c from memorial_contributions where id = p_id for update;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'Not found'); end if;
  if not p_ok then
    update memorial_contributions set status = 'declined', reviewed_at = now() where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'declined');
  end if;
  if b <> '' and length(b) > 1500 then return jsonb_build_object('ok', false, 'error', 'Too long (1,500 characters at most).'); end if;
  update memorial_contributions set status = 'replaced'
   where memorial_id = c.memorial_id and kind = c.kind and status = 'published' and id <> p_id;
  update memorial_contributions set status = 'published', reviewed_at = now(), body = case when b <> '' then b else body end
   where id = p_id;
  return jsonb_build_object('ok', true, 'status', 'published');
end $$;
revoke all on function memorial_contribution_decide(uuid, boolean, text) from public, anon, authenticated;

-- Status page: the upload form's items, plus memorial additions and photos sent with the same code.
create or replace function submission_status(code text)
returns table (title text, kind text, status text, town text, rm text, created_at timestamptz)
language sql security definer set search_path = public as $$
  select * from (
    select i.title, i.kind, i.status, i.town, i.rm, i.created_at
      from items i
     where length(code) between 8 and 16 and i.batch_code = upper(code) and i.origin = 'community'
    union all
    select (case c.kind when 'bio' then 'Biography of ' else 'Family connections for ' end) || m.name,
           c.kind, case c.status when 'replaced' then 'published' else c.status end, c.town, null::text, c.created_at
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
