-- Dec 14 2026: every paid book order is recorded here by the book-orders webhook, and shown on the admin "Orders" tab.
-- Safe to run more than once. Nothing here sends email or prints anything.
create table if not exists public.book_orders (
  id uuid primary key default gen_random_uuid(),
  stripe_session_id text not null unique,
  accept_id uuid references public.book_accepts(id) on delete set null,
  town text,
  edition text,
  pages integer,
  copies integer not null default 1,
  buyer_name text,
  email text,
  phone text,
  ship jsonb,
  addons jsonb,
  send_to jsonb,
  amount_cents integer,
  currency text,
  paid_at timestamptz not null default now(),
  done_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists book_orders_open on public.book_orders(paid_at desc) where done_at is null;
alter table public.book_orders enable row level security;
revoke all on public.book_orders from anon, authenticated;
