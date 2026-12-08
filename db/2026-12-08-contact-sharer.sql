-- "Contact the person who shared this" (Dec 8 2026). Run once in the Supabase SQL editor BEFORE deploying the site change.
-- 1) items.contact_ok: the sharer ticked "OK to contact me". The address itself stays unreadable by visitors (only this yes/no is).
alter table public.items add column if not exists contact_ok boolean not null default false;
grant select (contact_ok), insert (contact_ok) on public.items to anon, authenticated;

-- 2) item_contact_log: used by the item-contact edge function for rate limits. Private: no policies, so only the server can read or write it.
create table if not exists public.item_contact_log (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  from_email text not null,
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists item_contact_log_item_idx on public.item_contact_log (item_id, created_at desc);
create index if not exists item_contact_log_email_idx on public.item_contact_log (from_email, created_at desc);
create index if not exists item_contact_log_ip_idx on public.item_contact_log (ip, created_at desc);
alter table public.item_contact_log enable row level security;
revoke all on public.item_contact_log from anon, authenticated;
