-- Dec 10 2026: AI models tab (#admin → AI reader → AI models). Safe to run twice.
-- Run together with the rest of the AI reader setup (after db/2026-11-27-ai-reader.sql).
-- ai_settings: "model:<job>" = the OpenRouter model Travis picked for that job; "shortlist" = his list of models to pick from.
create table if not exists public.ai_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.ai_settings enable row level security;
revoke all on public.ai_settings from anon, authenticated;

-- Every Test button press, so its cost counts toward the monthly limit and can be compared later.
create table if not exists public.ai_tests (
  id uuid primary key default gen_random_uuid(),
  job text not null,
  model text not null,
  cost_usd numeric not null default 0,
  output jsonb,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists ai_tests_created on public.ai_tests(created_at desc);
alter table public.ai_tests enable row level security;
revoke all on public.ai_tests from anon, authenticated;
