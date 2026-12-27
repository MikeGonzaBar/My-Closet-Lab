-- Outfits and rotation-history schema (Phase 6A)
-- Aligns with src/types/domain.ts for recommendation_batches, outfits,
-- outfit_items, item_events, outfit_feedback, and occasion_requests.
--
-- Controlled vocabularies mirror the domain types with CHECK constraints.
-- Every table is owner-scoped with RLS; child rows also verify parent
-- ownership so a user cannot attach data to another user's batch, outfit, or
-- wardrobe item. item_events and outfit_feedback are append-only (no UPDATE
-- policy/grant) and can be removed by the owner for account deletion.

-- 7. recommendation_batches
create table public.recommendation_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  local_date date not null,
  source text not null
    check (source in ('daily', 'custom')),
  prompt text,
  constraints jsonb
    check (constraints is null or jsonb_typeof(constraints) = 'object'),
  created_at timestamptz not null default now()
);

-- 8. outfits
create table public.outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  batch_id uuid not null references public.recommendation_batches(id) on delete cascade,
  title text not null,
  score integer not null
    check (score between 0 and 100),
  reason text not null default '',
  occasion text not null default '',
  weather_summary text not null default '',
  source text not null
    check (source in ('daily', 'custom')),
  is_saved boolean not null default false,
  worn_at timestamptz,
  created_at timestamptz not null default now()
);

-- 9. outfit_items (join table with outfit_role)
create table public.outfit_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  outfit_id uuid not null references public.outfits(id) on delete cascade,
  item_id uuid not null references public.wardrobe_items(id) on delete cascade,
  role text not null
    check (role in ('top', 'bottom', 'footwear', 'outerwear', 'accessory', 'base_layer', 'one_piece')),
  sort_order integer not null default 0
    check (sort_order >= 0),
  -- One piece per role per outfit, matching the engine and replace-piece flow.
  unique (outfit_id, role)
);

-- 10. item_events (append-only rotation history)
create table public.item_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.wardrobe_items(id) on delete cascade,
  outfit_id uuid references public.outfits(id) on delete cascade,
  type text not null
    check (type in ('generated', 'shown', 'selected', 'worn', 'rejected')),
  created_at timestamptz not null default now()
);

-- 11. outfit_feedback
create table public.outfit_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  outfit_id uuid not null references public.outfits(id) on delete cascade,
  type text not null
    check (type in ('like', 'dislike', 'save', 'reject', 'worn', 'replace_request')),
  note text,
  created_at timestamptz not null default now()
);

-- 12. occasion_requests
create table public.occasion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  prompt text not null,
  constraints jsonb not null default '{}'::jsonb
    check (jsonb_typeof(constraints) = 'object'),
  created_at timestamptz not null default now()
);

-- RLS
alter table public.recommendation_batches enable row level security;
alter table public.outfits enable row level security;
alter table public.outfit_items enable row level security;
alter table public.item_events enable row level security;
alter table public.outfit_feedback enable row level security;
alter table public.occasion_requests enable row level security;

-- recommendation_batches policies
create policy "Users manage their recommendation batches"
  on public.recommendation_batches for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- outfits policies (parent batch must belong to the same user)
create policy "Users manage their outfits"
  on public.outfits for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.recommendation_batches b
      where b.id = batch_id
        and b.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.recommendation_batches b
      where b.id = batch_id
        and b.user_id = (select auth.uid())
    )
  );

-- outfit_items policies (both the outfit and the wardrobe item must be owned)
create policy "Users manage their outfit items"
  on public.outfit_items for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.outfits o
      where o.id = outfit_id
        and o.user_id = (select auth.uid())
    )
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
      from public.outfits o
      where o.id = outfit_id
        and o.user_id = (select auth.uid())
    )
    and exists (
      select 1
      from public.wardrobe_items w
      where w.id = item_id
        and w.user_id = (select auth.uid())
    )
  );

-- item_events policies (append-only: SELECT, INSERT, DELETE only)
create policy "Users read their item events"
  on public.item_events for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users append their item events"
  on public.item_events for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.wardrobe_items w
      where w.id = item_id
        and w.user_id = (select auth.uid())
    )
    and (
      outfit_id is null
      or exists (
        select 1
        from public.outfits o
        where o.id = outfit_id
          and o.user_id = (select auth.uid())
      )
    )
  );

create policy "Users delete their item events"
  on public.item_events for delete to authenticated
  using ((select auth.uid()) = user_id);

-- outfit_feedback policies (append-only: SELECT, INSERT, DELETE only)
create policy "Users read their outfit feedback"
  on public.outfit_feedback for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users append their outfit feedback"
  on public.outfit_feedback for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.outfits o
      where o.id = outfit_id
        and o.user_id = (select auth.uid())
    )
  );

create policy "Users delete their outfit feedback"
  on public.outfit_feedback for delete to authenticated
  using ((select auth.uid()) = user_id);

-- occasion_requests policies
create policy "Users manage their occasion requests"
  on public.occasion_requests for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Grants
grant select, insert, update, delete on public.recommendation_batches to authenticated;
grant select, insert, update, delete on public.outfits to authenticated;
grant select, insert, update, delete on public.outfit_items to authenticated;
grant select, insert, delete on public.item_events to authenticated;
grant select, insert, delete on public.outfit_feedback to authenticated;
grant select, insert, update, delete on public.occasion_requests to authenticated;

-- Indexes for common queries
create index idx_recommendation_batches_user_source_date
  on public.recommendation_batches(user_id, source, local_date);
create index idx_recommendation_batches_user_created
  on public.recommendation_batches(user_id, created_at desc);

create index idx_outfits_batch_id on public.outfits(batch_id);
create index idx_outfits_user_created on public.outfits(user_id, created_at desc);
create index idx_outfits_user_saved on public.outfits(user_id) where is_saved;
create index idx_outfits_user_worn on public.outfits(user_id, worn_at desc);

create index idx_outfit_items_outfit_id on public.outfit_items(outfit_id);
create index idx_outfit_items_user_id on public.outfit_items(user_id);
create index idx_outfit_items_item_id on public.outfit_items(item_id);
create index idx_outfit_items_user_item on public.outfit_items(user_id, item_id);

create index idx_item_events_user_created
  on public.item_events(user_id, created_at desc);
create index idx_item_events_user_item_created
  on public.item_events(user_id, item_id, created_at desc);
create index idx_item_events_outfit_id on public.item_events(outfit_id);

create index idx_outfit_feedback_outfit_created
  on public.outfit_feedback(outfit_id, created_at desc);
create index idx_outfit_feedback_user_created
  on public.outfit_feedback(user_id, created_at desc);
create index idx_outfit_feedback_user_type
  on public.outfit_feedback(user_id, type);

create index idx_occasion_requests_user_created
  on public.occasion_requests(user_id, created_at desc);
