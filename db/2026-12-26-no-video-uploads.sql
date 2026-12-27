-- Videos are links only: stop the large-uploads bucket accepting video files. No video files were stored on Dec 26.
update storage.buckets
   set allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf','audio/mpeg','audio/mp4','audio/x-m4a','audio/wav','audio/webm']
 where id = 'large-uploads';
