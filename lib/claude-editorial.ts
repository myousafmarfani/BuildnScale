import { setDefaultResultOrder } from "node:dns"
import type {
  AIVerdict,
  ClassificationResult,
  EmailType,
  PublishInput,
  PublishOutput,
  RawEmail,
} from "@/types/editorial"

// Local/container networks often advertise IPv6 without a working route.
// Prefer IPv4 so provider calls fail over cleanly instead of timing out.
setDefaultResultOrder("ipv4first")

type Provider = "openrouter" | "anthropic"

interface ProviderConfig {
  provider: Provider
  baseUrl: string
  apiKey: string
  classifyModel: string
  generateModel: string
  headers: Record<string, string>
}

interface ChatMessage {
  role: "system" | "user" | "assistant"
  content: string
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null
    }
  }>
}

class AIRequestError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = "AIRequestError"
    this.status = status
  }
}

/**
 * Resolve provider configuration at runtime. Unknown or missing values fall
 * back to OpenRouter so the tool works without a paid key.
 */
export function getProviderConfig(): ProviderConfig {
  const configured = process.env.AI_PROVIDER?.toLowerCase()
  const provider: Provider = configured === "anthropic" ? "anthropic" : "openrouter"

  if (provider === "anthropic") {
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set")

    return {
      provider,
      baseUrl: "https://api.anthropic.com/v1",
      apiKey,
      classifyModel:
        process.env.ANTHROPIC_CLASSIFY_MODEL || "claude-haiku-4-5",
      generateModel:
        process.env.ANTHROPIC_GENERATE_MODEL || "claude-sonnet-4-6",
      headers: {
        "anthropic-version": "2023-06-01",
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
    }
  }

  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set")

  return {
    provider,
    baseUrl: "https://openrouter.ai/api/v1",
    apiKey,
    // OpenRouter retires free models regularly. Override these in env without
    // a code change when the defaults are no longer served.
    classifyModel:
      process.env.OPENROUTER_CLASSIFY_MODEL ||
      "nvidia/nemotron-3-ultra-550b-a55b:free",
    generateModel:
      process.env.OPENROUTER_GENERATE_MODEL ||
      "nvidia/nemotron-3-ultra-550b-a55b:free",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": "https://buildnscale.dev",
      "X-Title": "BuildnScale Editorial Admin",
      "Content-Type": "application/json",
    },
  }
}

interface AnthropicMessageResponse {
  content?: Array<{
    type?: string
    text?: string
  }>
}

/**
 * Single provider call. OpenRouter exposes an OpenAI-compatible
 * chat-completions API; Anthropic uses its native Messages API. The rest of
 * the app only sees the generated text, so switching providers needs no code
 * changes.
 */
export async function callAI(
  config: ProviderConfig,
  model: string,
  messages: ChatMessage[],
  maxTokens = 2000,
  options: { timeoutMs?: number; disableReasoning?: boolean } = {}
): Promise<string> {
  const isAnthropic = config.provider === "anthropic"
  const timeoutMs = options.timeoutMs ?? 180_000

  const payload: Record<string, unknown> = isAnthropic
    ? { model, max_tokens: maxTokens, messages }
    : { model, messages, max_tokens: maxTokens }

  // OpenRouter reasoning models can spend the whole token budget on hidden
  // reasoning and return empty content. Classification does not need it.
  if (!isAnthropic && options.disableReasoning) {
    payload.reasoning = { enabled: false }
  }

  const res = await fetch(
    `${config.baseUrl}${isAnthropic ? "/messages" : "/chat/completions"}`,
    {
      method: "POST",
      headers: config.headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    }
  )

  if (!res.ok) {
    const detail = await res.text().catch(() => "")
    throw new AIRequestError(
      res.status,
      `AI API error ${res.status}: ${detail.slice(0, 500)}`
    )
  }

  if (isAnthropic) {
    const data = (await res.json()) as AnthropicMessageResponse
    const content = (data.content ?? [])
      .map((block) => block.text ?? "")
      .join("")

    if (content.trim() === "") {
      throw new Error("AI API returned an empty response")
    }

    return content
  }

  const data = (await res.json()) as ChatCompletionResponse
  const content = data.choices?.[0]?.message?.content

  if (typeof content !== "string" || content.trim() === "") {
    throw new Error("AI API returned an empty response")
  }

  return content
}

function isTransientNetworkError(error: unknown): boolean {
  const codes = new Set([
    "ETIMEDOUT",
    "ECONNRESET",
    "ECONNREFUSED",
    "ENETUNREACH",
    "EHOSTUNREACH",
    "EAI_AGAIN",
    "UND_ERR_CONNECT_TIMEOUT",
    "UND_ERR_SOCKET",
  ])

  const hasCode = (value: unknown): boolean => {
    if (!value || typeof value !== "object") return false
    const candidate = value as {
      code?: string
      cause?: unknown
      errors?: unknown[]
    }
    if (candidate.code && codes.has(candidate.code)) return true
    if (Array.isArray(candidate.errors) && candidate.errors.some(hasCode)) {
      return true
    }
    return hasCode(candidate.cause)
  }

  return (
    (error instanceof Error && /fetch failed|network/i.test(error.message)) ||
    hasCode(error)
  )
}

async function callWithRetry(
  config: ProviderConfig,
  model: string,
  messages: ChatMessage[],
  maxTokens: number,
  options: { disableReasoning?: boolean; timeoutMs?: number } = {}
): Promise<string> {
  const maxAttempts = 4

  for (let attempt = 1; ; attempt++) {
    try {
      return await callAI(config, model, messages, maxTokens, options)
    } catch (error) {
      const status = error instanceof AIRequestError ? error.status : 0
      const retryable =
        status === 429 ||
        status === 408 ||
        (status >= 500 && status < 600) ||
        (error instanceof Error && error.name === "TimeoutError") ||
        isTransientNetworkError(error)

      if (attempt >= maxAttempts || !retryable) throw error

      const delay = Math.min(15_000, 2000 * 2 ** (attempt - 1))
      console.warn(
        `AI request failed (attempt ${attempt}/${maxAttempts}), retrying in ${delay}ms:`,
        error instanceof Error ? error.message.slice(0, 160) : error
      )
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
}

function stripOuterFence(text: string): string {
  const trimmed = text.trim()
  const fenced = trimmed.match(/^```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)\n```\s*$/)
  return fenced ? fenced[1].trim() : trimmed
}

/**
 * Find the index of the delimiter that closes the value opened at `start`,
 * ignoring braces/brackets that appear inside JSON strings.
 */
function findBalancedEnd(text: string, start: number): number {
  const opener = text[start]
  const closer = opener === "[" ? "]" : "}"
  let depth = 0
  let inString = false
  let escaped = false

  for (let i = start; i < text.length; i++) {
    const char = text[i]

    if (inString) {
      if (escaped) escaped = false
      else if (char === "\\") escaped = true
      else if (char === '"') inString = false
      continue
    }

    if (char === '"') inString = true
    else if (char === opener) depth++
    else if (char === closer) {
      depth--
      if (depth === 0) return i
    }
  }

  return -1
}

/** Recover complete objects from a response that was cut off mid-array. */
function salvageObjects(text: string): unknown[] {
  const values: unknown[] = []
  let cursor = 0

  while (cursor < text.length) {
    const start = text.indexOf("{", cursor)
    if (start === -1) break

    const end = findBalancedEnd(text, start)
    if (end === -1) break

    try {
      values.push(JSON.parse(text.slice(start, end + 1)))
    } catch {
      // Skip a malformed object and keep scanning.
    }
    cursor = end + 1
  }

  return values
}

function extractJson(text: string): unknown {
  const cleaned = stripOuterFence(text)

  try {
    return JSON.parse(cleaned)
  } catch {
    // Fall through to delimiter scanning below.
  }

  const start = cleaned.search(/[[{]/)
  if (start === -1) {
    throw new Error("AI response did not contain valid JSON")
  }

  const end = findBalancedEnd(cleaned, start)
  if (end !== -1) {
    try {
      return JSON.parse(cleaned.slice(start, end + 1))
    } catch {
      // Fall through to salvaging objects.
    }
  }

  const salvaged = salvageObjects(cleaned.slice(start))
  if (salvaged.length > 0) return salvaged

  throw new Error("AI response did not contain valid JSON")
}

function normalizeFrontmatter(value: string, minutes: number): string {
  let text = stripOuterFence(value)
  if (!text) return ""

  if (!text.startsWith("---")) text = `---\n${text}`
  if (!text.endsWith("---")) text = `${text}\n---`
  if (/^readTime:/m.test(text)) {
    text = text.replace(/^readTime:.*$/m, `readTime: ${minutes}`)
  }

  return text
}

const EMAIL_TYPES: EmailType[] = [
  "article_pitch",
  "affiliate",
  "paid_collab",
  "other",
]

const AI_VERDICTS: AIVerdict[] = [
  "accept",
  "request_draft",
  "decline",
  "review",
]

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback
}

function asEmailType(value: unknown): EmailType {
  return EMAIL_TYPES.includes(value as EmailType) ? (value as EmailType) : "other"
}

function asVerdict(value: unknown): AIVerdict {
  return AI_VERDICTS.includes(value as AIVerdict)
    ? (value as AIVerdict)
    : "review"
}

function asScore(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.max(0, Math.min(100, Math.round(num)))
}

function normalizeClassification(
  value: unknown,
  index: number
): ClassificationResult {
  const item =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {}

  const type = asEmailType(item.type)
  const notes = asString(item.aiNotes).trim()

  return {
    index,
    type,
    aiScore: type === "article_pitch" ? asScore(item.aiScore) : 0,
    aiVerdict: asVerdict(item.aiVerdict),
    aiSummary: asString(item.aiSummary, "Classification unavailable."),
    aiNotes: notes === "" || notes.toLowerCase() === "null" ? null : notes,
    aiDraftReply: asString(item.aiDraftReply),
  }
}

const CLASSIFY_CHUNK_SIZE = 6
// Draft replies are long, so allow generous output headroom per email.
const CLASSIFY_TOKENS_PER_EMAIL = 700

function fallbackClassification(
  index: number,
  reason: string
): ClassificationResult {
  return {
    index,
    type: "other",
    aiScore: 0,
    aiVerdict: "review",
    aiSummary: reason,
    aiNotes: "Classified manually — review the original message.",
    aiDraftReply: "",
  }
}

function buildClassifyPrompt(emails: RawEmail[], offset: number): string {
  return `You are an editorial assistant for BuildnScale (buildnscale.dev), a developer productivity platform.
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
${emails
  .map(
    (email, index) =>
      `[${offset + index}] Subject: ${email.subject}\nFrom: ${email.senderName} <${email.senderEmail}>\n\n${email.bodyText.slice(0, 1500)}`
  )
  .join("\n\n---\n\n")}

Return ONLY valid JSON array. No markdown, no preamble.`
}

async function classifyChunk(
  config: ProviderConfig,
  emails: RawEmail[],
  offset: number
): Promise<ClassificationResult[]> {
  let response: string

  try {
    response = await callWithRetry(
      config,
      config.classifyModel,
      [{ role: "user", content: buildClassifyPrompt(emails, offset) }],
      Math.min(8000, 600 + emails.length * CLASSIFY_TOKENS_PER_EMAIL),
      { disableReasoning: true, timeoutMs: 120_000 }
    )
  } catch (error) {
    // Provider outage or bad model config: keep the emails so the editor can
    // triage them manually instead of losing the whole fetch.
    console.error(
      `AI classification request failed for emails at ${offset}:`,
      error
    )
    return emails.map((_, index) =>
      fallbackClassification(
        offset + index,
        "AI classification unavailable because the provider request failed."
      )
    )
  }

  try {
    const parsed = extractJson(response)
    if (!Array.isArray(parsed)) {
      throw new Error("AI classification response was not an array")
    }

    if (parsed.length !== emails.length) {
      throw new Error(
        `AI returned ${parsed.length} classifications for ${emails.length} emails`
      )
    }

    const byIndex = new Map<number, unknown>()
    parsed.forEach((item, position) => {
      const candidate =
        item && typeof item === "object"
          ? (item as Record<string, unknown>).index
          : undefined
      const index =
        typeof candidate === "number" && Number.isInteger(candidate)
          ? candidate
          : position
      byIndex.set(index, item)
    })

    // Accept either absolute indices (offset…) or chunk-local indices (0…).
    // Anything else risks attaching the wrong analysis to an email.
    const keys = [...byIndex.keys()]
    const usesGlobal = keys.every(
      (key) => key >= offset && key < offset + emails.length
    )
    const usesLocal = keys.every(
      (key) => key >= 0 && key < emails.length && !byIndex.has(key + offset)
    )

    if (!usesGlobal && !usesLocal) {
      throw new Error("AI returned out-of-range classification indices")
    }

    const pick = (index: number) =>
      usesGlobal ? byIndex.get(offset + index) : byIndex.get(index)

    return emails.map((_, index) => {
      const value = pick(index)
      if (value === undefined) {
        throw new Error(`AI omitted classification for email ${offset + index}`)
      }
      return normalizeClassification(value, offset + index)
    })
  } catch (error) {
    console.error(
      `AI classification response could not be parsed for emails at ${offset}:`,
      error
    )

    // A truncated response usually means the chunk was too large. Split it and
    // retry before giving up on individual emails.
    if (emails.length > 1) {
      const middle = Math.ceil(emails.length / 2)
      const left = await classifyChunk(config, emails.slice(0, middle), offset)
      const right = await classifyChunk(
        config,
        emails.slice(middle),
        offset + middle
      )
      return [...left, ...right]
    }

    return [
      fallbackClassification(
        offset,
        "AI classification response was malformed for this email."
      ),
    ]
  }
}

/**
 * Classify a batch of emails. The provider prompt is identical for both
 * providers; only the model configured in getProviderConfig() changes.
 * Requests are chunked so draft replies stay within the output token budget.
 */
export async function classifyEmails(
  emails: RawEmail[]
): Promise<ClassificationResult[]> {
  if (emails.length === 0) return []

  const config = getProviderConfig()
  const results: ClassificationResult[] = []

  for (let start = 0; start < emails.length; start += CLASSIFY_CHUNK_SIZE) {
    const chunk = emails.slice(start, start + CLASSIFY_CHUNK_SIZE)
    const classified = await classifyChunk(config, chunk, start)
    results.push(...classified)
  }

  return results
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
}

function escapeYaml(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
}

function quote(value: string): string {
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`
}

/**
 * Generate publish-ready MDX frontmatter, an author entry, a cover-image query
 * and a lightly edited body from a draft.
 */
export async function generatePublishFiles(
  input: PublishInput
): Promise<PublishOutput> {
  const config = getProviderConfig()
  const today = new Date().toISOString().slice(0, 10)
  const authorSlug = input.authorSlug?.trim() || slugify(input.authorName)

  const prompt = `You are the editor of BuildnScale (buildnscale.dev), a developer productivity blog.
Prepare publish-ready files for this guest article.

BuildnScale voice: direct, practical, specific. No hype, no filler, no self-promotion.
Categories used on the blog: Productivity, Freelancing, Tools, Agentic AI, Developer Workflow, Tools & Infra, Build Logs.
Target length: 1200-2500 words.

The existing posts are Markdown files in content/blog/. Frontmatter is exactly this shape:
---
title: "Freelance Hourly Rate Calculator: Set Your 2026 Rate"
category: "Freelancing"
date: "2026-06-22"
lastmod: "2026-06-22"
author: muhammad-yousaf
readTime: 9
excerpt: "One or two sentences, 140-160 characters."
---

Important frontmatter rules:
- readTime is an integer number of minutes (word count / 200, rounded up), not a string.
- author is the author slug, unquoted.
- Do not add slug, image, coverImage or tags fields. The repo schema does not use them.
- date must be "${today}". Include lastmod "${today}".
- Use double quotes around title, category, date, lastmod and excerpt.

The lib/authors.ts entry must match this TypeScript interface exactly:
export type Author = {
  slug: string
  name: string
  bio: string
  avatar: string
  role: string
  github?: string
  twitter?: string
  website?: string
}
Use 2-space indentation and a trailing comma so it can be pasted directly into the authors array.
Use avatar "/authors/${authorSlug}.avif" as the placeholder path.
If a LinkedIn URL is provided but the interface has no linkedin field, put it in website only when no website is supplied; otherwise omit it.

Editorial pass:
- Fix Markdown formatting, heading hierarchy, list spacing and fenced code blocks.
- Remove self-promotional or sales language while preserving the author's voice and technical claims.
- Do not invent facts, quotes, links or code.
- Return the article body only (no frontmatter, no surrounding code fence).

INPUT
Author name: ${input.authorName}
Author slug: ${authorSlug}
Author title/role: ${input.authorTitle}
Author bio: ${input.authorBio}
Author website: ${input.authorWebsite || "(none)"}
Author LinkedIn: ${input.authorLinkedin || "(none)"}
Author GitHub: ${input.authorGithub || "(none)"}

ARTICLE DRAFT
${input.articleDraft}

Return ONLY a JSON object with exactly these keys:
{
  "mdxFrontmatter": "complete frontmatter block starting and ending with ---",
  "authorEntry": "TypeScript object literal ready to paste into lib/authors.ts",
  "slug": "url-safe SEO slug derived from the article title",
  "coverImageQuery": "three-word Unsplash search query",
  "editedBody": "lightly edited Markdown article body",
  "readTime": "X min read"
}
No markdown fences around the JSON. No preamble.`

  const response = await callWithRetry(
    config,
    config.generateModel,
    [{ role: "user", content: prompt }],
    8000
  )

  const parsed = extractJson(response)
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("AI publish response was not an object")
  }

  const data = parsed as Record<string, unknown>
  const editedBody = stripOuterFence(
    asString(data.editedBody, input.articleDraft)
  ).trim()
  const slug = slugify(asString(data.slug) || asString(data.title) || "guest-post")

  const words = editedBody.split(/\s+/).filter(Boolean).length
  const minutes = Math.max(1, Math.ceil(words / 200))
  const readTime = `${minutes} min read`

  const generatedFrontmatter = asString(data.mdxFrontmatter).trim()
  const mdxFrontmatter = generatedFrontmatter
    ? normalizeFrontmatter(generatedFrontmatter, minutes)
    : `---\ntitle: "Untitled guest post"\ncategory: "Build Logs"\ndate: "${today}"\nlastmod: "${today}"\nauthor: ${authorSlug}\nreadTime: ${minutes}\nexcerpt: "${escapeYaml(
        input.authorBio.slice(0, 155)
      )}"\n---`

  const authorWebsite = input.authorWebsite || input.authorLinkedin

  const authorEntry =
    stripOuterFence(asString(data.authorEntry).trim()) ||
    `  {\n    slug: ${quote(authorSlug)},\n    name: ${quote(
      input.authorName
    )},\n    bio: ${quote(input.authorBio)},\n    avatar: '/authors/${authorSlug}.avif',\n    role: ${quote(
      input.authorTitle
    )},\n${input.authorGithub ? `    github: ${quote(input.authorGithub)},\n` : ""}${
      authorWebsite ? `    website: ${quote(authorWebsite)},\n` : ""
    }  },`

  return {
    mdxFrontmatter,
    authorEntry,
    slug,
    coverImageQuery: stripOuterFence(
      asString(data.coverImageQuery, "developer productivity workspace")
    ).trim(),
    editedBody,
    readTime,
    filePath: `content/blog/${slug}.md`,
  }
}
