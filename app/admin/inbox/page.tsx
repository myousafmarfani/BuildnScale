"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import type {
  AIVerdict,
  EmailType,
  GmailTab,
  Submission,
  SubmissionStatus,
} from "@/types/editorial"

const TYPE_META: Record<
  EmailType,
  { label: string; emoji: string; badge: string }
> = {
  article_pitch: {
    label: "Article Pitch",
    emoji: "📝",
    badge: "border-info/40 bg-info-subtle text-info",
  },
  affiliate: {
    label: "Affiliate Offer",
    emoji: "💰",
    badge: "border-amber/40 bg-amber-subtle text-amber",
  },
  paid_collab: {
    label: "Paid Collaboration",
    emoji: "🤝",
    badge:
      "border-[var(--habit-color-purple)] bg-raised text-[var(--habit-color-purple)]",
  },
  other: {
    label: "Other",
    emoji: "📌",
    badge: "border-border bg-raised text-muted",
  },
}

const STATUS_META: Record<SubmissionStatus, { label: string; badge: string }> = {
  pending: { label: "Pending", badge: "border-border bg-raised text-muted" },
  accepted: { label: "Accepted", badge: "border-teal/40 bg-teal-subtle text-teal" },
  declined: {
    label: "Declined",
    badge: "border-danger/40 bg-danger/10 text-danger",
  },
  request_draft: {
    label: "Request Draft",
    badge: "border-amber/40 bg-amber-subtle text-amber",
  },
  published: { label: "Published", badge: "border-info/40 bg-info-subtle text-info" },
  ignored: { label: "Ignored", badge: "border-border bg-bg text-tertiary" },
}

const VERDICT_LABEL: Record<AIVerdict, string> = {
  accept: "✅ ACCEPT",
  request_draft: "📋 REQUEST DRAFT",
  decline: "❌ DECLINE",
  review: "👀 NEEDS REVIEW",
}

const TYPE_FILTERS: Array<{ value: "all" | EmailType; label: string }> = [
  { value: "all", label: "All" },
  { value: "article_pitch", label: "📝 Pitch" },
  { value: "affiliate", label: "💰 Affiliate" },
  { value: "paid_collab", label: "🤝 Paid" },
  { value: "other", label: "📌 Other" },
]

const STATUS_FILTERS: Array<{
  value: "all" | SubmissionStatus
  label: string
}> = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "accepted", label: "Accepted" },
  { value: "request_draft", label: "Req. Draft" },
  { value: "declined", label: "Declined" },
  { value: "published", label: "Published" },
  { value: "ignored", label: "Ignored" },
]

const TAB_FILTERS: Array<{ value: "all" | GmailTab; label: string }> = [
  { value: "all", label: "All" },
  { value: "primary", label: "Primary" },
  { value: "promotions", label: "Promo" },
  { value: "spam", label: "Spam" },
]

interface ListResponse {
  submissions?: Submission[]
  error?: string
}

interface FetchResponse {
  fetched?: number
  new?: number
  saved?: number
  error?: string
}

interface StatusResponse {
  submission?: Submission
  error?: string
}

interface ReplyResponse {
  success?: boolean
  error?: string
}

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

function scoreClasses(score: number): string {
  if (score >= 80) return "border-teal/40 bg-teal-subtle text-teal"
  if (score >= 60) return "border-amber/40 bg-amber-subtle text-amber"
  return "border-danger/40 bg-danger/10 text-danger"
}

function TypeBadge({ type }: { type: EmailType }) {
  const meta = TYPE_META[type]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-medium ${meta.badge}`}
    >
      <span aria-hidden>{meta.emoji}</span>
      {meta.label}
    </span>
  )
}

function StatusBadge({ status }: { status: SubmissionStatus }) {
  const meta = STATUS_META[status]
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-medium ${meta.badge}`}
    >
      {meta.label}
    </span>
  )
}

function ScoreBadge({ score }: { score: number }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-2xs font-semibold ${scoreClasses(
        score
      )}`}
    >
      {score}
    </span>
  )
}

function FilterGroup<T extends string>({
  title,
  options,
  value,
  onChange,
}: {
  title: string
  options: Array<{ value: T; label: string }>
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="mt-5 first:mt-0">
      <p className="workspace-nav-label">{title}</p>
      <div className="space-y-1">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={`flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
              value === option.value
                ? "bg-teal-subtle font-medium text-teal"
                : "text-muted hover:bg-raised hover:text-fg"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function InboxPage() {
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<"all" | EmailType>("all")
  const [statusFilter, setStatusFilter] = useState<"all" | SubmissionStatus>("all")
  const [tabFilter, setTabFilter] = useState<"all" | GmailTab>("all")
  const [loading, setLoading] = useState(true)
  const [fetching, setFetching] = useState(false)
  const [sending, setSending] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [showFullBody, setShowFullBody] = useState(false)
  const [replyBody, setReplyBody] = useState("")
  const [notice, setNotice] = useState<{
    tone: "info" | "success" | "error"
    text: string
  } | null>(null)

  const selected = submissions.find((item) => item.id === selectedId) ?? null

  function applySubmissions(next: Submission[]) {
    setSubmissions(next)
    setSelectedId((current) => {
      if (current && next.some((item) => item.id === current)) return current
      return next[0]?.id ?? null
    })
  }

  async function loadSubmissions() {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/inbox/fetch")
      const data = (await res.json()) as ListResponse
      if (!res.ok) throw new Error(data.error || "Failed to load submissions")
      applySubmissions(data.submissions ?? [])
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Failed to load submissions",
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadSubmissions()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const current = submissions.find((item) => item.id === selectedId)
    setReplyBody(current?.aiDraftReply ?? "")
    setShowFullBody(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  const filtered = useMemo(() => {
    return submissions.filter((item) => {
      if (typeFilter !== "all" && item.type !== typeFilter) return false
      if (statusFilter !== "all" && item.status !== statusFilter) return false
      if (tabFilter !== "all" && item.gmailTab !== tabFilter) return false
      return true
    })
  }, [submissions, typeFilter, statusFilter, tabFilter])

  async function handleFetch() {
    setFetching(true)
    setNotice({ tone: "info", text: "Finding new emails and classifying them…" })
    try {
      const res = await fetch("/api/admin/inbox/fetch", { method: "POST" })
      const data = (await res.json()) as FetchResponse
      if (!res.ok) throw new Error(data.error || "Failed to fetch emails")
      setNotice({
        tone: "success",
        text: `Checked ${data.fetched ?? 0} messages · ${data.saved ?? 0} new submissions saved`,
      })
      await loadSubmissions()
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Failed to fetch emails",
      })
    } finally {
      setFetching(false)
    }
  }

  async function handleSendReply() {
    if (!selected || !replyBody.trim()) return
    setSending(true)
    setNotice({ tone: "info", text: "Sending reply…" })
    try {
      const res = await fetch("/api/admin/inbox/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionId: selected.id,
          replyBody: replyBody.trim(),
        }),
      })
      const data = (await res.json()) as ReplyResponse
      if (!res.ok) throw new Error(data.error || "Failed to send reply")
      setSubmissions((rows) =>
        rows.map((row) =>
          row.id === selected.id ? { ...row, replySent: true } : row
        )
      )
      setNotice({ tone: "success", text: "Reply sent in the original Gmail thread." })
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Failed to send reply",
      })
    } finally {
      setSending(false)
    }
  }

  async function handleStatus(status: SubmissionStatus) {
    if (!selected) return
    const previous = submissions
    const id = selected.id
    setUpdating(true)
    setSubmissions((rows) =>
      rows.map((row) => (row.id === id ? { ...row, status } : row))
    )
    try {
      const res = await fetch("/api/admin/inbox/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId: id, status }),
      })
      const data = (await res.json()) as StatusResponse
      if (!res.ok || !data.submission) {
        throw new Error(data.error || "Failed to update status")
      }
      setSubmissions((rows) =>
        rows.map((row) => (row.id === id ? data.submission! : row))
      )
      setNotice({
        tone: "success",
        text: `Marked as ${STATUS_META[status].label.toLowerCase()}.`,
      })
    } catch (error) {
      setSubmissions(previous)
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Failed to update status",
      })
    } finally {
      setUpdating(false)
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-72px)] flex-col lg:h-[calc(100dvh-72px)] lg:min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3 sm:px-5">
        <div>
          <p className="eyebrow">Admin · Inbox Triage</p>
          <h1 className="mt-1 font-display text-lg font-semibold tracking-tight">
            Editorial inbox
          </h1>
        </div>
        <button
          type="button"
          onClick={handleFetch}
          disabled={fetching}
          className="btn-primary min-h-10 px-4 py-2 text-xs sm:text-sm"
        >
          {fetching ? "Fetching…" : "Fetch New Emails"}
        </button>
      </div>

      {notice && (
        <div
          className={`border-b px-4 py-2 text-xs sm:px-5 ${
            notice.tone === "error"
              ? "border-danger/40 bg-danger/10 text-danger"
              : notice.tone === "success"
                ? "border-teal/40 bg-teal-subtle text-teal"
                : "border-info/40 bg-info-subtle text-info"
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row lg:overflow-hidden">
        <aside className="w-full shrink-0 border-b border-border bg-surface p-4 lg:min-h-0 lg:w-[190px] lg:overflow-y-auto lg:border-b-0 lg:border-r">
          <FilterGroup
            title="Type"
            options={TYPE_FILTERS}
            value={typeFilter}
            onChange={setTypeFilter}
          />
          <FilterGroup
            title="Status"
            options={STATUS_FILTERS}
            value={statusFilter}
            onChange={setStatusFilter}
          />
          <FilterGroup
            title="Tab"
            options={TAB_FILTERS}
            value={tabFilter}
            onChange={setTabFilter}
          />
        </aside>

        <section className="w-full shrink-0 border-b border-border bg-bg lg:min-h-0 lg:w-[350px] lg:overflow-y-auto lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="font-mono text-2xs uppercase tracking-wider text-tertiary">
              {filtered.length} email{filtered.length === 1 ? "" : "s"}
            </p>
            {loading && <span className="text-2xs text-tertiary">Loading…</span>}
          </div>

          {!loading && filtered.length === 0 && (
            <div className="px-4 py-10 text-center">
              <p className="text-sm text-muted">No emails match these filters.</p>
              <p className="mt-2 text-xs text-tertiary">
                Fetch new emails or loosen the filters.
              </p>
            </div>
          )}

          <ul>
            {filtered.map((item) => {
              const isSelected = item.id === selectedId
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full border-b border-border px-4 py-3 text-left transition-colors hover:bg-raised ${
                      isSelected ? "bg-teal-subtle" : "bg-bg"
                    } ${item.status !== "pending" ? "opacity-60" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <TypeBadge type={item.type} />
                      {item.type === "article_pitch" && (
                        <ScoreBadge score={item.aiScore} />
                      )}
                    </div>
                    <p className="mt-2 truncate text-xs font-medium text-fg">
                      {item.senderName}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted">
                      {item.subject}
                    </p>
                    <div className="mt-2 flex items-center gap-2 text-2xs text-tertiary">
                      <span>{formatDate(item.receivedAt)}</span>
                      <span aria-hidden>·</span>
                      <span className="rounded border border-border px-1.5 py-0.5 font-mono">
                        {item.gmailTab}
                      </span>
                      <StatusBadge status={item.status} />
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="min-w-0 flex-1 bg-bg lg:min-h-0 lg:overflow-y-auto">
          {!selected ? (
            <div className="flex h-full min-h-[280px] items-center justify-center p-6 text-center">
              <div>
                <p className="font-display text-lg text-fg">Select an email</p>
                <p className="mt-2 text-sm text-muted">
                  AI summaries, draft replies, and decisions appear here.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-5 p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <TypeBadge type={selected.type} />
                <StatusBadge status={selected.status} />
                {selected.type === "article_pitch" && (
                  <ScoreBadge score={selected.aiScore} />
                )}
                {selected.replySent && (
                  <span className="rounded-full border border-teal/40 bg-teal-subtle px-2 py-0.5 text-2xs font-medium text-teal">
                    Reply sent
                  </span>
                )}
              </div>

              <div>
                <h2 className="font-display text-xl font-semibold leading-snug tracking-tight">
                  {selected.subject}
                </h2>
                <div className="mt-2 space-y-1 text-xs text-muted">
                  <p>
                    <span className="text-tertiary">From: </span>
                    {selected.senderName}{" "}
                    <span className="font-mono text-tertiary">
                      &lt;{selected.senderEmail}&gt;
                    </span>
                  </p>
                  <p>
                    <span className="text-tertiary">Received: </span>
                    {formatDate(selected.receivedAt)}
                    <span className="mx-2 text-border-strong">·</span>
                    <span className="font-mono">{selected.gmailTab}</span>
                  </p>
                </div>
              </div>

              {selected.type === "article_pitch" && (
                <div className="rounded-xl border border-border bg-surface p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted">Fit score</span>
                    <span className="font-mono font-semibold text-fg">
                      {selected.aiScore}/100
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-raised">
                    <div
                      className={`h-full rounded-full ${
                        selected.aiScore >= 80
                          ? "bg-teal"
                          : selected.aiScore >= 60
                            ? "bg-amber"
                            : "bg-danger"
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, selected.aiScore))}%` }}
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-fg">
                      AI Verdict: {VERDICT_LABEL[selected.aiVerdict]}
                    </p>
                    <Link
                      href={`/admin/publish?submissionId=${selected.id}`}
                      className="text-xs font-medium text-teal hover:underline"
                    >
                      → Generate Publish Files
                    </Link>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-border bg-surface p-4">
                <p className="font-mono text-2xs uppercase tracking-wider text-tertiary">
                  AI Summary
                </p>
                <p className="mt-2 text-sm leading-6 text-muted">
                  {selected.aiSummary || "No summary available."}
                </p>
                {selected.aiNotes && (
                  <>
                    <p className="mt-4 font-mono text-2xs uppercase tracking-wider text-tertiary">
                      AI Notes
                    </p>
                    <p className="mt-2 text-sm leading-6 text-muted">
                      {selected.aiNotes}
                    </p>
                  </>
                )}
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-2xs uppercase tracking-wider text-tertiary">
                    Original Email
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowFullBody((value) => !value)}
                    className="text-xs text-teal hover:underline"
                  >
                    {showFullBody ? "Collapse" : "Expand"}
                  </button>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">
                  {showFullBody
                    ? selected.bodyText || "(empty body)"
                    : `${(selected.bodyText || "(empty body)").slice(0, 700)}${
                        selected.bodyText.length > 700 ? "…" : ""
                      }`}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-2xs uppercase tracking-wider text-tertiary">
                    Draft Reply
                  </p>
                  <button
                    type="button"
                    onClick={() => setReplyBody(selected.aiDraftReply)}
                    className="text-xs text-muted hover:text-fg"
                  >
                    Reset to AI draft
                  </button>
                </div>
                <textarea
                  value={replyBody}
                  onChange={(event) => setReplyBody(event.target.value)}
                  rows={10}
                  className="workspace-input mt-3 min-h-[220px] resize-y font-mono text-xs leading-6"
                  placeholder="Write your reply…"
                />
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleSendReply}
                    disabled={sending || selected.replySent || !replyBody.trim()}
                    className="btn-primary min-h-10 px-4 py-2 text-xs"
                  >
                    {sending
                      ? "Sending…"
                      : selected.replySent
                        ? "Reply sent"
                        : "Send Reply"}
                  </button>
                  <p className="text-2xs text-tertiary">
                    Sends in the original Gmail thread, no new subject line.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <p className="font-mono text-2xs uppercase tracking-wider text-tertiary">
                  Your Decision
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {selected.type === "article_pitch" && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleStatus("accepted")}
                        disabled={updating}
                        className="rounded-lg border border-teal/40 bg-teal-subtle px-3 py-2 text-xs font-medium text-teal transition-opacity hover:opacity-80"
                      >
                        ✅ Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatus("request_draft")}
                        disabled={updating}
                        className="rounded-lg border border-amber/40 bg-amber-subtle px-3 py-2 text-xs font-medium text-amber transition-opacity hover:opacity-80"
                      >
                        📋 Request Draft
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleStatus("declined")}
                    disabled={updating}
                    className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-medium text-danger transition-opacity hover:opacity-80"
                  >
                    ❌ Decline
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatus("ignored")}
                    disabled={updating}
                    className="rounded-lg border border-border bg-raised px-3 py-2 text-xs font-medium text-muted transition-opacity hover:opacity-80"
                  >
                    🗂 Ignore
                  </button>
                </div>
                <p className="mt-3 text-2xs text-tertiary">
                  Status updates immediately. Accepted pitches appear in the
                  publish generator.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
