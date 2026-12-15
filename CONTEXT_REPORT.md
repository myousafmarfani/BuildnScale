# BuildnScale — Repository Context Audit

Read-only audit. Audit date: **2026-12-16**. Every claim is tagged `[VERIFIED]`, `[INFERRED]`, or `[UNKNOWN]`.
Evidence is a file path (with line numbers where useful) or the command output that produced it.
No source file was modified. No production network call was made except read-only public GitHub API metadata
(workflow/run listings) used to diagnose the CI claim; the deployed site was never fetched.

---

## 1. Snapshot

| Item | Value | Evidence |
| --- | --- | --- |
| Local branch | `main` | `git branch --show-current` |
| Local HEAD | `8de4fda` "Fix missing OpenGraph images on AI costs page" | `git log --oneline -1` |
| Remote HEAD (`origin/main`) | `ba955b4` "Merge pull request #10 from myousafmarfani/feat/editorial-admin-write-for-us" | `git fetch`, `git log -12 origin/main` |
| Last local commit date | Sat Nov 14 02:56:26 2026 +0500 | `git log -1 --format=%cd` |
| Latest authored commit | 2026-12-16 01:43 +0500 (`1db9c17`) | `git show 1db9c17 --stat` |
| Uncommitted changes | none ("nothing to commit, working tree clean") | `git status` |
| Local branches | `main`, `feat/editorial-admin-write-for-us` (`1db9c17`) | `git branch -a` |
| Lockfile | `pnpm-lock.yaml`, `lockfileVersion: '9.0'`; no `packageManager` field in `package.json` | `package.json`, `pnpm-lock.yaml:1` |

`[VERIFIED]` Local `main` is one commit behind `origin/main`; the editorial-admin branch is already merged on GitHub.
`[VERIFIED]` The working tree is clean, so all file mtimes on 2026-12-16 01:43 come from checkout, not edits.

### 30 most recent commits, grouped by theme

- **AI cost calculator (Nov 13)**: `52c8cab` add calculator + crawler discovery, `066145a` nav entry + cost method dialog, `8de4fda` fix OG images.
- **Benchmarks / leaderboard (Nov 13–14)**: `41c3e86` Arena snapshots w/ 4-hour refresh, `254aa88` PR #9 merge, `65a6f48` current vs archive, `340e744` harden refresh pipeline, `701b7e9` empty-DB bootstrap SQL, `c90bec7` AA publication gating, `9f7bfbc` attributed benchmark explorer.
- **Editorial admin (Dec 16)**: `1db9c17` WIP admin + write-for-us workflow, `ba955b4` merge PR #10.
- **Workspace / tools redesign (Nov 9–13)**: `5a94787` sidebar + article TOC, `155753a` tool workspace redesign, `4300523` workspace redesign, `091e1f7` BlogCards, `13eb985` footer launch badge, `d51f8ac`/`a1d0917` brand/link updates.
- **Content / SEO (Nov 9)**: `bbf8b73` build-log email setup, `b2a7ff9` blogs updated, `843e0b5` blogs+images, `d67348b`/`9ef3afc` Google Search Console verification, `6e0438e` Google tag.
- **Docs / repo hygiene (Nov 9)**: `1d63c64`/`5e60dea` README + CONTRIBUTING, `79ee677`/`86535ca` MIT license, `507beb5` PR #4 merge.

---

## 2. Product map (what BuildnScale Labs is today)

`[VERIFIED]` BuildnScale is a single Next.js site with four user-facing surfaces:

1. **A toolkit of 8 browser-local productivity/developer tools** (`lib/tools-registry.ts`), split into Focus & planning, Writing & notes, Developer tools, Freelancing, Review & habits. Personal data lives in `localStorage` (`hooks/useBrowserData.ts:18,49`); an optional account adds cloud sync and saved uptime monitors (`app/api/sync/route.ts`, `prisma/schema.prisma` `UserData`/`MonitoredSite`).
2. **An AI model evidence section**: `/leaderboard` (Arena text), `/leaderboard/coding` (labelled "Web development"), `/leaderboard/agents`, `/leaderboard/archive` (EvalPlus Dec 2024), `/models`, `/models/[slug]`, `/compare`, `/compare/[pair]`, `/leaderboard/methodology`, `/leaderboard/changelog`.
3. **An AI cost calculator `/ai-costs`** (Open Beta) built from a hand-curated `data/model-economics/models.json` (8 models, first-party list prices checked 2026-11-13), with FAQ + Dataset JSON-LD.
4. **A content/blog surface** ("Build log") with 4 Markdown posts, author page, `/write-for-us`, `/roadmap`, `/changelog`, `/pricing` ("Everything is free").

`[VERIFIED]` On the `feat/editorial-admin-write-for-us` branch (merged to `origin/main`, not in local HEAD) there is a private **editorial admin** (`/admin/inbox`, `/admin/publish`) that pulls Gmail, classifies pitches with OpenRouter/Anthropic, and generates publish files — but the generated file still has to be committed by hand (`app/admin/layout.tsx` reminder text).

There is no paid tier, no checkout, no services/agency storefront, no user-generated content, and no public API product.

---

## 3. Architecture and stack

| Layer | Choice | Evidence |
| --- | --- | --- |
| Framework | Next.js `16.2.6` App Router, Turbopack build | `package.json`, build log `▲ Next.js 16.2.6 (Turbopack)` |
| React | `react ^18`, `react-dom ^18` | `package.json` |
| Language | TypeScript 5, `strict: true`, path alias `@/*` | `tsconfig.json` |
| Styling | Tailwind 3.4 + CSS variables theme, custom tokens | `tailwind.config.ts`, `app/globals.css` |
| Fonts | Self-hosted DM Sans + JetBrains Mono via `next/font/local` | `app/layout.tsx:5-19`, `public/fonts/` |
| DB | PostgreSQL via Prisma 6.19 (`postinstall: prisma generate`), binaryTargets native+windows | `prisma/schema.prisma`, `package.json` |
| Auth | NextAuth v4 (JWT sessions, Prisma adapter), Google OAuth + email/password (bcrypt, cost 12) | `lib/auth.ts`, `app/api/auth/signup/route.ts` |
| Hosting | Vercel (`vercel.json` headers only), `.vercel/project.json` present locally | `vercel.json`, `.vercel/` |
| Scheduled jobs | GitHub Actions (3 workflows), not Vercel cron | `.github/workflows/*.yml` |
| Data import | `hyparquet 1.31.5` reads Arena Parquet shards server-side | `lib/benchmarks/arena.mjs:2,31` |
| Email | Buttondown REST API (server route) | `app/api/subscribe/route.ts:17` |
| Tests | `node --test` (40 assertions) + Playwright e2e scripts | `package.json`, `tests/` |
| Analytics | Google Analytics 4 (`G-VN79377ERT`) via `next/script` | `app/layout.tsx:99-111` |

`[VERIFIED]` Images are unoptimized (`next.config.mjs:3-5` `images.unoptimized: true`), so `next/image` gives no resizing/AVIF.
`[VERIFIED]` `proxy.ts` exports `proxy()` (Next 16 middleware naming) guarding `/dashboard/:path*` with `getToken` and `NEXTAUTH_SECRET`; build log shows `ƒ Proxy (Middleware)`.

---

## 4. Route and feature inventory

Static/dynamic status is copied from the build route table (build of `1db9c17`; `main` is identical minus `/admin*` and `/api/admin/*`).

| Route | Purpose | Static/Dynamic | Status |
| --- | --- | --- | --- |
| `/` | Marketing home: hero, 8-tool catalog, 3 posts, GitHub CTA | Static | Live |
| `/tools` | Tool catalog with search/favorites/recent + workspace backup panel | Static | Live |
| `/tools/daily-planner` | Time-block planner | Static | Live |
| `/tools/pomodoro` | Focus timer + session log | Static | Live |
| `/tools/markdown-notes` | Markdown notes w/ preview | Static | Live |
| `/tools/json-toolkit` | Format/validate/minify JSON locally | Static | Live |
| `/tools/downtime-detector` | Public one-off HTTP check + saved monitors UI | Static | Live |
| `/tools/downtime-detector/[siteId]` | Monitor detail/history | Dynamic | Live (account) |
| `/tools/rate-calculator` | Freelance rate + printable invoice | Static | Live |
| `/tools/habit-tracker` | Habit check-ins/streaks | Static | Live |
| `/tools/weekly-review` | Cross-tool weekly summary | Static | Live |
| `/blog`, `/blog/[slug]` | Build log index + 4 SSG posts | Static | Live |
| `/authors`, `/authors/[slug]` | Author index + 1 author | Static | Live |
| `/leaderboard` | Arena text leaderboard (1h ISR) | Static (1h) | Live, serves bundled fallback per observation |
| `/leaderboard/[category]` (`coding`, `agents`, `value`) | Web-dev / agent boards, price-performance | Dynamic | Live |
| `/leaderboard/archive` | EvalPlus 2024 archive | Static (1h) | Live |
| `/leaderboard/changelog` | Import history from DB + bundled | Static (1h) | Live |
| `/leaderboard/methodology` | Methodology prose | Static | Live |
| `/leaderboard/share-image` | OG image generator for benchmark pages | Dynamic | Live |
| `/models`, `/models/[slug]` | Model catalog + evidence detail | Dynamic | Live |
| `/compare`, `/compare/[pair]` | 3-model comparison, pair permalinks | Dynamic | Live |
| `/benchmarks/[slug]` | 2 SEO guide pages (HumanEval+, MBPP+) | SSG | Live |
| `/ai-costs` | Cost calculator, price table, FAQ | Static | Live (Beta) |
| `/pricing` | "Everything is free" | Static | Live |
| `/roadmap`, `/changelog` | Hand-written shipped/planned lists | Static | Live |
| `/write-for-us` | Contributor pitch page | Static | Live |
| `/privacy`, `/terms`, `/subscribed` | Legal + newsletter confirmation | Static | Live |
| `/sign-in`, `/sign-up`, `/dashboard`, `/dashboard/settings` | Auth + account area | Static shells | Live |
| `/admin`, `/admin/inbox`, `/admin/publish` | Editorial triage + publish generator | Dynamic | Branch/merged only (needs `ADMIN_EMAIL`) |
| `/api/auth/*` | NextAuth, signup, password, profile, delete | Dynamic | Live |
| `/api/sync` | GET/POST per-user JSON blobs | Dynamic | Live |
| `/api/subscribe` | Buttondown signup | Dynamic | Live |
| `/api/downtime/*` | check, cron, history, sites CRUD, per-site check/checks | Dynamic | Live |
| `/api/benchmarks/refresh` | Bearer-authenticated import | Dynamic | Live |
| `/api/benchmarks/freshness` | Read-only storage/freshness JSON | Dynamic | Live |
| `/api/admin/*` | Gmail inbox fetch/reply/status, publish generate | Dynamic | Branch/merged only |
| `sitemap.xml`, `robots.txt`, `manifest.json` | SEO/PWA metadata | Static | Live |
| `opengraph-image`, `twitter-image`, `ai-costs/*-image` | Generated social images | Static | Live |

`[VERIFIED]` `/leaderboard/value` has no page file; it is served by the `[category]` route (`app/(main)/leaderboard/[category]/page.tsx:17-19`). The sitemap lists `/leaderboard/value` (`app/sitemap.ts`), which is valid but resolves dynamically.

---

## 5. Tools registry

Source: `lib/tools-registry.ts:12-95`. Every tool is a static entry; there are exactly **8**.

| Tool | Slug | Category | ICP / tags | Storage model | Status |
| --- | --- | --- | --- | --- | --- |
| Daily Focus Planner | `daily-planner` | Focus & planning | Time blocking, Task inbox, Day export | Browser-local (`bns_*` keys) + optional sync | Live |
| Pomodoro + Task Log | `pomodoro` | Focus & planning | Focus timer, Task queue, Session export | Browser-local + optional sync | Live |
| Markdown Notes | `markdown-notes` | Writing & notes, Developer tools | Auto-save, Live preview, Markdown export | Browser-local + optional sync | Live |
| JSON Toolkit | `json-toolkit` | Developer tools | Format & validate, Minify, Copy & download | Local/in-tab only, never saved (README) | Live |
| Downtime Detector | `downtime-detector` | Developer tools | HTTP status, Response time, Saved monitors | Server-backed checks; account-gated monitors | Live |
| Freelancer Rate Calculator | `rate-calculator` | Freelancing | Rate breakdown, Income goals, Print to PDF | Browser-local + optional sync | Live |
| Habit Streak Tracker | `habit-tracker` | Review & habits | Daily check-ins, Streaks, Heatmap | Browser-local + optional sync | Live |
| Weekly Review Dashboard | `weekly-review` | Review & habits | Cross-tool stats, Reflections, Weekly export | Browser-local (reads other tools' keys) | Live |

`[VERIFIED]` There are **no** segment/ICP tags beyond free-text feature tags; no `status` field exists in the registry (no beta/planned flag). Category is an array, so `markdown-notes` appears in two categories.

---

## 6. Content inventory

Blog source: Markdown + YAML frontmatter in `content/blog/`, parsed by `lib/posts.ts` with `gray-matter` + `marked`, gated by `getAllPosts()`.

| Slug | Title | Date | Words | Image |
| --- | --- | --- | --- | --- |
| `freelance-rate-2026` | Freelance Hourly Rate Calculator: Set Your 2026 Rate | **2026-06-22** | 1,908 | `/images/freelancer-rate.webp` |
| `replaced-notion-daily-notes` | I Replaced Notion With Local-First Markdown Notes | 2026-06-15 | 1,731 | `/images/notion-to-md.webp` |
| `why-time-blocking` | Time Blocking for Developers: Why It Beats To-Do Lists | 2026-06-07 | 1,364 | `/images/time-blocking-for-developers.webp` |
| `focus-planning-tool` | Focus Planning Tool: How to Choose One That Actually Works | 2026-06-01 | 1,420 | `/images/focus-planning-tool.webp` |

`[VERIFIED]` **Latest publish date: 2026-06-22** — ~6 months before the audit. No post has been added since.
`[VERIFIED]` `content/blog/freelance-rate-2026.md` has `lastmod: 2026-06-22` in frontmatter, but `lib/posts.ts` never reads `lastmod`, so `dateModified` in JSON-LD always equals `date` (`app/(main)/blog/[slug]/page.tsx:55`).
`[VERIFIED]` Only `content/blog` exists; there is no MDX pipeline, no CMS, no drafts directory.

---

## 7. AI benchmarks subsystem

### Data and schema
- `[VERIFIED]` Bundled Arena snapshot: `data/benchmarks/arena-snapshot.json` — source `arena`, revision `4ca698d9…bd3`, `sourceUpdatedAt 2026-11-11`, `retrievedAt/lastCheckedAt 2026-11-13T14:40:39Z`, license `CC-BY-4.0`, **470 models**.
- `[VERIFIED]` Bundled EvalPlus archive: 125 models, revision `87418456…f4b`, published `2024-12-26`.
- `[VERIFIED]` DB table `BenchmarkSnapshot` (`prisma/schema.prisma`), immutable payload keyed by `(source, sourceRevision)`; additive SQL in `supabase/migrations/20261026_benchmark_snapshots.sql`.

### Pipeline
1. `POST /api/benchmarks/refresh?source=arena` with `Authorization: Bearer $CRON_SECRET` (`app/api/benchmarks/refresh/route.ts:8-19`).
2. `importBenchmarks('arena')` → `fetchArena()` (`lib/benchmarks/arena.mjs`): reads HF dataset API, requires `cardData.license === 'cc-by-4.0'` and a 40-char SHA, downloads `text_style_control/`, `webdev/`, `agent/` `latest-N-of-M.parquet` shards, rejects incomplete shards or files >20 MB, normalizes to `arena-text|arena-webdev|arena-agent` with rank, CI bounds, counts, publishedAt.
3. Guards (`lib/benchmarks/import.ts:100-135`): coverage drop >25% per board, publication-date regression, per-model date regression → abort and keep prior snapshot.
4. Upsert into `BenchmarkSnapshot`; if revision unchanged only `retrievedAt` is refreshed (`import.ts:139-148`).
5. `revalidateTag('benchmarks')` + `revalidatePath` for 8 public routes; failures are logged, not fatal.
6. Read path: `lib/benchmarks/data.ts` `unstable_cache(..., revalidate: 3600, tags: ['benchmarks'])`, per-source `findFirst` ordered by `retrievedAt DESC`, `assertSnapshot` validation, bundled fallback when `DATABASE_URL` is absent or the query throws.

### Scheduling
- `[VERIFIED]` `.github/workflows/benchmarks-refresh.yml`: cron `25 */4 * * *`; requires secret `CRON_SECRET` and repo variable `BNS_BENCHMARK_IMPORTS_ENABLED=true`; after import it fetches `/api/benchmarks/freshness` and fails unless `storage === 'database'` and `checkOverdue === false`.
- `[VERIFIED]` `.github/workflows/benchmarks-freshness.yml`: hourly cron `10 * * * *`; step 3 runs `scripts/check-benchmark-freshness.mjs --max-age-days 7 --strict` on the **bundled file**; step 4 checks production.
- `[VERIFIED]` UI thresholds: `arenaFreshness()` flags `checkOverdue` at 8 h and `publicationOld` at 7 days (`lib/benchmarks/core.mjs`).

### Step 5 diagnosis — "Database storage is unavailable or empty…", check 2026-11-13, "update check overdue"

**Where the message comes from** `[VERIFIED]`: `components/benchmarks/Shell.tsx:85` renders that sentence only when `snapshot.storage === 'bundled'`. `getSnapshots()` returns bundled for `arena` when (a) `process.env.DATABASE_URL` is unset, (b) the Prisma query throws, or (c) no `arena` row exists (`lib/benchmarks/data.ts:11-45`). `lastCheckedAt` is then the bundled file's own `2026-11-13T14:40:39Z`, which is exactly the "last successful check" the page showed — so the page was genuinely serving the bundled file, not a DB row.

**What is verified about production now** `[VERIFIED]` (public GitHub Actions metadata):
- `Refresh benchmark snapshots` runs succeeded on 2026-12-13, 12-14 and 12-15 19:39Z; job steps: `Verify import configuration` ✔, `Import permitted benchmark sources` ✔, `Verify public freshness endpoint` ✔. That last step only passes when the deployed endpoint returns `storage: "database"` and `checkOverdue: false`.
- Therefore, as of 2026-12-15 19:39Z, `DATABASE_URL` was present, `BenchmarkSnapshot` existed, the write path worked, and the public route was reading the DB.

**What is verified broken** `[VERIFIED]`:
- The hourly `Benchmark freshness alert` fails on **step 3** (`Check bundled fallback age`) and **step 4** (`Check production snapshot`) is *skipped*. Reproduced locally: `node scripts/check-benchmark-freshness.mjs --max-age-days 7 --strict` → "checked 32.3 days ago … limit 7 days" → exit 1.
- Consequence: the alert has been red every hour since the bundled file passed 7 days old (2026-11-20), the production check never runs, and the warning signal is noise.

**Likely causes, ranked** (each tagged):
1. `[VERIFIED for the observation window, INFERRED for exact date]` The page was serving the bundled snapshot because the DB path had not yet produced a stored Arena row when it was observed. The bundled file's check time (2026-11-13) is the newest timestamp such a page can display. The first successful refresh inside the 25-run window I inspected is 2026-11-30; earlier runs were not enumerated, so the exact switch-over date is `[UNKNOWN]`.
2. `[VERIFIED]` Not a missing-env or schema problem today: the refresh workflow's authenticated write and the freshness endpoint both succeed.
3. `[VERIFIED]` Not a rate-limit problem: Arena import needs no API key and uses immutable HF revision URLs.
4. `[VERIFIED]` A second-order defect that can keep the message alive: if the Arena source revision is unchanged, the import only updates `retrievedAt`, so `lastCheckedAt` moves forward but `sourceUpdatedAt` (2026-11-11) does not — the notice can still say "a board was published more than seven days ago". That is expected behaviour, not a failure, but it looks like one.
5. `[VERIFIED]` Caching can delay visibility by up to 1 hour after a deploy/import (`revalidate: 3600`), and `revalidatePath` failures are swallowed (`refresh/route.ts:31-38`).

**Smallest fix (not applied):** regenerate and commit the bundled fallback — `npm run benchmarks:arena`, review the diff of `data/benchmarks/arena-snapshot.json`, commit — which clears the hourly strict failure. Optionally make the production step in `benchmarks-freshness.yml` run before the bundled-age step so a stale committed file cannot mask production health. No env change, no migration.

**What would settle the live state:** open `https://www.buildnscale.dev/api/benchmarks/freshness` and read `storage`, `lastCheckedAt`, `checkOverdue`. Not fetched here.

---

## 8. Data, auth, backend and env var names

### Tables (`prisma/schema.prisma`)
| Model | Table | Purpose |
| --- | --- | --- |
| `User` | `User` | Account, optional `passwordHash` for credentials login |
| `UserData` | `UserData` | Per-user JSON blob per key (`@@unique([userId,key])`) — powering sync |
| `Account`/`Session`/`VerificationToken` | same | NextAuth adapter tables |
| `MonitoredSite` | `monitored_sites` | Saved monitors, `checkIntervalMinutes` default 5, unique `(userId,url)` |
| `UptimeCheck` | `uptime_checks` | One row per check: up/down, status, ms, region, SSL fields |
| `BenchmarkSnapshot` | `BenchmarkSnapshot` | Immutable source payloads keyed `(source,revision)` |
| `Submission` | `Submission` | Editorial inbox item (branch only) |

`[VERIFIED]` `supabase/migrations/20260602_downtime_detector.sql` references `auth.users(id)` and RLS policies written for Supabase's `auth.uid()`, but the app authenticates with NextAuth and writes via Prisma/`DATABASE_URL` (server role). The RLS policies therefore do not describe the actual access path; they are inert for the Prisma connection and only matter if the Supabase Data API is exposed. `[INFERRED]`

### Monitoring backend
`[VERIFIED]` `app/api/downtime/check/route.ts` — anonymous one-off check, in-process `Map` rate limit of 10/hour per `x-forwarded-for` (resets on cold start, not shared across instances). `app/api/downtime/cron/route.ts` — `CRON_SECRET`-guarded, loads all active sites, batches 5 concurrent `checkWebsite` calls, writes `UptimeCheck` rows. `.github/workflows/downtime-cron.yml` calls it every 5 minutes, but that workflow is **`disabled_inactivity`** on GitHub `[VERIFIED via Actions API]`, so scheduled monitoring currently depends on that workflow being re-enabled.

`[VERIFIED]` SSRF posture in `lib/http-check.ts`: URL normalisation (http/https only, no credentials, no custom port), DNS lookup with 10 s deadline, `isPublicAddress()` rejects loopback/private/link-local/CGNAT/documentation/IPv6 ULA, the resolved IP is pinned via a custom `lookup` for the request, redirects re-validated (max 5), HEAD request only. This is a solid baseline; residual risk is DNS-rebinding between the validation and the pinned socket (pinning mitigates it) and unbounded `favicon`-style follow-ups (none present).

### Environment variables (names only — values never read)
| Name | Used by | Required? |
| --- | --- | --- |
| `DATABASE_URL` | Prisma, benchmark DB read/write | Required for accounts, sync, monitors, DB leaderboard |
| `NEXTAUTH_SECRET` | NextAuth JWT + `proxy.ts` | Required for auth |
| `NEXTAUTH_URL` | NextAuth base URL | Required in deployment |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Google provider | Optional (credentials login still works) |
| `CRON_SECRET` | `/api/downtime/cron`, `/api/benchmarks/refresh`, GH Actions | Required for scheduled jobs |
| `BUTTONDOWN_API_KEY` | `/api/subscribe` | Required for newsletter |
| `AA_API_KEY` | Artificial Analysis adapter | Optional |
| `AA_PUBLIC_DISPLAY_ENABLED` | Publication gate in `lib/benchmarks/data.ts:52` | Optional (must stay off without permission) |
| `AA_PERMISSION_REFERENCE` | Same gate | Optional; absent means AA data is never displayed |
| `VERCEL_REGION` | Region label on uptime rows | Optional (read-only convenience) |
| `ADMIN_EMAIL` | `lib/admin-auth.ts` admin guard | Branch only, required for `/admin` |
| `ADMIN_PASSWORD` | `scripts/ensure-admin.mjs` | Branch only, local script |
| `AI_PROVIDER` | `lib/claude-editorial.ts` | Branch only, optional (defaults to OpenRouter) |
| `OPENROUTER_API_KEY` / `ANTHROPIC_API_KEY` | Editorial classification/generation | Branch only, one required for admin |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REFRESH_TOKEN` | Gmail MCP scripts/route | Branch only |
| `AUTH_SECRET` | **nothing in code** | Present in local `.env`, unused `[VERIFIED by grep]` |

`[VERIFIED]` `.env.example` documents 11 names; the local `.env` also contains the 7 editorial/Gmail names and `AUTH_SECRET`, which are absent from `.env.example`. `[VERIFIED]` The `.env` comment states `AA_PERMISSION_REFERENCE` is unset on Vercel.

---

## 9. Growth readiness

### Analytics
`[VERIFIED]` GA4 only, hard-coded `G-VN79377ERT` in `app/layout.tsx:99-111`. No Plausible, Umami, PostHog, Vercel Analytics/Speed Insights (the two Vercel branches exist but were never merged).
`[VERIFIED]` Custom events exist only on `/ai-costs` (`components/model-economics/CostCalculator.tsx`): `model_economics_view`, `model_economics_calculate`, `model_economics_share`, `model_economics_email_capture`; `view`/`calculate` fire once per session.
`[VERIFIED]` No events on tool usage, newsletter submits outside the calculator, leaderboard, or compare.

### SEO
`[VERIFIED]` `metadataBase` set; root title/description; per-page `metadata` on most routes; canonical only on `/ai-costs` and `/tools/json-toolkit` (`alternates` grep); benchmark pages get canonical + robots via `lib/benchmarks/seo.ts`; JSON-LD present for WebSite, SoftwareApplication (tools), BreadcrumbList, BlogPosting, FAQPage, Dataset, and an Evidence graph.
`[VERIFIED]` `app/sitemap.ts` includes static pages, 8 tools, 4 posts, 1 author, benchmark routes, 2 guide pages and every model page; `app/robots.ts` allows 13 named AI crawlers.
`[VERIFIED]` `public/llms.txt` exists and hard-codes prices/model names checked 2026-11-13.
`[VERIFIED]` Blog posts reuse the single root OG image (`images: ['/opengraph-image']`); there are no per-post OG images. Tool pages do the same.
`[VERIFIED]` Model pages are `ƒ` dynamic (not statically generated); tool pages and blog posts are static/SSG.
`[VERIFIED]` Heading structure: one `h1` per page on the pages inspected (home `h1` hero, tools `h1`, blog index via `BlogContent`, leaderboard `h1` in `PageHeading`); repeated `h2` section labels are consistent.

### Conversion paths
- Newsletter: `components/BuildLogCTA.tsx` (default + sidebar variants) → `POST /api/subscribe` → Buttondown; confirmation page `/subscribed`.
- GitHub: issue prompts on home, tools page, footer ("Suggest a tool"), cost page ("Report a wrong price"), plus repo link in nav.
- Social proof: Peerlist embed badge in footer (`components/layout/Footer.tsx:24-33`).
- `[VERIFIED]` No contact form, no "hire us"/services CTA, no pricing/upgrade, no share buttons on blog, no embeddable widgets, no GitHub star prompt beyond links.

### Performance / quality signals in code
`[VERIFIED]` `images.unoptimized: true`; `next/font/local` with `display: swap`; client components for every tool (`'use client'`), so tool routes ship client JS; `unstable_cache` 1 h on benchmark reads; `maxDuration = 300` on refresh and publish routes.
`[VERIFIED]` Build output gives no bundle sizes (Next 16 Turbopack table shows only Revalidate/Expire columns).
`[VERIFIED]` Accessibility basics present: `aria-label` on navs/buttons, `aria-pressed` on filter chips, `aria-current` on active links, `sr-only` labels on inputs, focus restoration in modals, `role="dialog" aria-modal`.
`[VERIFIED]` Error/loading states: `app/error.tsx`, `app/not-found.tsx`, `app/loading.tsx`, plus per-route `loading.tsx` for tools/blog/dashboard/pricing.

### Distribution assets present
`[VERIFIED]` Dynamic OG/Twitter images (`app/opengraph-image.tsx`, `app/twitter-image.tsx`, `app/ai-costs/*`), a benchmark share-image route, `llms.txt`, sitemap, robots, web manifest, 2 icon sets, 4 blog hero images, Peerlist badge. **No RSS/Atom feed**, no embeddable widget, no public API product.

---

## 10. Quality gates

Run on `1db9c17` (the merged PR branch) in a separate worktree, with the repo's own configs and `node_modules` hardlinked from the main checkout. `pnpm` itself could not run in this environment (its store lives on the Windows filesystem and returns `ERR_SQLITE_ERROR: database is locked`), so binaries were invoked directly.

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `node ./node_modules/typescript/bin/tsc --noEmit` | **PASS**, exit 0 |
| Lint | `node ./node_modules/eslint/bin/eslint.js .` | **PASS**, 0 errors, 2 warnings: unused `eslint-disable` in `app/admin/publish/page.tsx:166`; `<img>` in `components/layout/Footer.tsx:31` (Peerlist badge) |
| Tests | `node --test tests/*.test.mjs` | **PASS**, 40 tests, 40 pass, 0 fail (804 ms) |
| Build | `node ./node_modules/next/dist/bin/next build` | **PASS**, exit 0; 66 static pages; compiled 24.2 s, TS 29.0 s |

`[VERIFIED]` Build route table: 8 tool pages static, blog/authors/benchmark guides SSG, `/models*`, `/compare*`, `/leaderboard/[category]`, `/leaderboard/share-image`, all `/api/*` and `/admin/*` dynamic, `/leaderboard`, `/leaderboard/archive`, `/leaderboard/changelog`, `/sitemap.xml` ISR 1 h.
`[VERIFIED]` No coverage tooling is configured; no test-count/coverage report beyond the 40 `node:test` cases.
`[VERIFIED]` `prebuild` runs `check-benchmark-freshness.mjs --max-age-days 7` in non-strict mode, so a stale bundled file warns but does not fail `next build`.

### CI claim
`[VERIFIED]` This repository has **no CI workflow**: GitHub's Actions API lists exactly three workflows (`Benchmark freshness alert`, `Refresh benchmark snapshots`, `Downtime Monitor Cron`) and **0 `pull_request` runs** in 1,600 total runs. The only checks on commit `1db9c17` are *Vercel Preview Comments* and *GitGuardian Security Checks*, both successful.
`[VERIFIED]` The quoted CI error (`src/lib/whatsapp/send-message.ts:259`, `whatsapp_config`, `flow_runs`) cannot come from this codebase: there is no `src/` directory, no `whatsapp` or `flow_runs` string anywhere, and no Supabase generated types file. It belongs to a different project/repository.
`[INFERRED]` The failing "CI / Lint, typecheck, test, build (pull_request)" check is produced by another repository (or another CI app), not by anything in BuildnScale. Adding a workflow here would not fix that failure.

---

## 11. Debt and risks (ranked by impact)

1. **Stale bundled benchmark snapshot breaks the hourly alert** `[VERIFIED]`. `check-benchmark-freshness --strict` fails every hour (32.3 days > 7), skipping the production check. Impact: monitoring blindness + error fatigue. Fix is a committed data refresh.
2. **Leaderboard trust surface can show "bundled fallback / overdue"** `[VERIFIED]` whenever the DB path is empty, unreachable, or cold-cached. The 8 h `checkOverdue` threshold against a 4 h cron leaves little headroom; GitHub schedules are routinely delayed.
3. **Monitoring cron is disabled** `[VERIFIED via Actions API]`: `Downtime Monitor Cron` is `disabled_inactivity`. Saved monitors silently stop collecting history.
4. **Rate limiting is per-instance and in-memory** `[VERIFIED]` (`app/api/downtime/check/route.ts:4-10`); it resets on cold start and does not span serverless instances. `/api/subscribe` has no rate limit at all.
5. **Schema vs RLS mismatch** `[VERIFIED]`: Supabase RLS policies use `auth.uid()` against `auth.users`, while the app writes via Prisma with a service-level `DATABASE_URL`. Policies are decorative unless the Data API is exposed; if it is, the `uptime_checks` insert policy is `WITH CHECK (true)`.
6. **`llms.txt` and `/ai-costs` prices are hand-maintained snapshots** `[VERIFIED]` (checked 2026-11-13). Nothing schedules `scripts/sync-model-prices.mjs`; the page says "this page does not update itself".
7. **Docs/code drift** (see §12): README promises 4-hour imports as if guaranteed; the benchmark guide pages are EvalPlus-only while the product is Arena-first; `.env.example` omits editorial vars.
8. **`/leaderboard/value` is an empty-state design** `[VERIFIED]` in docs but is rendered from `[category]` with `ValueExplorer`; sitemap advertises it.
9. **`lastmod` ignored** `[VERIFIED]`: blog JSON-LD `dateModified` always equals the original date; `app/sitemap.ts` uses `post.date`.
10. **No bundle budgets or perf tests** `[VERIFIED]`: no Lighthouse config, no size reporting, no `@next/bundle-analyzer`.
11. **Two Vercel analytics branches unmerged** `[VERIFIED]` (`origin/vercel/vercel-web-analytics-to-nextjs-*`, `--speed-insights-*`), so no RUM/Core Web Vitals data.
12. **Dependency/licence posture**: MIT project, Apache-2.0 EvalPlus data, CC-BY-4.0 Arena data, all attributed in `THIRD_PARTY_NOTICES.md`; `hyparquet` pinned exactly (`1.31.5`); `next-auth` v4 is in maintenance and `@next-auth/prisma-adapter` 1.x is legacy `[INFERRED from package versions]`. `[UNKNOWN]` direct vulnerability state — `pnpm audit` could not run (pnpm store lock).

No `TODO`/`FIXME`/`HACK` comments exist anywhere in `app/`, `components/`, `lib/`, or `scripts/` `[VERIFIED by grep]`.

---

## 12. DRIFT (docs and specs versus code)

| Doc claim | Reality | Tag |
| --- | --- | --- |
| README: "Scheduled imports target every four hours when the deployment is configured" | True in `.github/workflows/benchmarks-refresh.yml`; the workflow also fails loudly if `BNS_BENCHMARK_IMPORTS_ENABLED` is unset, which README does not mention | `[VERIFIED]` |
| `docs/ai-benchmarks.md`: "The hourly Benchmark freshness alert … fails if production serves bundled data or has no successful check in more than eight hours" | The alert fails at the bundled-age step and never reaches the production step | `[VERIFIED]` |
| `docs/ai-benchmarks.md`: `/leaderboard/value` is "an explicit empty state until a permitted pricing feed exists" | Route is served by `[category]` with `ValueExplorer`; not a dedicated empty-state page | `[VERIFIED]` |
| Docs describe the release as "deliberately Arena-first" | `/benchmarks/[slug]` still only covers HumanEval+/MBPP+ (EvalPlus), and the wording on those pages is EvalPlus-specific | `[VERIFIED]` |
| `CONTRIBUTING.md` env table lists 7 vars | `.env.example` lists 11; local `.env` has 7 more editorial vars; `AUTH_SECRET` exists but is unused | `[VERIFIED]` |
| No `AGENTS.md` | File does not exist | `[VERIFIED]` |
| No `PLAN.md`, no `specs/` on `main` | `specs/editorial-admin.md` exists only on the PR branch | `[VERIFIED]` |
| README: "Latest … OpenAI/Anthropic/Google/DeepSeek" pricing checked 2026-11-13 | Matches `data/model-economics/models.json` `firstPartyCheckedAt` | `[VERIFIED]` |
| `llms.txt`: "Prices … checked 2026-11-13" | Matches the data file | `[VERIFIED]` |
| Roadmap "November 2026" shipped list | Matches the `/ai-costs` and benchmark work in commits `52c8cab`, `41c3e86` | `[VERIFIED]` |

---

## 13. Services-storefront rebuild status

`[VERIFIED]` There is **no evidence in this repository** of a services/business storefront plan or implementation: no `/services` route, no `services` component, no `specs/*.md` on `main`, no `PLAN.md`, no branch whose name or diff mentions services, agency, offerings, or storefront (grep across `app/`, `components/`, `lib/`, `docs/`, `content/`, `README.md` returned nothing).

| Planned element | Status | Evidence |
| --- | --- | --- |
| Business/services marketing pages | **Not started** | no route or content |
| Labs tools as a subsection | **Not started** (tools currently occupy top-level `/tools` and the primary nav) | `components/layout/Nav.tsx` |
| Repositioned nav/footer | **Not started** | nav is Tools / AI benchmarks / AI costs / Build log / Roadmap |
| Plan or spec checked in | **Not found** | `ls AGENTS.md PLAN.md ROADMAP.md CHANGELOG.md specs` |
| Related work that *is* live | Editorial admin + write-for-us intake (branch merged to `origin/main`, not in local HEAD) | `1db9c17` diff |

Live versus branch: all storefront ideas are absent everywhere. The only unreleased work is editorial admin.

---

## 14. Claims verification table

| Claim | Verdict | Evidence |
| --- | --- | --- |
| Homepage lists 8 tools | **CONFIRMED** | `lib/tools-registry.ts` has 8 entries; `app/(main)/page.tsx` renders `<ToolCatalog compact />`, which iterates `TOOLS` |
| Tools page says "8 tools" | **CONFIRMED** | `app/tools/page.tsx:11-13` renders `{TOOLS.length}` zero-padded → "08 TOOLS" (also `ToolCatalog` count label) |
| Blog's latest visible post is dated June 22, 2026 | **CONFIRMED** | `content/blog/freelance-rate-2026.md` frontmatter `date: "2026-06-22"`; `getAllPosts()` sorts desc; build SSG list matches |
| Nav includes AI benchmarks, AI costs (Beta), Build log, Roadmap | **CONFIRMED** | `components/layout/Nav.tsx:15-21` (`badge: 'Beta'` on `/ai-costs`) |
| Footer includes Changelog and Write for us | **CONFIRMED** | `components/layout/Footer.tsx:84-85` |
| Leaderboard data comes from Arena's published dataset (lmarena-ai, CC BY 4.0) | **CONFIRMED** | `lib/benchmarks/arena.mjs:4` (`lmarena-ai/leaderboard-dataset`), `data/benchmarks/arena-snapshot.json` `license: "CC-BY-4.0"` |
| "470 evaluated labels" | **CONFIRMED** | `arena-snapshot.json` `models.length === 470`; `/leaderboard` renders `` `${snapshot.models.length} evaluated labels` `` (`page.tsx:30`) |
| Site claims local-first storage with optional accounts for sync and monitoring | **CONFIRMED** | Home copy (`page.tsx` "Personal productivity data saves locally", "Optional accounts for sync and monitoring"); `hooks/useBrowserData.ts` writes `localStorage`; `app/api/sync/route.ts` requires a session; monitors require a session |

---

## 15. Open questions (owner-only)

1. Why is there no CI workflow in this repo, and which repository produces the failing "CI / Lint, typecheck, test, build" check with the `whatsapp_config` error? (The pasted error references `src/lib/whatsapp/send-message.ts`, which does not exist here.)
2. Was the "Database storage is unavailable or empty" leaderboard message observed before 2026-11-30, i.e. before the benchmark refresh workflow began succeeding? A live read of `/api/benchmarks/freshness` would settle it.
3. Has `supabase/migrations/20261026_benchmark_snapshots.sql` (and the editorial `20261115_submission.sql`) been applied to production, or does the table exist from the earlier bootstrap?
4. Is the Supabase Data API exposed to the browser at all? That decides whether the `auth.uid()` RLS policies are meaningful or misleading.
5. Should the Downtime Monitor Cron workflow be re-enabled (GitHub disabled it for inactivity), and is 5-minute monitoring still intended?
6. Is Arena's dataset the only permitted feed permanently, or is an Artificial Analysis public-display agreement expected? `AA_PERMISSION_REFERENCE` is unset, which silently keeps AA data hidden.
7. Where does the services-storefront plan live (Notion, chat, another repo)? Nothing in this codebase references it.
8. Who owns content cadence? The last post is 2026-06-22 and the last content commit is 2026-11-09.
