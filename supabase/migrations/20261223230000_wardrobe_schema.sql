-- Wardrobe schema (Phase 3B)
-- Aligns with src/types/domain.ts 1:1 for wardrobe_items, item_images,
-- garment_measurements.

-- Controlled vocabularies are enforced with CHECK constraints so the DB is the
-- source of truth for valid categories, statuses, formalities, units, seasons.

-- 4. wardrobe_items
create table public.wardrobe_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null
    check (category in ('tops', 'bottoms', 'outerwear', 'footwear', 'one-piece', 'accessories', 'base-layers')),
  subcategory text not null default '',
  color text not null default '',
  brand text not null default '',
  size text not null default '',
  fit text not null default '',
  fabric text not null default '',
  seasons text[] not null default '{}'
    check (seasons <@ array['spring', 'summer', 'fall', 'winter']),
  style_tags text[] not null default '{}',
  formality text not null default 'casual'
    check (formality in ('casual', 'smart-casual', 'formal')),
  status text not null default 'available'
    check (status in ('available', 'laundry', 'repair', 'packed', 'archived')),
  image_url text not null default '',
  image_alt text not null default '',
  favorite boolean not null default false,
  wear_count integer not null default 0,
  last_worn_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. item_images (private storage path)
create table public.item_images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.wardrobe_items(id) on delete cascade,
  storage_path text not null,
  url text not null,
  alt text not null default '',
  is_primary boolean not null default false,
  width integer,
  height integer,
  created_at timestamptz not null default now()
);

-- 6. garment_measurements (per-item construction measurements)
create table public.garment_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.wardrobe_items(id) on delete cascade,
  unit text not null default 'cm'
    check (unit in ('cm', 'in')),
  chest numeric,
  waist numeric,
  length numeric,
  inseam numeric,
  sleeve numeric,
  shoulder numeric,
  notes text,
  created_at timestamptz not null default now()
);

-- RLS
alter table public.wardrobe_items enable row level security;
alter table public.item_images enable row level security;
alter table public.garment_measurements enable row level security;

-- wardrobe_items policies
create policy "Users manage their wardrobe items"
  on public.wardrobe_items for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- item_images policies
create policy "Users manage their item images"
  on public.item_images for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- garment_measurements policies
create policy "Users manage their garment measurements"
  on public.garment_measurements for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Grants
grant select, insert, update, delete on public.wardrobe_items to authenticated;
grant select, insert, update, delete on public.item_images to authenticated;
grant select, insert, update, delete on public.garment_measurements to authenticated;

-- Indexes for common queries
create index idx_wardrobe_items_user_id on public.wardrobe_items(user_id);
create index idx_wardrobe_items_user_status on public.wardrobe_items(user_id, status);
create index idx_wardrobe_items_user_category on public.wardrobe_items(user_id, category);
create index idx_item_images_item_id on public.item_images(item_id);
create index idx_item_images_user_id on public.item_images(user_id);
create index idx_garment_measurements_item_id on public.garment_measurements(item_id);
create index idx_garment_measurements_user_id on public.garment_measurements(user_id);