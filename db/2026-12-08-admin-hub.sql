-- People list and private book review links. Service role only: no public policies.
create table public.people (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'resident' check (kind in ('resident','org')),
  name text not null default '',
  email text not null unique check (email = lower(email)),
  towns text[] not null default '{}',
  sources text[] not null default '{}',
  contacted_at date,
  replied boolean not null default false,
  do_not_contact boolean not null default false,
  ok_marketing_at timestamptz,
  note text not null default '',
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.review_books (
  id uuid primary key default gen_random_uuid(),
  town text not null default '',
  title text not null,
  path text not null,
  created_at timestamptz not null default now()
);
create table public.review_links (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  book_id uuid not null references public.review_books(id) on delete cascade,
  name text not null,
  expires_at timestamptz not null default now() + interval '14 days',
  off boolean not null default false,
  opened_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.review_notes (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.review_links(id) on delete cascade,
  page text not null default '',
  note text not null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.people enable row level security;
alter table public.review_books enable row level security;
alter table public.review_links enable row level security;
alter table public.review_notes enable row level security;
revoke all on public.people, public.review_books, public.review_links, public.review_notes from anon, authenticated;

-- Gathers everyone who has given an email on the site. Never overwrites what Travis typed.
create or replace function public.people_sync() returns void language sql security definer set search_path = public as $$
  with src as (
    select email, name, town, 'book request' as source, null::timestamptz as ok_at from book_interest
    union all select email, name, '', 'RM book request', null from rm_book_interest
    union all select contact_email, contributor, town, 'shared history', null from items where coalesce(contact_email,'') <> ''
    union all select email, name, town, 'voted', null from book_votes
    union all select uploader_email, uploader_name, town, 'sent a book', null from book_uploads
    union all select submitter_email, submitter_name, '', 'memorial', null from memorial_submissions
    union all select contributor_email, contributor_name, town, 'memorial', null from memorial_contributions
    union all select email, '', town, source, created_at from marketing_consent
  ), g as (
    select lower(trim(email)) as email,
      coalesce((array_agg(trim(name)) filter (where coalesce(trim(name),'') <> ''))[1], '') as name,
      coalesce(array_agg(distinct town) filter (where coalesce(town,'') <> ''), '{}') as towns,
      array_agg(distinct source) as sources, max(ok_at) as ok_at
    from src where coalesce(email,'') ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' group by 1
  )
  insert into people as p (email, name, towns, sources, ok_marketing_at)
  select email, left(name,120), towns, sources, ok_at from g
  on conflict (email) do update set
    name = case when p.name = '' then excluded.name else p.name end,
    towns = (select coalesce(array_agg(distinct x), '{}') from unnest(p.towns || excluded.towns) x),
    sources = (select coalesce(array_agg(distinct x), '{}') from unnest(p.sources || excluded.sources) x),
    ok_marketing_at = coalesce(excluded.ok_marketing_at, p.ok_marketing_at);
$$;
revoke all on function public.people_sync() from public, anon, authenticated;
grant execute on function public.people_sync() to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review', 'review', false, 20971520, array['application/pdf']) on conflict (id) do nothing;
