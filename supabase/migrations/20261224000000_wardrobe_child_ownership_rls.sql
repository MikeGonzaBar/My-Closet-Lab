-- Harden child table RLS so photos and garment measurements can only be
-- attached to wardrobe items owned by the signed-in user. Previously the
-- policies only compared user_id, which allowed a user to insert a child row
-- referencing another user's item_id.

drop policy if exists "Users manage their item images" on public.item_images;

create policy "Users manage their item images"
  on public.item_images for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.wardrobe_items w
      where w.id = item_id
        and w.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.wardrobe_items w
      where w.id = item_id
        and w.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users manage their garment measurements" on public.garment_measurements;

create policy "Users manage their garment measurements"
  on public.garment_measurements for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.wardrobe_items w
      where w.id = item_id
        and w.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.wardrobe_items w
      where w.id = item_id
        and w.user_id = (select auth.uid())
    )
  );
