# Supabase directory

This folder contains the Supabase CLI configuration, SQL migrations, storage seed folder, and RLS scenario runbooks for My Closet Lab. See the root `README.md` for environment setup and local/hosted switching.

## Migrations

Apply in order (handled by `supabase db push` / `supabase db reset`):

1. `20261223215100_todos_connection_check.sql` — connectivity check.
2. `20261223220022_closet_image_storage.sql` — initial image storage setup (superseded by the private `closet-images` bucket migration).
3. `20261223222541_onboarding_profiles.sql` — `profiles`, `style_preferences`, `body_measurements`, RLS, grants, and the `on_auth_user_created` trigger.
4. `20261223230000_wardrobe_schema.sql` — `wardrobe_items`, `item_images`, `garment_measurements`, constraints, RLS, grants, indexes.
5. `20261224000000_wardrobe_child_ownership_rls.sql` — parent-item ownership checks for child rows.
6. `20261224010000_closet_images_storage.sql` - canonical private `closet-images` bucket (10 MiB, `image/webp` only) and owner-only Storage policies.
7. `20261224020000_closet_images_policy_dedupe.sql` - removes duplicate Storage policies.
8. `20261226000000_outfits_history_schema.sql` - `recommendation_batches`, `outfits`, `outfit_items`, `item_events`, `outfit_feedback`, `occasion_requests`, with constraints, owner/parent-ownership RLS, grants, and indexes.
9. `20261227120000_saved_inspiration.sql` - `saved_inspiration` bookmarks, http(s) URL/image and length CHECK constraints, owner RLS plus owned-wardrobe-item validation for `matched_item_ids`, grants, and `(user_id, created_at desc)` index.

## Local and hosted commands

```bash
pnpm exec supabase start          # local stack
pnpm exec supabase db reset       # local only; reapplies all migrations
pnpm exec supabase status         # API URL and local keys
pnpm exec supabase link --project-ref <project-ref>
pnpm exec supabase db push --linked
```

Keep secret/service-role keys only in `.env.local` (ignored) or server environment settings. Never paste them into docs, logs, or commits.

## RLS runbooks and live checks

The `.sql` files in `tests/` document the expected owner/cross-user/anonymous outcomes for each table and for private Storage objects (`rls_cross_user_isolation.sql`, `rls_closet_isolation.sql`, `rls_outfits_isolation.sql`, `rls_saved_inspiration_isolation.sql`, `rls_closet_storage_isolation.sql`). They are not pgTAP assertions; the executable checks live in `pnpm test` (`tests/integration/live-api.test.mjs`), which creates two temporary users and probes the REST and Storage APIs for allowed and denied cases, including outfit/history child ownership, append-only history tables, and saved-inspiration matched-item ownership.
