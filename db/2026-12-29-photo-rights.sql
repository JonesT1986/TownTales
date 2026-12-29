-- Dec 29 2026: who owns an uploaded photo or document, and whether it may be printed in a book.
-- Safe to run twice. Both columns stay private: visitors can write them, only the admin tools can read them.
alter table public.items add column if not exists owner_rights text;
alter table public.items add column if not exists book_ok boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'items_owner_rights_chk') then
    alter table public.items add constraint items_owner_rights_chk check (owner_rights in ('own','permission','found','unsure'));
  end if;
  -- "OK for the book" only ever goes with an owner who said yes.
  if not exists (select 1 from pg_constraint where conname = 'items_book_ok_chk') then
    alter table public.items add constraint items_book_ok_chk check (not book_ok or coalesce(owner_rights in ('own','permission'), false));
  end if;
end $$;
grant insert (owner_rights, book_ok) on public.items to anon, authenticated;
comment on column public.items.owner_rights is 'Whose photo/document: own, permission, found, unsure. Null = sent before Dec 29 2026 or not asked: treat as Ask first.';
comment on column public.items.book_ok is 'The owner said it may be printed in the town history book (sold), with credit.';
notify pgrst, 'reload schema';
