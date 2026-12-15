# Editorial Admin — Access & Test Guide

Everything below runs against the normal Next.js app (`npm run dev`). The admin
area is **not** linked from the public site; it is reachable only by typing the
URL.

---

## 1. How admin access works

| Layer | Rule |
| --- | --- |
| Authentication | NextAuth JWT session from the existing `/sign-in` page (credentials **or** Google). |
| Authorization | `session.user.email === process.env.ADMIN_EMAIL` (see `lib/admin-auth.ts`). |
| Page guard | `app/admin/layout.tsx` calls `requireAdmin()`. |
| API guard | Every `/api/admin/*` route calls `requireAdminApi()`. |

There is no `role` column and no admin-specific provider. The allowlist is the
single `ADMIN_EMAIL` variable. A signed-in user whose email does not match is
redirected to `/` on pages and receives `403` on APIs; a signed-out visitor is
redirected to `/sign-in?callbackUrl=/admin/inbox`.

Because the normal NextAuth credentials provider looks up a `User` row and
compares a bcrypt hash, the admin needs a real `User` row. A bootstrap script
creates/updates it from `.env`, so neither `lib/auth.ts` nor `proxy.ts` needs to
change.

---

## 2. One-time setup

### 2.1 Environment

`.env` (never committed) must contain:

```dotenv
ADMIN_EMAIL="hello@buildnscale.dev"
ADMIN_PASSWORD="<the password you will type at /sign-in>"

DATABASE_URL="postgresql://..."          # Supabase pooler
NEXTAUTH_SECRET="..."                    # openssl rand -base64 32
NEXTAUTH_URL="http://localhost:3000"

# Editorial AI (provider switch needs no code change)
AI_PROVIDER="openrouter"                 # or "anthropic"
OPENROUTER_API_KEY="sk-or-..."
ANTHROPIC_API_KEY=""                     # only needed when AI_PROVIDER="anthropic"

# Gmail read/reply (separate from Google sign-in)
GOOGLE_CLIENT_ID="..."
GOOGLE_CLIENT_SECRET="..."
GOOGLE_REFRESH_TOKEN="..."
```

`.env.example` documents the same keys with placeholders. `ADMIN_PASSWORD` is
used **only** by the bootstrap script; the app itself never reads it.

### 2.2 Connect or reconnect Gmail

```bash
npm run gmail:token    # opens the OAuth consent flow, writes GOOGLE_REFRESH_TOKEN to .env
npm run gmail:check    # verifies the token and prints the connected address
```

If the OAuth consent screen is still in **Testing** mode, Google expires the
refresh token after **7 days** with `invalid_grant: Token has been expired or
revoked`. Publish the app (or use an Internal app on Workspace) for long-lived
tokens, otherwise re-run `npm run gmail:token` weekly.

If the browser shows **`Error 400: redirect_uri_mismatch`**, add
`http://localhost:3456/oauth2callback` to that OAuth client’s **Authorized
redirect URIs** (Cloud Console → APIs & Services → Credentials), or create a
**Desktop app** client and put its ID/secret in `.env`. The helper script now
preflights the URI and fails fast with this instruction.

### 2.3 Create/refresh the admin user

```bash
npm run admin:ensure
```

Expected output:

```
✔ Admin user hello@buildnscale.dev (cmwn...) created.
  Sign in at /sign-in with ADMIN_EMAIL and ADMIN_PASSWORD from .env.
```

The script (`scripts/ensure-admin.mjs`) is idempotent:

- no user with that email → creates one with a bcrypt hash (12 rounds);
- user exists → replaces `passwordHash` (this is also how you rotate);
- existing Google-only user with the same email → simply gains a password.

Re-run it any time you edit `ADMIN_PASSWORD`.

> `npm run admin:ensure` uses `node --env-file=.env`, so it does not need
> `dotenv`. Prisma's first connection to Supabase can take ~40 s; that is normal.

### 2.4 Start the app

```bash
npm run dev          # http://localhost:3000
```

---

## 3. Sign-in flow (test this first)

1. Open <http://localhost:3000/sign-in>.
2. Enter `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`.
3. Click **Sign in →**.

Expected: session created, then redirect to `/dashboard` (or to the
`callbackUrl` you arrived with, e.g. `/admin/inbox`).

Then manually open <http://localhost:3000/admin> — it redirects to
`/admin/inbox`, and the admin shell appears with the **Editorial admin** badge.

### Sign-in test matrix

| Scenario | Expected result |
| --- | --- |
| Open `/admin/inbox` while signed out | Redirect to `/sign-in?callbackUrl=/admin/inbox` |
| Sign in with the admin credentials | Lands on `/dashboard` or the callback URL |
| Sign in with wrong password | Inline “Invalid email or password”, no session |
| Sign in as a normal user, then open `/admin` | Silent redirect to `/` |
| Normal user calls `/api/admin/inbox/fetch` | `403 {"error":"Forbidden"}` |
| Signed-out user calls the same API | `401 {"error":"Unauthorized"}` |
| `ADMIN_EMAIL` missing/empty | Nobody is admin (guard rejects) |
| Signed-in admin opens the public site | No admin links in navigation |
| Sign out (avatar menu on `/dashboard`, or `POST /api/auth/signout`) | Admin pages redirect to sign-in again |

Notes:

- The public sign-in page is shared. Admin sign-in intentionally uses the same
  form; there is no `/admin/login`.
- If you were sent to sign-in from `/admin`, a successful login returns you to
  `/admin/inbox` instead of `/dashboard`.
- Google sign-in works only if the Google account’s email equals `ADMIN_EMAIL`.

---

## 4. Page map

| Route | Purpose | Notes |
| --- | --- | --- |
| `/sign-in` | Shared credentials/Google login | Entry point for admins |
| `/admin` | Redirects to `/admin/inbox` | No content of its own |
| `/admin/inbox` | Email triage dashboard | Primary daily screen |
| `/admin/publish` | MDX/author-file generator | Accepts `?submissionId=<id>` |
| `/api/admin/inbox/fetch` | `GET` list, `POST` Gmail fetch+classify | Admin-only |
| `/api/admin/inbox/status` | `PATCH` status / human notes | Admin-only |
| `/api/admin/inbox/reply` | `POST` sends a real Gmail reply | Admin-only |
| `/api/admin/publish/generate` | `POST` generates publish files | Admin-only |

---

## 5. `/admin/inbox` — page-by-page use cases

### 5.1 Layout

- Header: title, **Fetch New Emails** button.
- Left rail: three filter groups — **Type**, **Status**, **Tab**.
- Middle column: submission list, count, loading state.
- Right pane: detail for the selected email.
- Notice bar under the header shows progress/success/error messages.

### 5.2 Load and browse

1. Open `/admin/inbox`.
2. Wait for the list (first Prisma query after a cold start may take ~40 s).
3. Expected: emails ordered newest-first, one auto-selected, detail pane filled.
4. Click different list rows — the right pane must update and the draft reply
   must reset to that email’s AI draft.
5. Hover a row: background lightens. Non-pending rows render at 60 % opacity.

**Use cases to verify**

- Empty database (or all filters excluding everything): “No emails match these
  filters.” with guidance text.
- Row shows type badge, sender, subject (2-line clamp), date, Gmail tab, status
  badge; article pitches also show the score badge.
- Score colours: ≥ 80 teal, 60–79 amber, < 60 red.

### 5.3 Filters

Each group is exclusive (radio-style) and combines with the others (AND).

| Group | Options | Checks |
| --- | --- | --- |
| Type | All / 📝 Pitch / 💰 Affiliate / 🤝 Paid / 📌 Other | Count changes, list only matching types |
| Status | All / Pending / Accepted / Req. Draft / Declined / Published / Ignored | Count changes, badges match |
| Tab | All / Primary / Promo / Spam | Only rows from that Gmail tab |

Test: set Type=Pitch and Status=Pending → only pending pitches. Switch Type to
All → pending rows of every type. Set a combination with no matches → empty
state. Reset each group to **All**.

### 5.4 Email detail

Select an email and verify, top to bottom:

1. Type + status badges, score (pitches), **Reply sent** badge when applicable.
2. Subject, sender name/email, received date, Gmail tab.
3. **Fit score** card (pitches only): `NN/100`, progress bar, AI verdict
   (`✅ ACCEPT`, `📋 REQUEST DRAFT`, `❌ DECLINE`, `👀 NEEDS REVIEW`) and the
   **→ Generate Publish Files** link.
4. **AI Summary** card; **AI Notes** appears only when present.
5. **Original Email**: truncated at 700 chars with **Expand** / **Collapse**.
6. **Draft Reply** (see 5.6).
7. **Your Decision** buttons (see 5.5).

### 5.5 Fetch new emails

1. Click **Fetch New Emails**.
2. Button becomes **Fetching…**; notice: “Finding new emails and classifying
   them…”.
3. Expect a success notice: `Checked N messages · M new submissions saved`, and
   the list reloads.
4. Click it again immediately: `M` must be **0** (dedupe by `gmailMessageId`).

Timing: the mailbox query returns up to 200 messages; only unseen ones are
fetched/classified. First run after a restart can take minutes because each new
email is classified by the AI provider (20-email batches, 6-email AI chunks).
Subsequent no-op runs are seconds.

Failure cases:

- No Gmail credentials/expired refresh token → red notice with the API error.
- AI provider down/rate-limited → retries, then red notice; already-saved rows
  remain, and the next fetch retries only the missing ones.
- `403`/`401` must never happen in an admin browser session; if they do, the
  session expired or the email no longer matches `ADMIN_EMAIL`.

### 5.6 Send a reply (real side effect)

> This button sends a **real email** from the configured Gmail account in the
> original thread. There is no confirmation dialog. For UI testing, either use
> your own address as the sender or skip this action.

1. Edit the textarea (or click **Reset to AI draft**).
2. **Send Reply** is disabled while empty, while sending, and after success.
3. Click it → notice “Sending reply…”, then “Reply sent in the original Gmail
   thread.”; a **Reply sent** badge appears and the button stays disabled.

Safe checks without sending:

- Empty textarea → button disabled.
- Reply to a nonexistent submission via API → `404 Submission not found`.
- Missing fields via API → `400 submissionId and replyBody are required`.

### 5.7 Status decisions

Use the buttons in **Your Decision**:

| Button | Available for | Result |
| --- | --- | --- |
| ✅ Accept | article pitches | `accepted`; also feeds `/admin/publish` |
| 📋 Request Draft | article pitches | `request_draft` |
| ❌ Decline | all types | `declined` |
| 🗂 Ignore | all types | `ignored` |

Behaviour: optimistic update immediately, then server confirmation; on failure
the previous list is restored and a red notice appears. Success notice: “Marked
as <status>.” The list dims non-pending rows. Accepted pitches become available
in the publish generator’s dropdown.

API equivalent:

```bash
curl -X PATCH http://localhost:3000/api/admin/inbox/status \
  -b /tmp/opencode/admin-real-cookies.txt \
  -H 'Content-Type: application/json' \
  -d '{"submissionId":"<id>","status":"accepted"}'
```

Invalid status → `400 {"error":"Invalid status"}`. Unknown id → `500` with the
Prisma message.

---

## 6. `/admin/publish` — page-by-page use cases

### 6.1 What it produces

- `content/blog/<slug>.md` file path and slug
- Markdown frontmatter
- A ready-to-paste entry for `lib/authors.ts`
- An Unsplash cover-image search query
- A lightly edited article body
- Estimated read time

It **does not** write files into the repo; copying/pasting and committing is
manual (the admin sidebar reminder says so).

### 6.2 Load the page

1. Open `/admin/publish`.
2. The dropdown loads submissions whose status is `accepted`; while loading it
   shows “Loading accepted pitches…”, then “Paste manually below” when empty.
3. Open `/admin/publish?submissionId=<accepted-id>` (or click **→ Generate
   Publish Files** from an accepted pitch) → the pitch is preselected and
   author fields are prefilled.

Prefill behaviour on selecting a pitch:

- Author Name ← sender name
- Author Slug ← slugified sender name
- Author Bio ← first 3000 chars of the email body
- Article Draft stays empty — paste the real draft
- Author Title/links stay empty — fill them in

### 6.3 Required fields

Generation returns `400` unless all four are non-empty:

1. **Article Draft**
2. **Author Name**
3. **Author Title / Role**
4. **Author Bio**

Slug is auto-generated from the name and editable; the input is slugified on
each keystroke. Optional: Website, LinkedIn, GitHub. The page copy guarantees
the AI never invents links or code.

### 6.4 Generate

1. Paste a draft, fill the author fields.
2. Click **⚡ Generate Publish Files** (becomes **Generating…**).
3. Notice: “Generating publish files…” then “Publish files generated.”
4. Expected output blocks: **MDX Frontmatter**, **Author Entry
   (lib/authors.ts)**, **Suggested Cover Image Query**, **Edited Article Body**,
   and **File Path** (`content/blog/<slug>.md · <read time> · slug: <slug>`).
5. Each block has **Copy** → label flips to **Copied** for ~1.5 s.

Timing: one AI call, typically 15–60 s (route limit 300 s). Provider/network
failures surface as a red notice and no output.

Edge cases:

- Empty draft → client-side “Paste the article draft first.” (no request).
- Missing author title/bio → server `400` listing the required fields.
- Very long draft → still works; generation is a single request.
- Regenerate after editing → output replaces the previous result.
- Manual mode (no pitch selected) works; **Mark as Published** is disabled.

### 6.5 Mark as published

1. Generate with an accepted pitch selected.
2. Click **Mark as Published** (enabled only when `submissionId` is set).
3. Expected: notice “Submission marked as published.”, the pitch disappears
   from the dropdown, selection clears, and the inbox shows status `published`.

If no pitch is selected, the click shows “Select an accepted pitch before
marking this as published.”

> Generate first, mark second. Marking only changes status; it does not create
> the file.

---

## 7. API smoke tests (optional, with a real admin cookie)

Get a cookie jar through the browser, or script it:

```bash
cd /tmp/opencode
rm -f admin-cookies.txt
CSRF=$(curl -s -c admin-cookies.txt http://localhost:3000/api/auth/csrf \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).csrfToken")
curl -s -b admin-cookies.txt -c admin-cookies.txt \
  -X POST http://localhost:3000/api/auth/callback/credentials \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data-urlencode "csrfToken=$CSRF" \
  --data-urlencode "email=$ADMIN_EMAIL" \
  --data-urlencode "password=$ADMIN_PASSWORD" \
  --data-urlencode "json=true"
curl -s -b admin-cookies.txt http://localhost:3000/api/auth/session
```

| Request | Expected |
| --- | --- |
| `GET /api/admin/inbox/fetch` | `200 {"submissions":[...]}` newest-first |
| `POST /api/admin/inbox/fetch` | `200 {"fetched":N,"new":M,"saved":M}`; second run `new:0` |
| `PATCH /api/admin/inbox/status` | `200 {"submission":{...}}` |
| `POST /api/admin/inbox/reply` | `200 {"success":true}` + real email |
| `POST /api/admin/publish/generate` | `200` with `mdxFrontmatter`, `authorEntry`, `coverImageQuery`, `editedBody`, `filePath`, `slug`, `readTime` |
| Any admin API without session | `401` |
| Any admin API with a non-admin session | `403` |

---

## 8. Regression checks

```bash
npm run typecheck     # tsc --noEmit
npm run build         # must exit 0
npm run lint          # optional
```

Confirm after changes:

- No `/admin` link in public navigation, sitemap, or footer.
- `/admin` pages send `robots: noindex, nofollow`.
- `lib/auth.ts` and `proxy.ts` remain unchanged by admin work.
- The `User` model still has no role field.

---

## 9. Credential rotation & troubleshooting

**Rotate the admin password**

1. Edit `ADMIN_PASSWORD` in `.env`.
2. `npm run admin:ensure`
3. Sign out and sign in again with the new password (existing JWT sessions stay
   valid until expiry; sign out to end them).

**Change the admin identity**

1. Set the new `ADMIN_EMAIL` and an `ADMIN_PASSWORD`.
2. `npm run admin:ensure`
3. Remove the old `User` row if it should no longer sign in
   (`prisma.user.delete({ where: { email: "<old>" } })`). Only the new email is
   authorized even if the old row remains.

| Symptom | Cause / fix |
| --- | --- |
| Sign-in says “Invalid email or password” | No matching `User` row or stale hash → run `npm run admin:ensure` after checking `.env`. |
| Sign-in succeeds, `/admin` bounces to `/` | Session email ≠ `ADMIN_EMAIL` (case-sensitive exact match) → fix `.env`, re-run the script, sign out/in. |
| `/admin` bounces to `/sign-in?callbackUrl=/admin/inbox` | No session or JWT expired. Sign in again. |
| API returns `403` in the browser | Session user is not the allowlisted email; `NEXTAUTH_SECRET` may have changed, invalidating the JWT. |
| `/api/admin/inbox/fetch` times out on first call | Supabase pooler cold start (~40 s). Retry. |
| Fetch returns an AI error | Provider key/model issue. Check `AI_PROVIDER` and the `OPENROUTER_*`/`ANTHROPIC_API_KEY` values; free OpenRouter models can be retired or rate-limited. |
| Fetch returns `503` “Gmail authorization expired or was revoked” | Refresh token expired (7-day limit while the consent screen is in Testing) or access was revoked. Run `npm run gmail:token`, then restart the dev server. Verify with `npm run gmail:check`. |
| `gmail:token` shows `redirect_uri_mismatch` | The Gmail OAuth client is a **Web application** without the loopback URI. Add `http://localhost:3456/oauth2callback` under Authorized redirect URIs, or create a **Desktop app** client. |
| Publish generator says fields required | Article Draft, Author Name, Author Title and Author Bio are all mandatory. |
| Publish dropdown is empty | No submission has status `accepted`; accept a pitch in the inbox first. |
| Admin pages 404 after a production build while dev is running | Delete `.next` and restart `npm run dev`. |
