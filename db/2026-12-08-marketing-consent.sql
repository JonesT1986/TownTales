-- Who ticked "Email me about my town's book and new TownTales products", and when. Anyone can add; nobody public can read.
create table public.marketing_consent (
  id uuid primary key default gen_random_uuid(),
  email text not null check (length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  town text not null default '' check (length(town) <= 120),
  source text not null default '' check (length(source) <= 40),
  wording text not null default '' check (length(wording) <= 300),
  created_at timestamptz not null default now()
);
alter table public.marketing_consent enable row level security;
revoke all on public.marketing_consent from anon, authenticated;
grant insert (email, town, source, wording) on public.marketing_consent to anon, authenticated;
create policy marketing_consent_add on public.marketing_consent for insert to anon, authenticated with check (true);
