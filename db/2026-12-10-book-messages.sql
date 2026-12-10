-- Admin emails to people waiting on a book (Dec 10 2026). Applied Dec 10 2026 (migration book_waitlist_messages).
-- Used by book-notify actions msg-send and msg-history.
create table if not exists public.book_messages (
  id uuid primary key default gen_random_uuid(),
  town text not null default '',
  subject text not null,
  body text not null,
  recipients integer not null default 0,
  sent integer not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.book_message_sends (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.book_messages(id) on delete cascade,
  interest_id uuid,
  email text not null,
  sent_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists book_message_sends_interest on public.book_message_sends(interest_id, created_at desc);
create index if not exists book_message_sends_msg on public.book_message_sends(message_id);
alter table public.book_messages enable row level security;
alter table public.book_message_sends enable row level security;
revoke all on public.book_messages, public.book_message_sends from anon, authenticated;
