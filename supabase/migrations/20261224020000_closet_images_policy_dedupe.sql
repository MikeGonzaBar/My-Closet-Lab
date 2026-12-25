-- Keep a single canonical private bucket (`closet-images`) with one owner-only
-- Storage policy per operation. The Phase 3C migration recreated equivalent
-- policies under clearer names, so remove the earlier duplicates from
-- 20261223220022_closet_image_storage.sql.
drop policy if exists "Users can view their closet images" on storage.objects;
drop policy if exists "Users can upload their closet images" on storage.objects;
drop policy if exists "Users can update their closet images" on storage.objects;
drop policy if exists "Users can delete their closet images" on storage.objects;
