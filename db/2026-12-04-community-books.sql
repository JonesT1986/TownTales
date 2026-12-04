-- Dec 4, 2026 — Community Books: authors list their own local history books for sale.
-- Nothing is public until the admin publishes it. Author email/phone are never public.
-- Additive only; safe to run twice.
begin;

create table if not exists public.community_books (
  id uuid primary key default gen_random_uuid(),
  town text references public.towns(slug) on update cascade on delete set null,
  title text not null,
  author_name text not null,
  description text not null,
  published_year text,
  price_cents integer not null check (price_cents between 100 and 100000),
  cover_path text,
  cover_url text,
  buy_url text check (buy_url is null or buy_url ~ '^https://buy\.stripe\.com/[A-Za-z0-9_]+$'),
  status text not null default 'pending' check (status in ('pending','published','hidden')),
  created_at timestamptz not null default now()
);
create index if not exists community_books_town_idx on public.community_books (town) where status = 'published';

create table if not exists public.community_book_contacts (
  book_id uuid primary key references public.community_books(id) on delete cascade,
  email text not null,
  phone text,
  rights text not null check (rights in ('author','permission')),
  terms_accepted_at timestamptz not null default now(),
  admin_note text
);

alter table public.community_books enable row level security;
alter table public.community_book_contacts enable row level security;
revoke all on public.community_books from anon, authenticated;
revoke all on public.community_book_contacts from anon, authenticated;
grant select (id, town, title, author_name, description, published_year, price_cents, cover_url, buy_url, status, created_at)
  on public.community_books to anon, authenticated;
drop policy if exists "public read published" on public.community_books;
create policy "public read published" on public.community_books for select using (status = 'published');

create or replace function public.submit_community_book(
  p_town text, p_title text, p_author text, p_description text, p_year text,
  p_price integer, p_email text, p_phone text, p_rights text, p_terms boolean, p_cover_ext text
) returns json language plpgsql security definer set search_path = public as $$
declare v_id uuid := gen_random_uuid(); v_town text; v_path text;
  v_email text := lower(left(trim(coalesce(p_email,'')), 200));
begin
  if coalesce(trim(p_title),'') = '' or coalesce(trim(p_author),'') = '' or coalesce(trim(p_description),'') = '' then
    return json_build_object('ok', false, 'error', 'Please fill in the title, author and description.');
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return json_build_object('ok', false, 'error', 'Please enter a working email address.');
  end if;
  if p_price is null or p_price < 100 or p_price > 100000 then
    return json_build_object('ok', false, 'error', 'Please enter a price between $1 and $1,000.');
  end if;
  if coalesce(p_rights,'') not in ('author','permission') or p_terms is not true then
    return json_build_object('ok', false, 'error', 'Please confirm you may sell this book and agree to the terms.');
  end if;
  if (select count(*) from community_book_contacts c join community_books b on b.id = c.book_id
      where c.email = v_email and b.created_at > now() - interval '24 hours') >= 5
     or (select count(*) from community_books where status = 'pending' and created_at > now() - interval '24 hours') >= 100 then
    return json_build_object('ok', false, 'error', 'Too many listings today. Please email towntalesinfo@gmail.com.');
  end if;
  select slug into v_town from towns where slug = p_town and coalesce(hidden,false) = false;
  if p_cover_ext in ('jpg','png','webp') then v_path := v_id::text || '/cover.' || p_cover_ext; end if;
  insert into community_books (id, town, title, author_name, description, published_year, price_cents, cover_path)
  values (v_id, v_town, left(trim(p_title),200), left(trim(p_author),120), left(trim(p_description),2000),
          nullif(left(trim(coalesce(p_year,'')),40),''), p_price, v_path);
  insert into community_book_contacts (book_id, email, phone, rights)
  values (v_id, v_email, nullif(left(trim(coalesce(p_phone,'')),40),''), p_rights);
  return json_build_object('ok', true, 'id', v_id, 'cover_path', v_path);
end $$;

create or replace function public.community_cover_open(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from community_books
    where cover_path = p_name and status = 'pending' and created_at > now() - interval '1 hour');
$$;

revoke all on function public.submit_community_book(text,text,text,text,text,integer,text,text,text,boolean,text) from public;
revoke all on function public.community_cover_open(text) from public;
grant execute on function public.submit_community_book(text,text,text,text,text,integer,text,text,text,boolean,text) to anon, authenticated;
grant execute on function public.community_cover_open(text) to anon, authenticated;

-- Covers wait in a private bucket; the admin function copies them to the public one on publish.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('community-covers-pending', 'community-covers-pending', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('community-covers', 'community-covers', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "community cover upload" on storage.objects;
create policy "community cover upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'community-covers-pending' and public.community_cover_open(name));

commit;
