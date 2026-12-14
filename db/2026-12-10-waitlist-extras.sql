-- Dec 10 2026: waitlist extras. NOT APPLIED YET (goes live together with the accept-timeline/progress-email SQL).
-- Notes and Ordered/Paid on each request, RM requests in the email tools, and a notice to Travis on new sign-ups.
alter table public.book_interest
  add column if not exists admin_note text not null default '',
  add column if not exists order_status text not null default '' check (order_status in ('','ordered','paid')),
  add column if not exists admin_seen_at timestamptz;
alter table public.rm_book_interest
  add column if not exists admin_note text not null default '',
  add column if not exists order_status text not null default '' check (order_status in ('','ordered','paid')),
  add column if not exists admin_seen_at timestamptz;
-- Existing sign-ups count as already seen, so the first notice only lists new ones.
update public.book_interest set admin_seen_at = now() where admin_seen_at is null;
update public.rm_book_interest set admin_seen_at = now() where admin_seen_at is null;

-- The unsubscribe link now works for RM book requests too (they get Travis's emails from the admin page).
create or replace function public.book_unsubscribe(tok uuid)
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare n integer; m integer;
begin
  update public.book_interest set updates_ok = false where unsub_token = tok;
  get diagnostics n = row_count;
  update public.rm_book_interest set updates_ok = false where unsub_token = tok;
  get diagnostics m = row_count;
  return n + m > 0;
end $$;

-- New sign-ups Travis hasn't been told about (waits 3 minutes so a quick double sign-up lands in one notice).
create or replace function public.book_signup_notice_pending()
returns table(id uuid, kind text, place text, place_name text, name text, email text, format text, copies integer, qty_paperback smallint, qty_hardcover smallint, qty_digital smallint, created_at timestamptz)
language sql security definer set search_path to 'public' as $$
  select b.id, 'town', b.town, coalesce(t.name, b.town), b.name, b.email, b.format, b.copies, b.qty_paperback, b.qty_hardcover, b.qty_digital, b.created_at
  from book_interest b left join towns t on t.slug = b.town
  where b.admin_seen_at is null and b.created_at < now() - interval '3 minutes'
  union all
  select r.id, 'rm', r.rm, coalesce(m.name, r.rm), r.name, r.email, r.format, r.copies, 0::smallint, 0::smallint, 0::smallint, r.created_at
  from rm_book_interest r left join rms m on m.slug = r.rm
  where r.admin_seen_at is null and r.created_at < now() - interval '3 minutes'
  order by created_at limit 200;
$$;
create or replace function public.book_signup_notice_mark(p_ids uuid[])
returns void language sql security definer set search_path to 'public' as $$
  update book_interest set admin_seen_at = now() where id = any(p_ids);
  update rm_book_interest set admin_seen_at = now() where id = any(p_ids);
$$;
revoke all on function public.book_signup_notice_pending(), public.book_signup_notice_mark(uuid[]) from public, anon, authenticated;
grant execute on function public.book_signup_notice_pending(), public.book_signup_notice_mark(uuid[]) to service_role;

-- follow_tick (runs every 10 minutes) also wakes follow-notify when there are new sign-ups to tell Travis about.
create or replace function public.follow_tick()
returns void language plpgsql security definer set search_path to 'public', 'vault' as $$
declare v_url text; v_key text;
begin
  perform follow_check_book_stages();
  delete from page_changes where created_at < now() - interval '120 days';
  if exists (select 1 from follow_stage_pending(1)) or exists (select 1 from book_interest_stage_pending(1)) or exists (select 1 from book_signup_notice_pending()) then
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'follow_notify_url';
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'follow_notify_key';
    if v_url is not null and v_key is not null then
      perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', v_key), body := '{"action":"send"}'::jsonb);
    end if;
  end if;
exception when others then null;
end $$;
