-- RLS / Cross-User Isolation Tests
-- Run against a Supabase instance with the onboarding migration applied.
-- Each test block creates two users, inserts data as user A, then attempts
-- to read/write that data as user B. RLS must block all cross-user access.

-- Helper: set the current authenticated user context for the session.
-- In Supabase, RLS is evaluated against auth.uid(). These tests rely on
-- switching the JWT/session between users, which is done via the client.
-- This SQL file documents the expected policy behavior; execute each block
-- with the corresponding user's JWT active.

----------------------------------------------------------------------
-- Test 1: profiles — user B cannot read user A's profile
----------------------------------------------------------------------
-- (as user A)
-- insert into public.profiles (id, display_name, email, initials, unit_preference)
-- values ('user-a-id', 'Alice', 'alice@example.com', 'AL', 'in');

-- (as user B)
-- select * from public.profiles where id = 'user-a-id';
-- Expected: 0 rows (RLS blocks read)

-- (as user B)
-- update public.profiles set display_name = 'Hacked' where id = 'user-a-id';
-- Expected: 0 rows affected (RLS blocks update)

-- (as user B)
-- delete from public.profiles where id = 'user-a-id';
-- Expected: 0 rows affected (RLS blocks delete)

----------------------------------------------------------------------
-- Test 2: style_preferences — user B cannot read/write user A's preferences
----------------------------------------------------------------------
-- (as user A)
-- insert into public.style_preferences (user_id, preferred_styles, preferred_fit)
-- values ('user-a-id', ARRAY['Minimalist'], 'Regular');

-- (as user B)
-- select * from public.style_preferences where user_id = 'user-a-id';
-- Expected: 0 rows

-- (as user B)
-- update public.style_preferences set preferred_fit = 'Hacked' where user_id = 'user-a-id';
-- Expected: 0 rows affected

----------------------------------------------------------------------
-- Test 3: body_measurements — user B cannot read/write user A's measurements
----------------------------------------------------------------------
-- (as user A)
-- insert into public.body_measurements (user_id, unit, height_cm, weight_kg)
-- values ('user-a-id', 'cm', 178.0, 79.0);

-- (as user B)
-- select * from public.body_measurements where user_id = 'user-a-id';
-- Expected: 0 rows

-- (as user B)
-- insert into public.body_measurements (user_id, unit, height_cm, weight_kg)
-- values ('user-a-id', 'cm', 999.0, 999.0);
-- Expected: RLS with-check violation (cannot insert for another user)

----------------------------------------------------------------------
-- Test 4: anon / unauthenticated requests are denied on all tables
----------------------------------------------------------------------
-- (as anon)
-- select * from public.profiles;
-- Expected: error (permission denied)

-- (as anon)
-- select * from public.style_preferences;
-- Expected: error

-- (as anon)
-- select * from public.body_measurements;
-- Expected: error

----------------------------------------------------------------------
-- Test 5: user A can read/write their own data (positive control)
----------------------------------------------------------------------
-- (as user A)
-- select * from public.profiles where id = 'user-a-id';
-- Expected: 1 row

-- (as user A)
-- update public.profiles set location = 'Test City' where id = 'user-a-id';
-- Expected: 1 row affected

-- (as user A)
-- select * from public.style_preferences where user_id = 'user-a-id';
-- Expected: 1 row

-- (as user A)
-- select * from public.body_measurements where user_id = 'user-a-id';
-- Expected: >= 0 rows (read allowed)

----------------------------------------------------------------------
-- Verification command (against local Supabase):
--   supabase start
--   supabase db reset
--   # Then run each block with the corresponding user's JWT via the client.
--   # Or use `supabase test db` once pgTAP tests are added.
----------------------------------------------------------------------