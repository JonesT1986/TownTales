-- Dec 12 2026: private storage for built town books (print PDFs, preview pages, manifest).
-- Written by the "Build town book" GitHub Action with the service key. Nothing here is public;
-- preview pages will be handed out later through short-lived signed links. Safe to run twice.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('books', 'books', false, 104857600, array['application/pdf', 'image/jpeg', 'application/json'])
on conflict (id) do update set public = false;
-- Undo: delete from storage.objects where bucket_id = 'books'; delete from storage.buckets where id = 'books';
