-- Dec 8 2026 (Travis): hardcover is offered from 64 pages, so the separate 76-page Hardcover level is removed.
do $$ declare d text; begin
  select pg_get_functiondef('public.book_progress(text)'::regprocedure) into d;
  execute replace(d, ', (''hardcover'',''Hardcover'',76,6,25)', '');
end $$;
