-- Dec 14 2026: remember when the buyer's confirmation email was sent. Safe to run more than once.
alter table public.book_orders add column if not exists confirm_sent_at timestamptz;
