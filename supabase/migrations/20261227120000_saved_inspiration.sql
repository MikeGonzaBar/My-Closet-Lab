-- Saved external inspiration (Phase 7)
-- Aligns with src/types/domain.ts SavedInspiration. Users bookmark external
-- links they want to revisit; preview sample cards are static UI content and
-- are never inserted here. Owner-scoped RLS; explicitly granted to the
-- authenticated role only.

create table public.saved_inspiration (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null
    check (char_length(title) between 1 and 200),
  source_name text not null
    check (char_length(source_name) between 1 and 120),
  source_url text not null
    check (
      char_length(source_url) <= 2048
      and source_url ~* '^https?://'
    ),
  image_url text not null default ''
    check (
      char_length(image_url) <= 2048
      and (image_url = '' or image_url ~* '^https?://')
    ),
  image_alt text not null default ''
    check (char_length(image_alt) <= 300),
  notes text
    check (notes is null or char_length(notes) <= 1000),
  matched_item_ids uuid[] not null default '{}'
    check (
      cardinality(matched_item_ids) <= 50
      and array_position(matched_item_ids, null::uuid) is null
    ),
  is_preview boolean not null default false,
  created_at timestamptz not null default now()
);

create index saved_inspiration_user_created_idx
  on public.saved_inspiration (user_id, created_at desc);

alter table public.saved_inspiration enable row level security;

create policy "Users manage their saved inspiration"
  on public.saved_inspiration for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      cardinality(matched_item_ids) = 0
      or (
        select count(distinct w.id)
        from public.wardrobe_items w
        where w.id = any(matched_item_ids)
          and w.user_id = (select auth.uid())
      ) = (
        select count(distinct matched.matched_id)
        from unnest(matched_item_ids) as matched(matched_id)
      )
    )
  );

grant select, insert, update, delete on public.saved_inspiration to authenticated;
