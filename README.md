# My Closet Lab

My Closet Lab is a wardrobe planning PWA built with Next.js 16 (App Router), React 19, Tailwind CSS v4, TypeScript, and Supabase (Auth, Postgres with RLS, and private Storage). It is a `pnpm` project.

Wardrobe items, primary/tag photos, profile preferences, and body measurements are stored per signed-in user in Supabase. Private photos live in the `closet-images` bucket and are only served to the owner through short-lived signed URLs.

All UI screens read and write through the live Supabase-backed API routes; there is no browser `localStorage` mock database. The deterministic AI `mock` provider (used for offline tests and as a fallback when no provider key is configured) and the static `/images/mock/*.webp` sample previews used by Discover and sample uploads are intentional and are not persisted user data.

## Requirements

- Node.js 20.9+ for the app (`pnpm test:unit` uses Node's native TypeScript stripping and requires Node 22.18+; developed on Node 26.15.1)
- `pnpm` 11.19 via Corepack (`corepack enable` then `corepack prepare pnpm@11.19.0 --activate`)
- Optional: Supabase CLI (`pnpm exec supabase --version`; dependencies are installed with the project)
- Optional for browser E2E: Microsoft Edge or Google Chrome. Set `BROWSER_PATH` if it is not in a standard install location.

## Environment setup

`.env.local` is gitignored (`.env*` is ignored except `.env.example`). Never commit it, paste secret values into chat/issues, or expose `SUPABASE_SECRET_KEY` to the browser.

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Copy `.env.example` to `.env.local`.

3. Fill the required values for either hosted Supabase or a local Supabase stack.

| Variable | Required | Where it comes from |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | Yes | App origin, e.g. `http://localhost:3000` |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Hosted project URL or local API URL (`http://127.0.0.1:54321`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Hosted publishable/anon key or local `anon` key from `supabase status` |
| `SUPABASE_SECRET_KEY` | Yes | Hosted secret/service-role key or local `service_role` key. Server-only: used solely by account deletion to remove the Auth user after owned rows/media are cleared. |
| `AI_PROVIDER` | No | `mock` (default), `openai`, or `google` (Google AI Studio / Gemini). Unknown values and missing keys fall back to the deterministic mock provider. |
| `AI_MODEL`, `AI_API_KEY`, `OPENAI_API_KEY` | No | Server-only OpenAI model/key (`AI_API_KEY` preferred, `OPENAI_API_KEY` fallback; model defaults to `gpt-4o-mini`). |
| `GOOGLE_AI_STUDIO_KEY`, `GEMINI_API_KEY` | No | Server-only Google AI Studio (Gemini) key (`GOOGLE_AI_STUDIO_KEY` preferred, `GEMINI_API_KEY` fallback; model defaults to `gemini-3.5-flash-lite`). |
| `AI_TIMEOUT_MS`, `AI_MAX_RETRIES`, `AI_RETRY_BASE_DELAY_MS` | No | Per-attempt timeout (default `20000`, bounded 1000–120000), retries after the initial attempt (default `2`, bounded 0–5), and exponential-backoff base delay (default `250`, bounded 0–5000). |
| `NEXT_PUBLIC_APP_NAME`, `APP_ENV` | Optional | Display name and environment label |

Restart the dev server after changing environment variables.

### Hosted Supabase

1. Create/link a Supabase project and put its Project URL, publishable key, and secret key into `.env.local`.
2. Apply migrations from `supabase/migrations/`:

   ```bash
   pnpm exec supabase link --project-ref <project-ref>
   pnpm exec supabase db push --linked
   ```

3. Start the app:

   ```bash
   pnpm dev
   ```

Open `http://localhost:3000`. New signups receive profile/preferences rows through the `handle_new_user` trigger.

### Local Supabase (Docker)

1. Start the local stack and reset it with the repository migrations:

   ```bash
   pnpm exec supabase start
   pnpm exec supabase db reset
   ```

2. Read the API URL and local keys from `pnpm exec supabase status` and put them into `.env.local` using the same variable names as hosted:
   - `NEXT_PUBLIC_SUPABASE_URL` = API URL (`http://127.0.0.1:54321`)
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = local `anon` key
   - `SUPABASE_SECRET_KEY` = local `service_role` key (server-only)

3. Run `pnpm dev`. Local and hosted switching is only an `.env.local` change plus a restart; no source edits are needed. `supabase db reset` is local-only and destroys local data; never use it against the hosted project.

## Production deployment

Deployment and any hosted migration action require explicit owner approval. The production target is a Node host such as Vercel; use Node 22.18+ for the test CLI (the app itself supports Node 20.9+).

### Environment matrix

Set these in the hosting provider's environment settings. Never paste secret values into logs, issues, commits, or client-visible variables.

| Variable | Visibility | Production value |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | Public | Production origin, e.g. `https://your-app.example.com` |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Hosted project URL (`https://hraqzydeelrwnibqgkyp.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Hosted publishable key |
| `NEXT_PUBLIC_APP_NAME` | Public | Optional display name (`My Closet Lab`) |
| `APP_ENV` | Server | `production` |
| `SUPABASE_SECRET_KEY` | **Server-only** | Hosted secret/service-role key (account deletion admin client) |
| `AI_PROVIDER` | Server-only | `mock`, `openai`, or `google` (missing/unknown falls back to deterministic mock) |
| `AI_API_KEY` / `OPENAI_API_KEY` | **Server-only** | Required only when `AI_PROVIDER=openai` |
| `GOOGLE_AI_STUDIO_KEY` / `GEMINI_API_KEY` | **Server-only** | Required only when `AI_PROVIDER=google` |
| `AI_MODEL`, `AI_TIMEOUT_MS`, `AI_MAX_RETRIES`, `AI_RETRY_BASE_DELAY_MS` | Server-only | Optional provider model/timeout/retry tuning |

No weather API key is required: weather uses keyless Open-Meteo with graceful fallback. `WEATHER_API_KEY` is unused.

### Hosted Supabase checklist

1. Apply pending migrations to hosted project `hraqzydeelrwnibqgkyp` (only with approval):

   ```bash
   pnpm exec supabase db push --remote hraqzydeelrwnibqgkyp --yes
   pnpm exec supabase migration list --remote hraqzydeelrwnibqgkyp --yes
   ```

   Local migration files and the remote history must match.

2. Confirm the private `closet-images` Storage bucket and its owner-scoped policies exist, and that RLS is enabled on every table (`supabase/migrations/` owns all schema, policies, and grants).
3. In Supabase Auth URL configuration, set the Site URL to the production origin and add `https://<production-origin>/auth/callback` (plus localhost URLs only for development) as allowed redirect URLs.
4. Keep `SUPABASE_SECRET_KEY` and all AI provider keys server-only; never give them a `NEXT_PUBLIC_` prefix.

### Pre-deploy gate

Run from the repository root before deploying:

```bash
pnpm lint
pnpm exec tsc --noEmit
pnpm test:unit
pnpm build
```

Then build, start the production server on port 3100, and run the live suites with `TEST_BASE_URL=http://localhost:3100`:

```bash
pnpm test
pnpm test:e2e
```

Also confirm the client bundle contains no server-only variable names or secret values. For example, this should return no output:

```powershell
Get-ChildItem .next\static -Recurse -File | Select-String -Pattern 'SUPABASE_SECRET_KEY|AI_API_KEY|GOOGLE_AI_STUDIO_KEY|OPENAI_API_KEY|service_role'
```

### Post-deploy smoke

After the owner approves and deploys, verify against the production URL with a temporary account and remove it afterward:

- Register/login works and `/auth/callback` redirects correctly.
- Profile saves location `Austin`; Home shows the live weather line and layers copy.
- Discover saves a link, survives reload, appears in export, and removes cleanly.
- Outfits loads the daily batch and shows the batch weather header; AI analysis uses the configured provider or falls back gracefully with manual entry still available.
- Account export downloads JSON with only that user's rows; account deletion requires `DELETE`, removes Storage objects, rows, and the Auth user.
- Browser console has no unexpected errors and the deployed client bundle exposes no secrets.

Record the deployed URL, commit, and smoke results in `PLAN.md`. Leave a clean git tree with no secrets committed.

## Scripts

| Command | Purpose |
| :--- | :--- |
| `pnpm dev` | Start the Next.js dev server |
| `pnpm lint` | Run ESLint |
| `pnpm exec tsc --noEmit` | Type-check |
| `pnpm build` / `pnpm start` | Production build / serve |
| `pnpm test:unit` | AI provider/output, recommendation-engine, and weather-formatting unit tests (no server or keys needed) |
| `pnpm test` | Live integration API/Storage/RLS matrix (see below) |
| `pnpm test:e2e` | Headless browser flows for `/profile`, Discover saved inspiration, and Home weather states (see below) |

### AI provider configuration (`pnpm test:unit`)

AI calls are optional and server-only. `getAIProvider()` selects `openai` only when `AI_PROVIDER=openai` and a non-empty `AI_API_KEY` (or `OPENAI_API_KEY`) is configured, and selects `google` only when `AI_PROVIDER=google` (or `gemini`) and a non-empty `GOOGLE_AI_STUDIO_KEY` (or `GEMINI_API_KEY`) is configured; otherwise it returns the deterministic mock provider. Requests retry timeouts, network failures, `408`, `429`, and `5xx` responses with bounded exponential backoff, and never retry auth/validation `4xx` or malformed responses. Error messages never contain API keys or prompts.

Every provider response is normalized before it reaches callers (`src/lib/ai/normalize.ts`): partial payloads keep only sanitized known fields, strings are trimmed and length-bounded, list entries are deduplicated/filtered against owned item IDs when supplied, confidence is clamped, unknown keys are dropped, and `requiresReview: true` is always enforced. Malformed JSON, non-object payloads, and missing-outfit summaries become `AIProviderError` failures. `toAIProviderFailure()` maps errors to fixed, user-safe `malformed`, `timed_out`, or `unavailable` states with retryability flags so callers can fall back to manual entry.

`tests/unit/ai-provider.test.mts` and `tests/unit/ai-outputs.test.mts` run with Node's built-in test runner and native TypeScript stripping (Node 22.18+); they need no server, Supabase project, or AI key:

```bash
pnpm test:unit
```

### AI analysis endpoints

Both routes require an authenticated Supabase session, validate their JSON body with Zod (`422` on invalid input), normalize provider output with `requiresReview: true`, and perform no database writes:

| Endpoint | Request body | Success response |
| :--- | :--- | :--- |
| `POST /api/closet/analyze` | `{ garmentImageUrl?, tagImageUrl?, textContext? }` (at least one of `garmentImageUrl` or `textContext`) | `{ suggestion, provider }` — partial garment fields to prefill the editable item form |
| `POST /api/outfits/analyze` | `{ prompt, itemIds? }` | `{ request, provider, requiresReview }` — editable occasion/style/color constraints for the custom request view |

Provider failures return `{ error, aiFailure: { state, retryable }, provider }` with fixed user-safe messages (`state` is `malformed`, `timed_out`, or `unavailable`). The UI shows the message and offers retry only when `retryable` is true; manual entry always remains available and AI output is never auto-saved.

### Recommendation engine

The pure recommendation engine lives in `src/lib/recommendations/engine.ts` (types in `src/lib/recommendations/types.ts`). It takes an `EngineState` snapshot (available wardrobe, preferences/measurements, outfit history/feedback, item events, and request constraints) and returns ranked `CandidateOutfit`s without writing to storage.

- **Outfit structure:** separates use a top + bottom (plus footwear when available). One-piece items are a first-class alternative that substitutes for top + bottom. Outerwear, base layers, and accessories are optional scored additions, never required.
- **Scoring:** candidates match occasion, dress code, weather context, style/color preferences, request exclusions, and featured items. Requests with hard exclusions are ranked by fewest violations, and `featureItemIds` keep explicitly requested pieces first.
- **Graceful relaxation:** instead of returning zero outfits, the engine drops only the unavoidable constraints in priority order — featured items, then category exclusions, then term exclusions. The batch adapter appends a relaxed-preference note to the outfit reason when that happens.
- **Rotation at 6/10 strictness:** wear recency/frequency from `lastWornAt`, `wearCount`, and `worn` item events yields a 0–1 penalty weighted by `ROTATION_STRICTNESS` (`0.6`) across a 50-point span (up to 30 points), while the item match contributes up to 50 points on a 55 baseline. Neglected pieces are preferred at equal match, while a strong style/request match still outranks rotation.
- **Batches:** `src/features/outfits/engine-batch.ts` is a pure adapter that maps candidates to `RecommendationBatch`, `Outfit`, and `OutfitItem` rows (roles via `CATEGORY_TO_ROLE`, including `one_piece`). Daily batches are reused per local day and regenerating rotates the ranking with an offset; custom batches persist the prompt/constraints as an `occasion_request`. The repository records `generated` item events.

`tests/unit/recommendations.test.mts` covers one-piece substitution, strict and partial relaxation, rotation vs. strong style match, unavailable/featured items, offset rotation, and batch-record mapping. `tests/unit/weather.test.mts` covers WMO condition mapping, temperature conversion/formatting, layers-hint bands, and the weather keywords passed to the recommendation engine.

### Live weather and saved inspiration (Phase 7)

- **Weather (`GET /api/weather`)** requires an authenticated session and uses only the signed-in user's profile `location`. The server geocodes the label and fetches current conditions plus today's high/low from keyless Open-Meteo APIs (`src/features/weather/open-meteo.ts`) with timeouts and a short in-memory cache. Missing locations, unknown places, and upstream failures return `200` with `{ weather: null, reason: "location_missing" | "location_not_found" | "unavailable" }`, so the dashboard never blocks or errors on weather. Successful responses return `{ weather, reason: null, location }`; the Home greeting and layers copy update from the live snapshot (Fahrenheit, or Celsius when the profile uses metric units). When a profile location resolves during daily batch creation, the batch stores the live weather context in `recommendation_batches.constraints.weatherContext` and each outfit's `weatherSummary`; the Outfits header shows that batch weather, and generation falls back to the all-season context if weather is unavailable.
- **Saved inspiration (`GET`/`POST /api/inspiration`, `DELETE /api/inspiration/[id]`)** requires an authenticated session and stores user-bookmarked links in `saved_inspiration` with owner-only RLS. `POST` validates a strict JSON body (`sourceUrl` is required and must be `http(s)://` without embedded credentials; optional `title`, `notes`, `imageUrl`, `imageAlt` are trimmed and length-bounded), derives `sourceName` from the URL hostname, and never scrapes remote pages. `DELETE` is owner-scoped and returns `404` for missing, non-UUID, or other-user ids. The Discover view loads and mutates saved links through these routes; the four `Sample preview` editorial cards are static, clearly-labelled visual references and are never written to the database or exported.
- `saved_inspiration` rows are included in `/api/profile/export` (`savedInspiration`) and removed by `/api/account/delete` before the account is closed.

### Integration tests (`pnpm test`)

`tests/integration/live-api.test.mjs` uses Node's built-in test runner against a running server and Supabase project. It creates temporary Auth users, exercises profile/preferences/measurements CRUD, private upload validation/cleanup, closet create/edit/archive/restore, outfit/history table RLS and child ownership, live outfit batch/history/feedback/piece-swap flows, saved inspiration API validation/RLS/export/deletion, weather auth and graceful-fallback responses, AI analyze endpoint auth/validation/advisory behavior, cross-user and anonymous denial, Storage signed access, account export contents, and confirmed account deletion (Storage objects + owned rows + Auth user). Test users and their data are removed in `finally`. Weather assertions tolerate an unavailable upstream provider (the live Open-Meteo check is best-effort) while still verifying missing/unknown location fallbacks and batch weather integration when a snapshot is returned.

1. Start the production build against the target environment:

   ```bash
   pnpm build
   pnpm start -p 3100
   ```

2. In a second terminal run the suite with `TEST_BASE_URL` pointing at that server (default is `http://localhost:3000`):

   ```powershell
   $env:TEST_BASE_URL = "http://localhost:3100"; pnpm test
   ```

   ```bash
   TEST_BASE_URL=http://localhost:3100 pnpm test
   ```

The suite reads `.env.local` for `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY`. Credentials are never printed. Network errors other than expected status assertions fail the test. If a run is interrupted, temporary `phase3d.*@example.com` users/objects can be removed with the admin dashboard or a cleanup script; normal runs delete them.

### Browser E2E (`pnpm test:e2e`)

The browser suite shares CDP launch/cleanup helpers in `tests/helpers/browser-driver.mjs`, which finds headless Edge/Chrome, connects over CDP, tracks unexpected browser errors, and removes temporary users. Use the same `TEST_BASE_URL` setup as integration tests; set `BROWSER_PATH` if Edge/Chrome is not auto-detected. Both files create and clean up their own temporary users.

- `tests/e2e/browser-smoke.test.mjs` runs the `/profile` experience at 1440×900 and 390×844 in light and dark themes. Each scenario signs in through `/login`, saves account preferences and measurements through the UI/API, exports account JSON, checks layout/overflow/theme/console errors, confirms account deletion, and verifies the Auth user is gone.
- `tests/e2e/discover-weather.test.mjs` covers the live Discover flow (save a link with a note, confirm every/sample previews remain static and labelled, reload to verify persistence, check `/api/profile/export`, remove it, and confirm the empty state plus database rows) and deterministic Home weather states. The weather test intercepts `GET /api/weather` with CDP `Fetch` fixtures so it does not depend on upstream Open-Meteo: it checks Fahrenheit and metric rendering, missing-location/unavailable/network-failure fallbacks, and that the dashboard still renders with no alert or weather copy. Runtime errors, unexpected 422s, and unexpected failed requests fail the test.

### Supabase/RLS verification

The SQL files in `supabase/tests/` are scenario runbooks documenting the expected RLS results for onboarding tables (`rls_cross_user_isolation.sql`), wardrobe items/children (`rls_closet_isolation.sql`), outfit/history tables (`rls_outfits_isolation.sql`), saved inspiration (`rls_saved_inspiration_isolation.sql`), and private Storage (`rls_closet_storage_isolation.sql`). The same owner/non-owner/anonymous matrices are executed through the live REST/Storage API and two temporary users by `pnpm test`.

Useful Supabase CLI commands:

```bash
pnpm exec supabase status
pnpm exec supabase migration list --linked
pnpm exec supabase db push --linked
pnpm exec supabase db reset          # local only
```

## Privacy and safety notes

- Private garment/tag uploads are validated and re-encoded to WebP with EXIF/GPS stripped, stored under `<user-id>/<item-id>/<kind>/`, and only returned as short-lived signed URLs.
- Server API routes use the user-scoped Supabase client for all data access and RLS; the server-only admin client is created only inside `/api/account/delete` after owned data and media are removed.
- AI provider configuration and keys are read only through `server-only` modules; the client bundle contains no AI/Supabase server env names or secret values.
- **Weather Privacy:** `GET /api/weather` sends the profile's location label to Open-Meteo's geocoding and forecast APIs only when the user has saved a location. No account id, email, wardrobe data, or media is sent, and the server cache is keyed only by the normalized location label. Weather is advisory: it informs the greeting copy and optional daily batch context but never blocks outfit generation or dashboard rendering.
- **Saved Inspiration Privacy:** saving a link stores only the URL, hostname-derived source name, optional note, and optional validated image metadata entered by the user. The app does not fetch or scrape target pages, and static sample previews are never persisted or included in account exports.
- Validation errors are returned as JSON and surfaced in the UI; account deletion requires typing `DELETE` and never reports partial success.
- **AI Integration Privacy:** When using the optional AI analysis feature, images and descriptions are submitted to the configured provider (e.g., OpenAI or Google AI Studio) only when initiated by the user. By configuring an AI API key, the user interacts with the provider under their own contract. Data submitted via API is not used for model training by default by major providers. We do not support web scraping or unauthorized product lookups; all analysis is limited to user-provided media and context.
