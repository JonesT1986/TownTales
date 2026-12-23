-- Dec 22 2026: rate limits for emailed log-in codes (login-code function). Stores no codes. Additive; safe to run twice.
create table if not exists public.login_code_log (
  id bigint generated always as identity primary key,
  email text not null, ip text not null default '', created_at timestamptz not null default now()
);
create index if not exists login_code_log_at on public.login_code_log (created_at);
alter table public.login_code_log enable row level security;
revoke all on public.login_code_log from anon, authenticated;

-- Records one request and says whether it may go ahead: 4 per email per 15 min, 15 per network per hour, 300 a day in all.
create or replace function public.login_code_allow(p_email text, p_ip text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('login_code'));
  delete from login_code_log where created_at < now() - interval '2 days';
  if (select count(*) from login_code_log where email = p_email and created_at > now() - interval '15 minutes') >= 4
  or (p_ip <> '' and (select count(*) from login_code_log where ip = p_ip and created_at > now() - interval '1 hour') >= 15)
  or (select count(*) from login_code_log where created_at > now() - interval '1 day') >= 300 then return false; end if;
  insert into login_code_log(email, ip) values (p_email, p_ip);
  return true;
end $$;
revoke all on function public.login_code_allow(text, text) from public, anon, authenticated;
grant execute on function public.login_code_allow(text, text) to service_role;
