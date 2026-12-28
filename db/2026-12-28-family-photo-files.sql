-- Dec 28 2026: deleting a tree now deletes its picture files too. Storage only lets someone delete files they can also list,
-- so people get to list their own family photos. Safe to run twice.
drop policy if exists "family photos list own" on storage.objects;
create policy "family photos list own" on storage.objects for select to authenticated
  using (bucket_id = 'family' and owner = (select auth.uid()));
