-- Book requests: how many of each edition (Dec 8 2026). NOT APPLIED YET. Apply before the site change goes live,
-- then deploy book-request-email so the confirmation lists each edition.
alter table public.book_interest
  add column if not exists qty_paperback smallint not null default 0 check (qty_paperback between 0 and 20),
  add column if not exists qty_hardcover smallint not null default 0 check (qty_hardcover between 0 and 20),
  add column if not exists qty_digital smallint not null default 0 check (qty_digital between 0 and 20);
alter table public.book_interest drop constraint book_interest_copies_check;
alter table public.book_interest add constraint book_interest_copies_check check (copies between 1 and 60);

drop function public.book_confirm_pending(integer);
create function public.book_confirm_pending(p_limit integer default 20)
returns table(id uuid, email text, name text, town_slug text, town_name text, format text, copies integer, unsub_token uuid, qty_paperback smallint, qty_hardcover smallint, qty_digital smallint)
language sql security definer set search_path to 'public' as $$
  select distinct on (lower(b.email), b.town) b.id, b.email, b.name, b.town, t.name, b.format, b.copies, b.unsub_token, b.qty_paperback, b.qty_hardcover, b.qty_digital
  from book_interest b join towns t on t.slug = b.town
  where b.confirm_sent_at is null and not b.confirm_held
    and b.created_at < now() - interval '2 minutes'
    and not exists (select 1 from town_books k where k.slug = b.town)
    and not exists (select 1 from book_interest o where lower(o.email)=lower(b.email) and o.town=b.town and o.confirm_sent_at is not null)
    and (select count(*) from book_interest o where lower(o.email)=lower(b.email) and o.confirm_sent_at > now() - interval '24 hours') < 3
  order by lower(b.email), b.town, b.created_at desc
  limit p_limit;
$$;
revoke all on function public.book_confirm_pending(integer) from public, anon, authenticated;
grant execute on function public.book_confirm_pending(integer) to service_role;

-- How many of each, for the admin list. Needs the request's random id; returns counts only.
create or replace function public.book_qty(p_ids uuid[])
returns table(id uuid, qty_paperback smallint, qty_hardcover smallint, qty_digital smallint)
language sql stable security definer set search_path to 'public' as $$
  select b.id, b.qty_paperback, b.qty_hardcover, b.qty_digital from book_interest b where b.id = any(p_ids[1:5000]);
$$;
grant execute on function public.book_qty(uuid[]) to anon, authenticated;
