create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  email text not null,
  initials text not null,
  unit_preference text not null default 'in'
    check (unit_preference in ('cm', 'in')),
  location text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.style_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  preferred_styles text[] not null default '{}',
  avoid_styles text[] not null default '{}',
  preferred_fit text not null default 'Regular',
  preferred_colors text[] not null default '{}',
  avoided_colors text[] not null default '{}',
  layering text not null default 'balanced'
    check (layering in ('minimal', 'balanced', 'layered')),
  updated_at timestamptz not null default now(),
  unique (user_id)
);

create table public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recorded_at timestamptz not null default now(),
  unit text not null default 'in'
    check (unit in ('cm', 'in')),
  height_cm numeric,
  weight_kg numeric,
  chest_cm numeric,
  waist_cm numeric,
  hip_cm numeric,
  inseam_cm numeric,
  shoulder_cm numeric,
  notes text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.style_preferences enable row level security;
alter table public.body_measurements enable row level security;

create policy "Users manage their profile"
  on public.profiles for all to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Users manage their style preferences"
  on public.style_preferences for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage their body measurements"
  on public.body_measurements for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.style_preferences to authenticated;
grant select, insert, update, delete on public.body_measurements to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  display_name text;
  preferred_fit text;
  preferred_styles text[];
begin
  display_name := coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), split_part(coalesce(new.email, 'User'), '@', 1));
  preferred_fit := coalesce(nullif(trim(new.raw_user_meta_data->>'preferred_fit'), ''), 'Regular');
  preferred_styles := coalesce(
    array(select jsonb_array_elements_text(coalesce(new.raw_user_meta_data->'preferred_styles', '[]'::jsonb))),
    '{}'::text[]
  );

  insert into public.profiles (
    id, display_name, email, initials, unit_preference, location
  ) values (
    new.id,
    display_name,
    coalesce(new.email, ''),
    upper(left(display_name, 1)),
    coalesce(nullif(new.raw_user_meta_data->>'unit_preference', ''), 'in'),
    nullif(trim(new.raw_user_meta_data->>'location'), '')
  );

  insert into public.style_preferences (
    user_id, preferred_styles, preferred_fit
  ) values (
    new.id, preferred_styles, preferred_fit
  );

  if coalesce(new.raw_user_meta_data->>'height_cm', '') <> ''
     or coalesce(new.raw_user_meta_data->>'weight_kg', '') <> ''
     or coalesce(new.raw_user_meta_data->>'chest_cm', '') <> ''
     or coalesce(new.raw_user_meta_data->>'waist_cm', '') <> '' then
    insert into public.body_measurements (
      user_id, unit, height_cm, weight_kg, chest_cm, waist_cm, notes
    ) values (
      new.id,
      coalesce(nullif(new.raw_user_meta_data->>'unit_preference', ''), 'in'),
      nullif(new.raw_user_meta_data->>'height_cm', '')::numeric,
      nullif(new.raw_user_meta_data->>'weight_kg', '')::numeric,
      nullif(new.raw_user_meta_data->>'chest_cm', '')::numeric,
      nullif(new.raw_user_meta_data->>'waist_cm', '')::numeric,
      'Added during registration'
    );
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();