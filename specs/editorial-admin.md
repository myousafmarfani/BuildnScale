# SPEC: BuildnScale Editorial Admin System
**File:** `specs/editorial-admin.md`  
**Version:** 1.2  
**Status:** Auth-audited · Multi-provider · Ready for Implementation  
**Repo:** github.com/myousafmarfani/BuildnScale  
**Stack:** Next.js App Router · TypeScript · Tailwind CSS · Prisma · Supabase · NextAuth · OpenAI-compatible API (OpenRouter/Anthropic) · Gmail MCP

---

## 1. Overview

An internal `/admin/` editorial workflow system for BuildnScale that:

1. **Fetches emails** from Gmail (all tabs: Primary, Promotions, Spam) via Gmail MCP
2. **Classifies + scores** each email using an AI provider (configurable: OpenRouter or Anthropic) into one of 4 types
3. **Presents a triage dashboard** — you review AI verdicts, send replies, and update status in one screen
4. **Generates publish-ready files** (MDX frontmatter + author entry) for accepted article pitches
5. **Tracks all submissions** with status history in Supabase via Prisma

This is a private internal tool. Only authenticated admin users (you) can access it.

---

## 2. Email Classification Types

Every incoming email is classified into exactly one type. Claude determines this from subject + body content.

| Type | Label | Description | Examples |
|---|---|---|---|
| `article_pitch` | 📝 Article Pitch | Guest post or Write for Us submission | "Pitch: ...", "Guest post idea:", "I'd like to contribute..." |
| `affiliate` | 💰 Affiliate Offer | Affiliate program invitation or revenue share | "Join our affiliate program", "earn commission" |
| `paid_collab` | 🤝 Paid Collaboration | Sponsored content, paid placement, brand deal | "Sponsored post", "paid partnership", "feature our product" |
| `other` | 📌 Other | Anything else not fitting above | General questions, reader mail, cold sales |

---

## 3. Architecture

### 3.1 Route Structure

```
app/
├── admin/
│   ├── layout.tsx                    # Admin shell: auth guard + sidebar nav
│   ├── page.tsx                      # Redirect → /admin/inbox
│   ├── inbox/
│   │   └── page.tsx                  # Email triage dashboard
│   └── publish/
│       └── page.tsx                  # Publish file generator
│
api/
├── admin/
│   ├── inbox/
│   │   ├── fetch/route.ts            # POST: pull emails from Gmail MCP + classify via Claude
│   │   ├── reply/route.ts            # POST: send Gmail reply via Gmail MCP
│   │   └── status/route.ts           # PATCH: update submission status
│   └── publish/
│       └── generate/route.ts         # POST: generate MDX + author entry via Claude
```

### 3.2 Database Schema (Prisma)

Add the following model to `prisma/schema.prisma`:

```prisma
model Submission {
  id              String    @id @default(cuid())
  gmailMessageId  String    @unique        // Gmail message ID — prevents re-fetching
  gmailThreadId   String                   // Gmail thread ID
  gmailTab        String                   // "primary" | "promotions" | "spam"
  
  // Sender
  senderName      String
  senderEmail     String
  
  // Email content
  subject         String
  bodyText        String    @db.Text
  receivedAt      DateTime
  
  // AI classification
  type            String                   // "article_pitch" | "affiliate" | "paid_collab" | "other"
  aiScore         Int                      // 0–100 fit score (article_pitch only, else 0)
  aiVerdict       String                   // "accept" | "request_draft" | "decline" | "review"
  aiSummary       String    @db.Text       // 2–3 sentence AI summary
  aiNotes         String?   @db.Text       // AI flags or concerns
  aiDraftReply    String    @db.Text       // Pre-drafted reply from Claude
  
  // Human decision
  status          String    @default("pending")
  // "pending" | "accepted" | "declined" | "request_draft" | "published" | "ignored"
  humanNotes      String?   @db.Text
  replySent       Boolean   @default(false)
  
  // Timestamps
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt
  
  @@index([status])
  @@index([type])
  @@index([senderEmail])
}
```

Run after adding:
```bash
pnpm exec prisma migrate dev --name add_submission_model
```

### 3.3 Environment Variables

Add to `.env` (and `.env.example` with placeholder values and inline comments):

```bash
# ─── Admin authorization ──────────────────────────────────────────────────────
ADMIN_EMAIL="hello@buildnscale.dev"      # only this exact email gets /admin/ access

# ─── AI Provider (choose one, see Section 5a) ─────────────────────────────────
# Controls which provider lib/claude-editorial.ts uses at runtime.
# Valid values: "openrouter" | "anthropic"
AI_PROVIDER="openrouter"

# OpenRouter (free tier available — start here)
# Get key at: https://openrouter.ai/keys
OPENROUTER_API_KEY="sk-or-..."
# Optional free-model overrides. OpenRouter retires free models periodically.
OPENROUTER_CLASSIFY_MODEL="nvidia/nemotron-3-ultra-550b-a55b:free"
OPENROUTER_GENERATE_MODEL="nvidia/nemotron-3-ultra-550b-a55b:free"

# Anthropic (core/production choice — switch to this when ready)
# Get key at: https://console.anthropic.com/
ANTHROPIC_API_KEY="sk-ant-..."

# ─── Gmail OAuth (one-time setup — see Section 8) ────────────────────────────
GOOGLE_CLIENT_ID="..."
GOOGLE_CLIENT_SECRET="..."
GOOGLE_REFRESH_TOKEN="..."               # long-lived refresh token from OAuth flow
```

> **Note on GOOGLE_REFRESH_TOKEN:** You obtain this once via `npm run gmail:token` (or the OAuth2 playground). It normally does not expire, but Google expires tokens after 7 days while the OAuth consent screen is in "Testing" mode. The API route uses it to get fresh access tokens on each request. See Section 8 for setup steps.

> **Switching providers:** To move from OpenRouter to Anthropic, change `AI_PROVIDER="anthropic"` and ensure `ANTHROPIC_API_KEY` is set. No code changes needed.

---

## 4. Feature Spec: Inbox Triage Dashboard (`/admin/inbox`)

### 4.1 Page Layout

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Admin · Inbox Triage                                     [Fetch New Emails] │
├──────────┬──────────────────────────────────────────────────────────────────┤
│ Filters  │  Email List                        │  Detail Panel               │
│          │                                    │                             │
│ Type:    │  📝 Steve Tantinio                 │  [Type badge] [Score badge] │
│ □ All    │  Shipping an AI Feature Without... │                             │
│ □ 📝     │  Nov 13 · inbox · Score: 87        │  From: hai@sociodigitals   │
│ □ 💰     │  ─────────────────────────────     │  Subject: Guest article...  │
│ □ 🤝     │  💰 Anna Fu                        │                             │
│ □ 📌     │  Pitch: how I brief a long docs... │  AI Summary:                │
│          │  Nov 11 · promotions               │  Steve is Director of Tech  │
│ Status:  │  ─────────────────────────────     │  at SocioDigitals Surabaya. │
│ □ All    │  📝 Rohan                          │  Pitches practical LLM      │
│ □ Pending│  The engineering skill AI can't... │  delivery article. Strong   │
│ □ Accept │  Nov 10 · spam                     │  signal of real prod exp.   │
│ □ Decline│                                    │                             │
│ □ Publish│                                    │  AI Verdict: ✅ ACCEPT      │
│          │                                    │  Fit Score: 87/100          │
│ Tab:     │                                    │                             │
│ □ All    │                                    │  AI Notes:                  │
│ □ Primary│                                    │  Mentions real prod work,   │
│ □ Promo  │                                    │  no self-promo language,    │
│ □ Spam   │                                    │  2 alt angles offered.      │
│          │                                    │                             │
│          │                                    │  ── Draft Reply ──          │
│          │                                    │  [editable textarea]        │
│          │                                    │                             │
│          │                                    │  [Send Reply] [Edit]        │
│          │                                    │                             │
│          │                                    │  ── Your Decision ──        │
│          │                                    │  [✅ Accept] [📋 Req Draft] │
│          │                                    │  [❌ Decline] [🗂 Ignore]   │
└──────────┴────────────────────────────────────┴─────────────────────────────┘
```

### 4.2 "Fetch New Emails" Button — What It Does

Triggers `POST /api/admin/inbox/fetch` which:

1. Calls Gmail MCP to list messages from **all tabs**: `INBOX`, `CATEGORY_PROMOTIONS`, `CATEGORY_SOCIAL`, `SPAM` — with query `to:hello@buildnscale.dev` and no date filter (fetches all, not just recent)
2. Filters out any `gmailMessageId` already in the Supabase `Submission` table
3. For each new message, fetches full body via Gmail MCP
4. Batches them into a single Claude (Haiku) API call for classification (up to 20 emails per batch to save tokens)
5. Saves all results to Supabase via Prisma
6. Returns count of new emails found

**Streaming response:** The button shows a progress indicator with "Found X new emails, classifying…" then "Saved X submissions."

### 4.3 Email List Panel

- Sorted by `receivedAt DESC` by default
- Each row shows: type badge, sender name, subject (truncated), date, Gmail tab badge, and for `article_pitch`: score badge (color-coded: 80+ green, 60-79 yellow, <60 red)
- Clicking a row opens the detail panel (no page navigation — SPA-style with `useState`)
- Rows with `status !== "pending"` shown with muted styling

### 4.4 Detail Panel

Shows for all types:
- Full subject, sender name + email, received date, Gmail tab
- Type badge + AI summary (2–3 sentences)
- AI notes / flags
- Full email body (expandable, collapsed by default)
- Pre-drafted reply (editable textarea)
- Send Reply button → calls `POST /api/admin/inbox/reply`
- Decision buttons (see below)

**Additional for `article_pitch` only:**
- Fit score progress bar (0–100)
- AI verdict (Accept / Request Draft / Decline / Needs Review)
- Quick link: "→ Generate Publish Files" (pre-fills publish page with this submission's data)

**Additional for `affiliate` / `paid_collab`:**
- No fit score
- Different draft reply templates (polite decline or "we'll keep you in mind")

### 4.5 Decision Buttons and Status Transitions

| Button | Sets status to | Notes |
|---|---|---|
| ✅ Accept | `accepted` | For article_pitch only |
| 📋 Request Draft | `request_draft` | For article_pitch only |
| ❌ Decline | `declined` | All types |
| 🗂 Ignore | `ignored` | Spam/irrelevant, skip entirely |

Clicking any decision button calls `PATCH /api/admin/inbox/status` and re-renders the row in the list immediately (optimistic update).

---

## 5. Feature Spec: Publish File Generator (`/admin/publish`)

### 5.1 Page Layout

```
┌──────────────────────────────────────────────────────────────────────┐
│  Admin · Publish File Generator                                       │
│                                                                       │
│  ┌─ Input ────────────────────────────────────────────────────────┐  │
│  │                                                                 │  │
│  │  Select from accepted pitches:  [dropdown — accepted pitches]  │  │
│  │  — or paste manually below —                                   │  │
│  │                                                                 │  │
│  │  Article Draft (Markdown/text)   Author Bio (from their email) │  │
│  │  [large textarea]                [textarea]                    │  │
│  │                                                                 │  │
│  │  Author Name        Author Slug (auto-generated, editable)     │  │
│  │  [input]            [input]                                    │  │
│  │                                                                 │  │
│  │  Author Title/Role  Author Website                             │  │
│  │  [input]            [input]                                    │  │
│  │                                                                 │  │
│  │  Author LinkedIn    Author GitHub (optional)                   │  │
│  │  [input]            [input]                                    │  │
│  │                                                                 │  │
│  │                              [⚡ Generate Publish Files]        │  │
│  └─────────────────────────────────────────────────────────────────┘  │
│                                                                       │
│  ┌─ Generated Output ─────────────────────────────────────────────┐  │
│  │                                                                 │  │
│  │  ── MDX Frontmatter ──────────────────  [Copy]                 │  │
│  │  [code block — ready to paste]                                 │  │
│  │                                                                 │  │
│  │  ── Author Entry (lib/authors.ts) ────  [Copy]                 │  │
│  │  [code block — ready to paste]                                 │  │
│  │                                                                 │  │
│  │  ── Suggested Cover Image Query ──────                         │  │
│  │  "LLM deployment production small team" → Unsplash search      │  │
│  │                                                                 │  │
│  │  ── Edited Article Body ──────────────  [Copy]                 │  │
│  │  [cleaned MDX body — light editorial pass by Claude]           │  │
│  │                                                                 │  │
│  │  ── File Path ─────────────────────────                        │  │
│  │  content/blog/shipping-ai-feature-no-platform-team.md         │  │
│  │                                                                 │  │
│  │                      [Mark as Published]                       │  │
│  └─────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

### 5.2 "Generate Publish Files" — What It Does

Calls `POST /api/admin/publish/generate` which sends a single Claude (Sonnet 4.6, not Haiku — this needs quality) API call with:

**System prompt context:**
- BuildnScale's blog categories, voice, and style guidelines
- MDX frontmatter schema (reverse-engineered from existing posts in `content/blog/`)
- Author entry TypeScript interface (from `lib/authors.ts` or `data/authors.ts`)
- Word count targets (1200–2500 words)

**What Claude generates:**
1. `slug` — URL-safe, SEO-friendly, derived from title
2. Full MDX frontmatter block (title, slug, date = today, category, author slug, readTime estimate, excerpt, image path)
3. `lib/authors.ts` entry object (TypeScript, ready to copy-paste)
4. 3-word Unsplash cover image search query
5. Light editorial pass on the article body — fixing markdown formatting, removing self-promotional language, ensuring code blocks are properly fenced, NOT rewriting the author's voice
6. Estimated `readTime` (word count ÷ 200, rounded up, formatted as "X min read")

### 5.3 "Mark as Published" Button

Calls `PATCH /api/admin/inbox/status` to set the linked submission's status to `published`. Updates the inbox list accordingly.

---

## 6. API Routes — Detailed Contracts

### `POST /api/admin/inbox/fetch`

**Auth:** Requires valid NextAuth session with `session.user.email === process.env.ADMIN_EMAIL`

**Flow:**
```
1. Exchange GOOGLE_REFRESH_TOKEN for access_token (Google OAuth2 token endpoint)
2. Call Gmail MCP list_messages with:
   - query: "to:hello@buildnscale.dev"
   - includeSpamTrash: true
   - maxResults: 200
3. For each messageId not in DB:
   a. Call Gmail MCP get_message(messageId, format: "full")
   b. Extract: subject, from, date, body (prefer text/plain, fallback text/html stripped)
   c. Determine tab from labelIds: INBOX=primary, CATEGORY_PROMOTIONS=promotions, SPAM=spam
4. Batch classify via Claude Haiku (see prompt below)
5. Prisma createMany() with skipDuplicates: true
6. Return { fetched: N, new: M }
```

**Claude Classification Prompt (Haiku, batch):**

```
You are an editorial assistant for BuildnScale (buildnscale.dev), a developer productivity platform.
Classify each email and return a JSON array.

For each email, return:
{
  "index": <number>,
  "type": "article_pitch" | "affiliate" | "paid_collab" | "other",
  "aiScore": <0-100, only for article_pitch, else 0>,
  "aiVerdict": "accept" | "request_draft" | "decline" | "review",
  "aiSummary": "<2-3 sentence summary of what they want>",
  "aiNotes": "<any red flags, or null>",
  "aiDraftReply": "<complete reply email body, professional, matches BuildnScale tone>"
}

Scoring rubric for article_pitch:
- 80-100: Real production experience, specific technical details, no self-promo, matches our categories
- 60-79: Good topic, some experience signal, minor concerns
- 40-59: Vague pitch, could be good with more info — suggest requesting draft
- 0-39: Thin pitch, promotional, off-topic

BuildnScale article categories: Agentic AI, Developer Workflow, Freelancing, Tools & Infra, Build Logs

Draft reply tone: direct, respectful, no filler phrases like "I hope this finds you well."
For accepts: express genuine interest, ask for full draft as Google Doc or Markdown.
For affiliates/paid_collab: polite decline unless offer is unusually relevant to our developer audience.
For decline: be specific about why, offer to keep them in mind.

EMAILS TO CLASSIFY:
${emails.map((e, i) => `[${i}] Subject: ${e.subject}\nFrom: ${e.senderName} <${e.senderEmail}>\n\n${e.bodyText.slice(0, 1500)}`).join('\n\n---\n\n')}

Return ONLY valid JSON array. No markdown, no preamble.
```

---

### `POST /api/admin/inbox/reply`

**Body:** `{ submissionId: string, replyBody: string }`

**Flow:**
1. Fetch submission from DB (gets threadId + gmailMessageId)
2. Exchange refresh token → access token
3. Call Gmail MCP `send_message` with:
   - `threadId`: the original thread (keeps as a reply, not new email)
   - `to`: senderEmail
   - `subject`: "Re: " + original subject
   - `body`: replyBody
4. Set `submission.replySent = true` in DB
5. Return `{ success: true }`

---

### `PATCH /api/admin/inbox/status`

**Body:** `{ submissionId: string, status: string, humanNotes?: string }`

Simple Prisma update. Returns updated submission.

---

### `POST /api/admin/publish/generate`

**Body:**
```typescript
{
  submissionId?: string        // optional — pre-fills from submission data
  articleDraft: string         // full article body
  authorBio: string            // raw bio text from their email
  authorName: string
  authorTitle: string
  authorWebsite?: string
  authorLinkedin?: string
  authorGithub?: string
}
```

**Model:** resolved at runtime from `AI_PROVIDER` env var — Sonnet 4.6 on Anthropic, `nvidia/nemotron-3-ultra-550b-a55b:free` on OpenRouter (see Section 5a)

**Returns:**
```typescript
{
  mdxFrontmatter: string       // complete --- block
  authorEntry: string          // TypeScript object literal
  slug: string                 // the derived slug
  coverImageQuery: string      // 3-word Unsplash query
  editedBody: string           // lightly edited article MDX
  readTime: string             // "X min read"
  filePath: string             // content/blog/[slug].md
}
```

---

## 5a. Multi-Provider AI Architecture

### 5a.1 Design Principle

`lib/claude-editorial.ts` is provider-agnostic. It reads `process.env.AI_PROVIDER` at runtime and routes all AI calls through the correct client. The rest of the codebase (API routes, UI pages) never references a specific AI provider — they always call `classifyEmails()` or `generatePublishFiles()` and get back the same typed output regardless of which provider is active.

### 5a.2 Provider Configuration Table

| `AI_PROVIDER` | Key needed | Classification model | Generation model | Cost |
|---|---|---|---|---|
| `openrouter` | `OPENROUTER_API_KEY` | `nvidia/nemotron-3-ultra-550b-a55b:free` | `nvidia/nemotron-3-ultra-550b-a55b:free` | $0 (free tier) |
| `anthropic` | `ANTHROPIC_API_KEY` | `claude-haiku-4-5` | `claude-sonnet-4-6` | ~$0.20/month |

> **Free tier note:** OpenRouter free models have rate limits (typically ~10 req/min, ~200 req/day per model). For the batch classification flow this is fine — you're not running this in real-time. If a 429 is returned, the fetch route retries once after a 2-second delay per batch.

> **Model fallback:** If `AI_PROVIDER` is unset or invalid, default to `"openrouter"` so the system works out of the box without any paid key.

### 5a.3 `lib/claude-editorial.ts` — Implementation Pattern

The implemented file keeps one `getProviderConfig()` factory that returns a provider, base URL, model names and headers. OpenRouter is called through its OpenAI-compatible `/chat/completions` endpoint, while Anthropic is called through its native `/v1/messages` endpoint (with the `anthropic-version` header); both use plain `fetch`, so no SDK is required. Classification requests are chunked (6 emails per request) and OpenRouter reasoning is disabled for classification so the full output budget goes to the JSON result. The free models below replaced the Gemini endpoints named in the original draft after OpenRouter retired them; override them with `OPENROUTER_CLASSIFY_MODEL` / `OPENROUTER_GENERATE_MODEL` when they change again.

**Recommended: use plain `fetch`** (no extra package) since both APIs accept the same JSON shape:

```typescript
// lib/claude-editorial.ts

type Provider = "openrouter" | "anthropic"

interface ProviderConfig {
  baseUrl: string
  apiKey: string
  classifyModel: string
  generateModel: string
  headers: Record<string, string>
}

function getProviderConfig(): ProviderConfig {
  const provider = (process.env.AI_PROVIDER ?? "openrouter") as Provider

  if (provider === "anthropic") {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set")
    return {
      baseUrl: "https://api.anthropic.com/v1",
      apiKey: process.env.ANTHROPIC_API_KEY,
      classifyModel: "claude-haiku-4-5",
      generateModel: "claude-sonnet-4-6",
      headers: {
        "anthropic-version": "2023-06-01",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "Content-Type": "application/json",
      },
    }
  }

  // Default: openrouter
  if (!process.env.OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY is not set")
  return {
    baseUrl: "https://openrouter.ai/api/v1",
    apiKey: process.env.OPENROUTER_API_KEY,
    classifyModel: process.env.OPENROUTER_CLASSIFY_MODEL || "nvidia/nemotron-3-ultra-550b-a55b:free",
    generateModel: process.env.OPENROUTER_GENERATE_MODEL || "nvidia/nemotron-3-ultra-550b-a55b:free",
    headers: {
      "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "HTTP-Referer": "https://buildnscale.dev",   // OpenRouter asks for this
      "X-Title": "BuildnScale Editorial Admin",
      "Content-Type": "application/json",
    },
  }
}

async function callAI(config: ProviderConfig, model: string, messages: {role: string, content: string}[], maxTokens = 2000): Promise<string> {
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: config.headers,
    body: JSON.stringify({ model, messages, max_tokens: maxTokens }),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`AI API error ${res.status}: ${err}`)
  }

  const data = await res.json()
  return data.choices[0].message.content as string
}
```

`classifyEmails()` and `generatePublishFiles()` both call `callAI()` with the appropriate model from `getProviderConfig()`. The prompts themselves are identical regardless of provider.

### 5a.4 Switching Providers (Zero Code Change)

```bash
# Start with OpenRouter (free)
AI_PROVIDER="openrouter"
OPENROUTER_API_KEY="sk-or-..."

# When ready to switch to Anthropic
AI_PROVIDER="anthropic"
ANTHROPIC_API_KEY="sk-ant-..."
```

Change the env var in Vercel → redeploy → done. No file changes.

---

## 7. Auth Guard

### 7.1 Verified Auth Architecture (from repo audit)

The following facts are confirmed from the actual repository. OpenCode must not contradict or replace any of this:

| Fact | Detail |
|---|---|
| Auth library | NextAuth.js v4 (`next-auth@4.24.14`) |
| Adapter | `PrismaAdapter` |
| Providers | `GoogleProvider` + `CredentialsProvider` (email/password) |
| Session strategy | `JWT` |
| JWT callback | Adds `token.id = user.id` |
| Session callback | Adds `session.user.id = token.id` — standard `email`, `name`, `image` preserved by NextAuth automatically |
| `session.user.email` | Available — confirmed via `CredentialsProvider` returning `email`, `GoogleProvider` populating it, and `types/next-auth.d.ts` declaring `email?: string \| null` |
| Existing route protection | `proxy.ts` uses `getToken()` to guard `/dashboard/:path*`; API routes use `getServerSession(authOptions)` + check `session?.user?.id` |
| `requireAdmin()` | **Does not exist yet — must be created** |
| `isAdmin` / `role` field | **Does not exist in Prisma User model — must NOT be added** |
| Admin email allowlist | **Does not exist in `.env` yet — must be added** |

### 7.2 Admin Authorization Policy

This system uses an **email allowlist** pattern — the simplest and most appropriate approach for a single-owner tool. No RBAC, no role fields, no DB changes to the `User` model.

**How it works:** A session is admin if and only if `session.user.email === process.env.ADMIN_EMAIL`. The env var is the single source of truth.

### 7.3 `requireAdmin()` — Server Pages

```typescript
// lib/admin-auth.ts
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"   // existing export — do not modify
import { redirect } from "next/navigation"

export async function requireAdmin() {
  const session = await getServerSession(authOptions)
  
  // Not authenticated at all
  if (!session?.user?.id) {
    redirect("/sign-in")     // matches existing sign-in route
  }
  
  // Authenticated but not the admin email
  if (session.user?.email !== process.env.ADMIN_EMAIL) {
    redirect("/")            // silent — don't reveal /admin/ exists
  }
  
  return session
}
```

### 7.4 `requireAdminApi()` — API Routes

```typescript
// lib/admin-auth.ts (add below requireAdmin)
import { NextResponse } from "next/server"

export async function requireAdminApi() {
  const session = await getServerSession(authOptions)
  
  if (!session?.user?.id) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }), session: null }
  }
  
  if (session.user?.email !== process.env.ADMIN_EMAIL) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }), session: null }
  }
  
  return { error: null, session }
}
```

Usage in every API route — mirrors the existing pattern in `app/api/sync/route.ts`:

```typescript
// app/api/admin/inbox/fetch/route.ts
export async function POST(req: Request) {
  const { error, session } = await requireAdminApi()
  if (error) return error
  
  // ... rest of handler
}
```

### 7.5 Applied In

| Location | Method | Behaviour on failure |
|---|---|---|
| `app/admin/layout.tsx` | `requireAdmin()` | Redirect to `/sign-in` (unauthenticated) or `/` (wrong user) |
| All `app/api/admin/*/route.ts` | `requireAdminApi()` | Returns `401` or `403` JSON |

### 7.6 `.env` Addition

```bash
# Admin authorization — email allowlist
# Only this exact email address gets access to /admin/ routes
ADMIN_EMAIL="hello@buildnscale.dev"
```

Add to both `.env` and `.env.example` (with placeholder comment in example).

---

## 8. Gmail OAuth Setup (One-Time, ~10 minutes)

> This is a one-time setup. After this, the system runs autonomously.

**Steps:**

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create project or use existing → Enable **Gmail API**
3. Create OAuth2 credentials → Desktop app type → Download JSON
4. Use Google OAuth2 Playground (`https://developers.google.com/oauthplayground`):
   - Settings → Use your own credentials → paste Client ID + Secret
   - Authorize scope: `https://www.googleapis.com/auth/gmail.readonly` + `https://www.googleapis.com/auth/gmail.send`
   - Exchange auth code for tokens
   - Copy the **refresh token** → paste into `.env` as `GOOGLE_REFRESH_TOKEN`
5. Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` to Vercel environment variables

**Alternatively (simpler):** Use the bundled one-time helper:

```bash
npm run gmail:token    # browser OAuth flow; writes GOOGLE_REFRESH_TOKEN to .env
npm run gmail:check    # verifies the token without reading the inbox
```

This is safer than the playground. **Refresh-token lifetime:** if the OAuth
consent screen is in "Testing" mode, Google expires external refresh tokens
after 7 days (`invalid_grant: Token has been expired or revoked`). Publish the
app, or use an Internal app on Workspace, to get long-lived tokens; otherwise
re-run `npm run gmail:token` weekly.

---

## 9. File Structure — New Files to Create

```
app/
├── admin/
│   ├── layout.tsx
│   ├── page.tsx
│   ├── inbox/
│   │   └── page.tsx
│   └── publish/
│       └── page.tsx
│
app/api/
└── admin/
    ├── inbox/
    │   ├── fetch/route.ts
    │   ├── reply/route.ts
    │   └── status/route.ts
    └── publish/
        └── generate/route.ts

lib/
├── admin-auth.ts              # requireAdmin() helper
├── gmail-mcp.ts               # Gmail MCP client wrapper (token refresh + API calls)
└── claude-editorial.ts        # Anthropic API calls (classify + generate)

types/
└── editorial.ts               # TypeScript types: Submission, ClassificationResult, PublishOutput

prisma/
└── schema.prisma              # Add Submission model (see Section 3.2)

scripts/
├── get-gmail-token.mjs        # One-time OAuth token helper (writes .env)
└── check-gmail-token.mjs      # Verifies the stored refresh token
```

---

## 10. UI Design Guidelines

Match the existing BuildnScale design system:
- **Font:** Space Grotesk (headings), IBM Plex Mono (code blocks), system-ui (body)
- **Colors:** Existing Tailwind config — use existing CSS variables, not hardcoded values
- **Dark mode:** Admin respects the site's existing dark/light toggle
- **No new UI libraries** — use existing Tailwind utility classes only
- **Badge colors:** 
  - `article_pitch`: blue
  - `affiliate`: yellow  
  - `paid_collab`: purple
  - `other`: gray
  - Score 80+: green · 60-79: yellow · <60: red
  - Status `pending`: gray · `accepted`: green · `declined`: red · `published`: blue · `ignored`: muted

---

## 11. What Is NOT In Scope (Explicit Exclusions)

- No contributor-facing portal (contributors email you, that's it)
- No automatic publishing to GitHub (you still manually create MDX + push — the tool generates the content, you do the git push)
- No email forwarding or webhook listeners (you trigger fetch manually with the button)
- No multi-user admin (just you)
- No rich text editor for articles (copy-paste MDX output into VS Code)

---

## 12. Package Dependencies

New packages needed (add to `package.json`):

```json
"googleapis": "^140.0.0"
```

**No Anthropic or OpenAI SDK needed.** `lib/claude-editorial.ts` uses plain `fetch` against the OpenAI-compatible REST endpoint that both OpenRouter and Anthropic expose. This keeps the dependency footprint minimal and makes provider-switching trivial.

No additional UI packages. Everything else already exists in the repo.

---

## 13. Cost Estimate

### OpenRouter (start here — free)

| Operation | Model | Cost |
|---|---|---|
| Classify emails | `nvidia/nemotron-3-ultra-550b-a55b:free` | $0 |
| Generate publish files | `nvidia/nemotron-3-ultra-550b-a55b:free` | $0 |
| **Total monthly** | | **$0** |

> Free models on OpenRouter have daily request limits. At your volume (40 pitches/month, ~4 posts/month) you will never hit them.

### Anthropic (switch when ready)

| Operation | Model | Tokens/call | Cost/call | 40 pitches/month |
|---|---|---|---|---|
| Classify batch (20 emails) | `claude-haiku-4-5` | ~15K in, ~3K out | ~$0.014 | ~$0.03 |
| Generate publish files | `claude-sonnet-4-6` | ~8K in, ~2K out | ~$0.034 | ~$0.14 |
| **Total monthly** | | | | **< $0.20** |

---

## 14. Success Criteria

- [ ] `/admin/inbox` loads with all fetched + classified submissions
- [ ] "Fetch New Emails" pulls from Primary + Promotions + Spam, deduplicates correctly
- [ ] Each email shows correct type badge, AI summary, and drafted reply
- [ ] Sending a reply via the UI lands as a Gmail reply in the correct thread
- [ ] Clicking a decision button updates status instantly (optimistic UI)
- [ ] `/admin/publish` generates valid MDX frontmatter matching existing post schema
- [ ] `/admin/publish` generates a valid TypeScript author entry object
- [ ] All admin routes return 401/redirect for non-admin sessions
- [ ] No `/admin/` link visible in public site navigation
