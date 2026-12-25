-- Phase 3C — Private wardrobe image Storage bucket, owner-only policies, and
-- thumbnail metadata on item_images.
--
-- Canonical bucket: closet-images (private). Objects are stored as:
--   closet-images/<auth.uid()>/<item_id>/<kind>/<uuid>.webp          (optimized original)
--   closet-images/<auth.uid()>/<item_id>/<kind>/<uuid>-thumb.webp    (thumbnail)
-- where <kind> is primary or tag.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'closet-images',
  'closet-images',
  false,
  10485760,
  array['image/webp']
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Owner-only Storage policies: the first path segment must match auth.uid().
drop policy if exists "Closet image owners can read" on storage.objects;
create policy "Closet image owners can read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'closet-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Closet image owners can upload" on storage.objects;
create policy "Closet image owners can upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'closet-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Closet image owners can update" on storage.objects;
create policy "Closet image owners can update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'closet-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'closet-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Closet image owners can delete" on storage.objects;
create policy "Closet image owners can delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'closet-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Separate optimized thumbnail metadata from the processed original.
alter table public.item_images
  add column if not exists thumbnail_path text,
  add column if not exists thumbnail_width integer,
  add column if not exists thumbnail_height integer;
