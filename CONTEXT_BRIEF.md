# BuildnScale — Context Brief

Audit date 2026-12-16. Local `main` is `8de4fda`; `origin/main` is `ba955b4` (merge of PR #10, editorial admin). Working tree clean.

## What exists

One Next.js 16 App Router site (React 18, TypeScript strict, Tailwind 3.4, Prisma 6 + PostgreSQL, NextAuth v4) with four surfaces:

| Surface | What it is | State |
| --- | --- | --- |
| Toolkit | 8 tools: Daily Focus Planner, Pomodoro, Markdown Notes, JSON Toolkit, Downtime Detector, Rate Calculator, Habit Tracker, Weekly Review | Live, all static pages |
| AI evidence | `/leaderboard` (Arena text), `/leaderboard/coding` (web dev), `/leaderboard/agents`, `/leaderboard/archive` (EvalPlus 2024), `/models/[slug]`, `/compare/[pair]`, methodology, import history | Live; DB-backed with bundled fallback |
| AI cost calculator | `/ai-costs`, 8 models, hand-curated list prices checked 2026-11-13, FAQ + Dataset JSON-LD | Live, labelled Open Beta |
| Content | 4 Markdown posts (latest 2026-06-22), 1 author, `/write-for-us`, `/roadmap`, `/changelog`, `/pricing` ("everything is free") | Live |

Accounts are optional: `localStorage` for all personal data, NextAuth for sync (`/api/sync`) and saved uptime monitors. Downtime checks are server-side `HEAD` requests with DNS pinning, private-IP rejection, 5-redirect cap, 10 s deadline, and a 10/hour per-IP in-memory limit.

On the merged branch (not in local HEAD) there is a private editorial admin: Gmail inbox fetch, AI classification of pitches via OpenRouter/Anthropic, reply, and publish-file generation. Files still have to be committed by hand.

## What is broken or stale

1. **The hourly benchmark alert is red every hour.** `scripts/check-benchmark-freshness.mjs --strict` fails because `data/benchmarks/arena-snapshot.json` is 32.3 days old (limit 7). In GitHub Actions, `Benchmark freshness alert` fails at "Check bundled fallback age" and the production check is *skipped*. Reproduced locally, exit 1.
2. **The leaderboard's "bundled / overdue" message is a real code path, not a copy bug.** `components/benchmarks/Shell.tsx:85` prints it only when `snapshot.storage === 'bundled'`. `lib/benchmarks/data.ts` falls back to the bundled file when `DATABASE_URL` is missing, the query throws, or no Arena row exists. The "last successful check 2026-11-13" is exactly the bundled file's `retrievedAt`, so the page was serving the file. As of 2026-12-15 19:39Z the refresh workflow passed its own production check (`storage: database`, `checkOverdue: false`), so the write/read path works now. The observation most likely predates the first successful import; the exact switch-over date is unknown.
3. **Downtime monitoring cron is disabled.** GitHub marks `Downtime Monitor Cron` as `disabled_inactivity`. Saved monitors are not being checked on schedule.
4. **Stale content.** No blog post since 2026-06-22. No new tool since the workspace redesign.
5. **Docs drift.** `docs/ai-benchmarks.md` says `/leaderboard/value` is an empty state; it is actually rendered by `[category]`. The two benchmark guide pages are EvalPlus-only while the product is Arena-first. `.env.example` omits the editorial variables; `AUTH_SECRET` exists in `.env` but nothing reads it.
6. **The CI failure you pasted is not from this repository.** Actions lists only three workflows (benchmark refresh, benchmark freshness, downtime cron) and zero `pull_request` runs; the PR checks are Vercel and GitGuardian, both green. There is no `src/` directory and no `whatsapp`/`flow_runs` string anywhere. `src/lib/whatsapp/send-message.ts:259` belongs to a different project.

## What is missing for growth

- **Analytics depth:** GA4 only (`G-VN79377ERT`), with four custom events, all on `/ai-costs`. Nothing measures tool starts, completions, newsletter conversion, leaderboard engagement, or compare usage.
- **Distribution:** no RSS/Atom, no per-post OG images, no embeddable widget, no public API, no share buttons. `llms.txt` and sitemap exist and are unusually good.
- **Conversion:** newsletter (Buttondown) and GitHub issue links. No contact form, no services CTA, no star prompt, no reason to return to the leaderboard.
- **Freshness automation for prices:** `scripts/sync-model-prices.mjs` is manual-only; the page states it does not update itself.
- **Services storefront:** nothing in the repo — no route, spec, branch, or mention. Only the editorial admin was built.

## Three strongest assets (evidence-based)

1. **The Arena leaderboard pipeline.** It imports immutable Parquet shards from a pinned revision, verifies the CC-BY-4.0 licence, checks shard completeness, and refuses to publish on coverage drops >25%, regressed publication dates, or licence changes (`lib/benchmarks/arena.mjs`, `lib/benchmarks/import.ts`). It stores immutable payloads and separates "checked" from "published". That is more rigour than most benchmark pages, and it is already attributed and licensed.
2. **The AI cost calculator.** Eight models with first-party prices, cache-read rates, long-context thresholds, scheduled price changes, a documented formula, a shareable workload link, six FAQs, and WebApplication + Dataset + FAQPage JSON-LD (`app/(main)/ai-costs/page.tsx`, `data/model-economics/models.json`). It is a distinct, defensible query surface ("cost per task") rather than another model list.
3. **The 8-tool workspace.** Shared workspace shell, search, favourites, recents, keyboard `/` shortcut, backup/restore, optional sync, and genuinely careful implementation details (DNS pinning in the checker, JSON never leaving the tab). All 8 tool pages are static and indexed with SoftwareApplication schema.

## Top 10 risks and gaps

1. Hourly CI alert permanently red — real failures become invisible.
2. Leaderboard can silently serve an old bundled file; the 8-hour threshold against a 4-hour cron has little headroom.
3. Uptime monitoring cron disabled by GitHub inactivity.
4. In-memory rate limit (per instance, resets on cold start); `/api/subscribe` unlimited.
5. No CI in the repo — nothing enforces lint/typecheck/test/build on PRs.
6. RLS policies assume Supabase `auth.uid()` while the app writes through Prisma; `uptime_checks` insert policy is `WITH CHECK (true)`.
7. Content cadence stalled for six months; only 4 posts, all pre-dating the AI features.
8. Prices and `llms.txt` are frozen at 2026-11-13 with no scheduled refresh.
9. Docs overstate `/leaderboard/value` and understate import prerequisites (`BNS_BENCHMARK_IMPORTS_ENABLED`).
10. No RUM/Core Web Vitals: both Vercel analytics branches remain unmerged, and images are unoptimized site-wide.

## Open questions

1. Which repository produces the failing "CI / Lint, typecheck, test, build" check with the `whatsapp_config` error, and where does its CI config live?
2. Was the bundled-fallback leaderboard observed before 2026-11-30? A read of `/api/benchmarks/freshness` would confirm the current storage path.
3. Have `20261026_benchmark_snapshots.sql` and `20261115_submission.sql` been applied in production?
4. Is the Supabase Data API exposed publicly, or only Prisma over `DATABASE_URL`?
5. Should the downtime cron be re-enabled, and is 5-minute monitoring still the intent?
6. Is Arena the only permitted feed, or is an Artificial Analysis display agreement expected (`AA_PERMISSION_REFERENCE` is unset)?
7. Where does the services-storefront plan live, and what is its first milestone?
