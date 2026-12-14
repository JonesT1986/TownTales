-- Faster last-name lookups (applied Dec 8 2026)
create extension if not exists pg_trgm with schema extensions;
create index if not exists memorials_name_trgm on public.memorials using gin (name extensions.gin_trgm_ops);
