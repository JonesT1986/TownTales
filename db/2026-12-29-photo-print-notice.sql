-- Dec 29 2026: lets the site show "Not approved for printing" on a photo's page. Only this yes/no is public; whose it is stays private.
grant select (book_ok) on public.items to anon, authenticated;
notify pgrst, 'reload schema';
