-- Dec 28 2026: private log of visitor sends that failed (towntales-send.js writes here through log_upload_error).
-- No emails, names or message text are kept: anything that looks like an email is blanked. Additive; safe to run twice.
create table if not exists public.upload_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  town text,
  step text not null,
  error text not null default ''
);
create index if not exists upload_errors_at on public.upload_errors (created_at desc);
alter table public.upload_errors enable row level security;
revoke all on public.upload_errors from anon, authenticated;

create or replace function public.log_upload_error(p_town text, p_step text, p_error text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(btrim(p_step), '') = '' then return; end if;
  delete from upload_errors where created_at < now() - interval '180 days';
  -- a broken page or a prankster can't fill the table
  if (select count(*) from upload_errors where created_at > now() - interval '1 day') >= 500 then return; end if;
  insert into upload_errors (town, step, error) values (
    nullif(left(regexp_replace(lower(coalesce(p_town, '')), '[^a-z0-9-]', '', 'g'), 140), ''),
    left(regexp_replace(p_step, '[^[:space:]@]+@[^[:space:]@]+', '[email]', 'g'), 80),
    left(regexp_replace(coalesce(p_error, ''), '[^[:space:]@]+@[^[:space:]@]+', '[email]', 'g'), 300));
end $$;
revoke all on function public.log_upload_error(text, text, text) from public;
grant execute on function public.log_upload_error(text, text, text) to anon, authenticated, service_role;
