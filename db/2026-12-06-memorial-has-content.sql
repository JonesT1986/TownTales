-- Memorial pages: only pages with real content go to Google (Dec 6 2026).
-- Search Console (Dec 6): ~84k memorial pages "Discovered - currently not indexed" after ~90k thin
-- name-only pages went into the sitemap Nov 23-27. From now on a memorial page is indexable and in the
-- sitemap only when has_content is true. Everything else is noindex,follow and out of the sitemap.
--
-- Counts as content (any one):
--   * an approved photo (memorial_photos.status = 'published')
--   * a published Honour Page (photos + life story)
--   * a note of 250+ characters: a real biography or service record. The short notes from the original
--     data loads ("Block 12, Lot 76, Grave 6.") do not count. Change NOTE_MIN below to tune this.
-- content_updated_at is the sitemap's <lastmod>: the latest approval date.
-- has_content is kept up to date by triggers, whichever path approves or declines (admin screen, SQL, etc.).

alter table memorials add column if not exists has_content boolean not null default false;
alter table memorials add column if not exists content_updated_at timestamptz;
create index if not exists memorials_has_content_idx on memorials (id) include (town, content_updated_at)
  where has_content and status = 'published';

-- When did this memorial last gain approved content? null = it has none.
-- p_note_at: the time to use for a qualifying note (when it was written, or the last known content time).
create or replace function memorial_content_at(p_id text, p_note text, p_note_at timestamptz)
returns timestamptz language sql stable set search_path = public as $$
  select max(t) from (
    select coalesce(reviewed_at, created_at) t from memorial_photos where memorial_id = p_id and status = 'published'
    union all
    select coalesce(published_at, paid_at, created_at) from honour_pages where memorial_id = p_id and status = 'published'
    union all
    select p_note_at where length(btrim(coalesce(p_note, ''))) >= 250  -- NOTE_MIN
  ) s
$$;
revoke all on function memorial_content_at(text, text, timestamptz) from public, anon, authenticated;

-- Recompute one memorial (called by the triggers on the content tables).
create or replace function memorial_content_refresh(p_id text)
returns void language plpgsql security definer set search_path = public as $$
declare t timestamptz;
begin
  if p_id is null then return; end if;
  select memorial_content_at(id, note, coalesce(content_updated_at, created_at)) into t from memorials where id = p_id;
  update memorials set content_updated_at = t, has_content = (t is not null)
   where id = p_id and (content_updated_at is distinct from t or has_content is distinct from (t is not null));
end $$;
revoke all on function memorial_content_refresh(text) from public, anon, authenticated;

-- Memorial row itself: a note written or edited.
create or replace function memorials_content_trg()
returns trigger language plpgsql security definer set search_path = public as $$
declare note_at timestamptz;
begin
  note_at := case
    when tg_op = 'INSERT' then coalesce(new.created_at, now())
    when new.note is distinct from old.note then now()
    else coalesce(old.content_updated_at, new.created_at) end;
  new.content_updated_at := memorial_content_at(new.id, new.note, note_at);
  new.has_content := new.content_updated_at is not null;
  return new;
end $$;
drop trigger if exists memorials_content on memorials;
create trigger memorials_content before insert or update of note on memorials
  for each row execute function memorials_content_trg();

-- Content tables: approve, decline, remove, move.
create or replace function memorial_content_child_trg()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then perform memorial_content_refresh(old.memorial_id); end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.memorial_id is distinct from old.memorial_id) then
    perform memorial_content_refresh(new.memorial_id);
  end if;
  return null;
end $$;
drop trigger if exists memorial_photos_content on memorial_photos;
create trigger memorial_photos_content after insert or delete or update of status, memorial_id, reviewed_at on memorial_photos
  for each row execute function memorial_content_child_trg();
drop trigger if exists honour_pages_content on honour_pages;
create trigger honour_pages_content after insert or delete or update of status, memorial_id, published_at on honour_pages
  for each row execute function memorial_content_child_trg();

-- Towns that have at least one published name (for the town /remembrance pages in sitemap-core.xml).
create or replace function memorial_towns()
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(town order by town), '[]'::jsonb) from (select distinct town from memorials where status = 'published') x
$$;
grant execute on function memorial_towns() to anon, authenticated;

-- Backfill.
update memorials set has_content = true, content_updated_at = created_at
 where length(btrim(coalesce(note, ''))) >= 250;
select memorial_content_refresh(memorial_id) from (
  select memorial_id from memorial_photos where status = 'published'
  union select memorial_id from honour_pages where status = 'published') x;
