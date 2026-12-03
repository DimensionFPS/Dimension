begin;

update storage.buckets
set allowed_mime_types = array_append(allowed_mime_types, 'image/gif')
where id = 'dimension-avatars'
  and not ('image/gif' = any (allowed_mime_types));

alter policy dimension_avatar_upload on storage.objects with check (
  bucket_id = 'dimension-avatars'
  and (select public.dimension_is_invited())
  and owner_id = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}[.](jpg|png|webp|gif)$'
);

commit;
