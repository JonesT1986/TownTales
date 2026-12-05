-- Dec 4, 2026 — Book goals, three levels and the ready-to-print vote. Additive only; safe to run twice.
begin;

create table if not exists public.town_goals (
  town text primary key references public.towns(slug) on update cascade on delete cascade,
  main_street_url text check (main_street_url is null or main_street_url ~ '^https://'),
  main_street_credit text,
  last_call_at timestamptz,          -- set when the 5th "yes" arrives; 30 days later the book closes
  updated_at timestamptz not null default now()
);
alter table public.town_goals enable row level security;
revoke all on public.town_goals from anon, authenticated;

create table if not exists public.book_votes (
  id uuid primary key default gen_random_uuid(),
  town text not null references public.towns(slug) on update cascade on delete cascade,
  name text not null,
  email text not null,
  choice text not null check (choice in ('yes','more')),
  created_at timestamptz not null default now(),
  unique (town, email)
);
alter table public.book_votes enable row level security;   -- no policies: names and emails are never public
revoke all on public.book_votes from anon, authenticated;

-- Where a town stands. Counts only: no names or emails come out of this.
-- Pages = 14 front/back pages + automated pages (capped at 40% of what the level has to earn) + pages from people.
create or replace function public.book_progress(p_town text) returns jsonb
language sql stable security definer set search_path = public as $$
with t as (select slug, name, prov from towns where slug = p_town and hidden = false),
it as (select kind, origin, coalesce(title,'') || ' ' || coalesce(body,'') as txt, nullif(image_url,'') as img
       from items, t where items.town = t.slug and items.status = 'published'),
tl as (select coalesce(title,'') || ' ' || coalesce(body,'') as txt from timeline, t where timeline.town = t.slug),
w as (
  select
    coalesce((select sum(array_length(regexp_split_to_array(trim(txt), '\s+'), 1)) from tl), 0)
  + coalesce((select sum(array_length(regexp_split_to_array(trim(txt), '\s+'), 1)) from it where origin <> 'community'), 0) as auto_words,
    coalesce((select sum(array_length(regexp_split_to_array(trim(txt), '\s+'), 1)) from it where origin = 'community' and kind in ('story','memory')), 0) as story_words,
    (select count(*) from it where origin = 'community' and kind = 'photo' and img is not null)
  + (select count(*) from memorial_photos mp, t where mp.town = t.slug and mp.status in ('approved','published')) as photos,
    (select count(*) from it where origin = 'community' and kind not in ('photo','story','memory')) as docs,
    (select count(*) from memorials m, t where m.town = t.slug and m.status = 'published') as names
),
p as (
  select photos, docs, story_words, names,
         auto_words / 350.0 + names / 60.0 as auto_pages,
         photos * 0.5 + docs * 0.5 + story_words / 350.0 as people_pages
  from w
),
alltext as (select txt from it union all select txt from tl),
ch(n, label, rx) as (values
  (1, 'The land and first peoples', 'treaty|first nation|m[eé]tis|cree|assiniboine|nakota|saulteaux|dakota|blackfoot|indigenous|buffalo|bison'),
  (2, 'Arrival and first families', 'railway|homestead|settler|surveyor|colony|pioneer|immigra|arriv'),
  (3, 'Building the town', 'store|elevator|hotel|post office|bank|newspaper|lumber|blacksmith|incorporat'),
  (4, 'Faith and learning', 'church|school|parish|congregation|synagogue|teacher|convent'),
  (5, 'Hard years', '\yfire\y|burned|drought|depression|\ywar\y|soldier|flood|influenza|cyclone|tornado|blizzard'),
  (6, 'Town life', 'rink|hockey|curling|baseball|\yfair\y|\yband\y|\yclub\y|celebrat|dance|sports'),
  (7, 'Changing times', 'closed|closure|demolish|consolidat|abandon|discontinu|amalgamat'),
  (8, 'The town today', '\y(199\d|20[0-2]\d)\y')
),
chapters as (
  select n, label, (select count(*) from (select 1 from alltext where alltext.txt ~* ch.rx limit 2) x) >= 2 as done from ch
),
c as (select count(*) filter (where done) as done, jsonb_agg(jsonb_build_object('label', label, 'done', done) order by n) as list from chapters),
g as (select main_street_url, main_street_credit, last_call_at from town_goals, t where town_goals.town = t.slug),
lv(key, label, pages, chapters, photos) as (values ('book','Book',64,5,20), ('hardcover','Hardcover',76,6,25), ('big','Big Book',120,8,60)),
levels as (
  select lv.*,
    floor(14 + least(p.auto_pages, 0.4 * (lv.pages - 14)) + p.people_pages)::int as have,
    floor(least(p.auto_pages, 0.4 * (lv.pages - 14)))::int as auto_have
  from lv, p
),
l as (
  select jsonb_agg(jsonb_build_object('key', key, 'label', label, 'pages', pages, 'chapters', chapters, 'photos', photos,
           'have', have, 'auto', auto_have,
           'met', have >= pages and c.done >= levels.chapters and p.photos >= levels.photos and (select main_street_url from g) is not null)
           order by pages) as list
  from levels, c, p
),
v as (select count(*) filter (where choice = 'yes') as yes, count(*) filter (where choice = 'more') as more from book_votes, t where book_votes.town = t.slug)
select jsonb_build_object(
  'town', t.slug, 'name', t.name, 'prov', t.prov,
  'photos', p.photos, 'peoplePages', floor(p.people_pages)::int, 'names', p.names,
  'chaptersDone', c.done, 'chapters', c.list,
  'mainStreet', (select main_street_url from g), 'mainStreetCredit', (select main_street_credit from g),
  'levels', l.list,
  'level', (select key from levels, jsonb_array_elements(l.list) e where e->>'key' = levels.key and (e->>'met')::boolean order by levels.pages desc limit 1),
  'votingOpen', coalesce((l.list->0->>'met')::boolean, false),
  'yes', v.yes, 'more', v.more, 'needed', 5,
  'lastCallEnds', (select last_call_at + interval '30 days' from g)
)
from t, p, c, l, v;
$$;

create or replace function public.cast_book_vote(p_town text, p_name text, p_email text, p_choice text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(left(trim(coalesce(p_email,'')), 200)); v_name text := left(trim(coalesce(p_name,'')), 100); s jsonb; n int;
begin
  if v_name = '' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'error', 'Please add your name and a real email.'); end if;
  if p_choice not in ('yes','more') then return jsonb_build_object('ok', false, 'error', 'Please choose an answer.'); end if;
  s := book_progress(p_town);
  if s is null or not (s->>'votingOpen')::boolean then return jsonb_build_object('ok', false, 'error', 'Voting is not open for this town yet.'); end if;
  insert into book_votes(town, name, email, choice) values (p_town, v_name, v_email, p_choice)
    on conflict (town, email) do update set choice = excluded.choice, name = excluded.name;
  select count(*) into n from book_votes where town = p_town and choice = 'yes';
  if n >= 5 then update town_goals set last_call_at = coalesce(last_call_at, now()), updated_at = now() where town = p_town; end if;
  return jsonb_build_object('ok', true, 'progress', book_progress(p_town));
end $$;

-- "Towns closest to a book": only towns where a person has done something (shared, asked, or sent the main street photo).
create or replace function public.books_closest(p_limit int default 6) returns setof jsonb
language sql stable security definer set search_path = public as $$
with cand as (
  select town from (
    select town from items where origin = 'community' and status = 'published'
    union select town from book_interest
    union select town from town_goals
  ) x where town is not null and town not in (select slug from town_books where slug <> 'moosomin-sk') limit 60
)
select s from (select book_progress(town) as s from cand) y
where s is not null
order by (s->'levels'->0->>'have')::int desc, (s->>'photos')::int desc, s->>'town'
limit greatest(1, least(p_limit, 24));
$$;

revoke all on function public.book_progress(text), public.cast_book_vote(text,text,text,text), public.books_closest(int) from public;
grant execute on function public.book_progress(text), public.cast_book_vote(text,text,text,text), public.books_closest(int) to anon, authenticated;
commit;
