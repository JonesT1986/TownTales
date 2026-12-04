-- Submission status (Dec 1 2026): each send from the upload form gets a short code.
-- Anyone holding the code can see the status of those items, and nothing else.
alter table items add column if not exists batch_code text;
create index if not exists items_batch_code_idx on items (batch_code) where batch_code is not null;
grant insert (batch_code) on items to anon, authenticated;

create or replace function submission_status(code text)
returns table (title text, kind text, status text, town text, rm text, created_at timestamptz)
language sql security definer set search_path = public as $$
  select i.title, i.kind, i.status, i.town, i.rm, i.created_at
  from items i
  where length(code) between 8 and 16 and i.batch_code = upper(code) and i.origin = 'community'
  order by i.created_at, i.id
  limit 50;
$$;
revoke all on function submission_status(text) from public;
grant execute on function submission_status(text) to anon, authenticated;
