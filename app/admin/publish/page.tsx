"use client"

import { Suspense, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import type { PublishOutput, Submission } from "@/types/editorial"

interface ListResponse {
  submissions?: Submission[]
  error?: string
}

interface StatusResponse {
  submission?: Submission
  error?: string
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

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="rounded-md border border-border bg-raised px-2.5 py-1 text-2xs font-medium text-muted transition-colors hover:border-border-strong hover:text-fg"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  )
}

function OutputBlock({
  title,
  value,
  mono = true,
}: {
  title: string
  value: string
  mono?: boolean
}) {
  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-mono text-2xs uppercase tracking-wider text-tertiary">
          {title}
        </h3>
        <CopyButton value={value} />
      </div>
      <pre
        className={`mt-2 max-h-[420px] overflow-auto rounded-lg border border-border bg-bg p-4 text-xs leading-6 text-muted ${
          mono ? "font-mono" : "font-body whitespace-pre-wrap"
        }`}
      >
        {value}
      </pre>
    </section>
  )
}

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-2 text-xs font-medium text-fg">
        {label}
        {hint && <span className="text-2xs font-normal text-tertiary">{hint}</span>}
      </span>
      <span className="mt-1.5 block">{children}</span>
    </label>
  )
}

function PublishPageContent() {
  const searchParams = useSearchParams()
  const querySubmissionId = searchParams.get("submissionId") ?? ""

  const [accepted, setAccepted] = useState<Submission[]>([])
  const [loadingPitches, setLoadingPitches] = useState(true)
  const [submissionId, setSubmissionId] = useState(querySubmissionId)

  const [articleDraft, setArticleDraft] = useState("")
  const [authorBio, setAuthorBio] = useState("")
  const [authorName, setAuthorName] = useState("")
  const [authorTitle, setAuthorTitle] = useState("")
  const [authorSlug, setAuthorSlug] = useState("")
  const [authorWebsite, setAuthorWebsite] = useState("")
  const [authorLinkedin, setAuthorLinkedin] = useState("")
  const [authorGithub, setAuthorGithub] = useState("")

  const [output, setOutput] = useState<PublishOutput | null>(null)
  const [generating, setGenerating] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [notice, setNotice] = useState<{
    tone: "info" | "success" | "error"
    text: string
  } | null>(null)

  function applySubmission(submission: Submission) {
    setSubmissionId(submission.id)
    setAuthorName(submission.senderName)
    setAuthorSlug(slugify(submission.senderName))
    setAuthorBio(submission.bodyText.slice(0, 3000))
    setOutput(null)
  }

  useEffect(() => {
    let active = true

    async function loadPitches() {
      setLoadingPitches(true)
      try {
        const res = await fetch("/api/admin/inbox/fetch")
        const data = (await res.json()) as ListResponse
        if (!res.ok) throw new Error(data.error || "Failed to load pitches")
        if (!active) return

        const all = data.submissions ?? []
        setAccepted(all.filter((item) => item.status === "accepted"))

        if (querySubmissionId) {
          const match = all.find((item) => item.id === querySubmissionId)
          if (match) applySubmission(match)
        }
      } catch (error) {
        if (active) {
          setNotice({
            tone: "error",
            text: error instanceof Error ? error.message : "Failed to load pitches",
          })
        }
      } finally {
        if (active) setLoadingPitches(false)
      }
    }

    void loadPitches()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [querySubmissionId])

  function handleNameChange(value: string) {
    setAuthorName(value)
    setAuthorSlug((current) => (current.trim() === "" ? slugify(value) : current))
  }

  function handleSelect(value: string) {
    if (!value) {
      setSubmissionId("")
      return
    }
    const match = accepted.find((item) => item.id === value)
    if (match) applySubmission(match)
  }

  async function handleGenerate() {
    if (!articleDraft.trim()) {
      setNotice({ tone: "error", text: "Paste the article draft first." })
      return
    }

    setGenerating(true)
    setNotice({ tone: "info", text: "Generating publish files…" })
    try {
      const res = await fetch("/api/admin/publish/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionId: submissionId || undefined,
          articleDraft,
          authorBio,
          authorName,
          authorTitle,
          authorSlug,
          authorWebsite,
          authorLinkedin,
          authorGithub,
        }),
      })
      const data = (await res.json()) as PublishOutput & { error?: string }
      if (!res.ok) throw new Error(data.error || "Generation failed")
      setOutput(data)
      setNotice({ tone: "success", text: "Publish files generated." })
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Generation failed",
      })
    } finally {
      setGenerating(false)
    }
  }

  async function handleMarkPublished() {
    if (!submissionId) {
      setNotice({
        tone: "error",
        text: "Select an accepted pitch before marking this as published.",
      })
      return
    }

    setPublishing(true)
    try {
      const res = await fetch("/api/admin/inbox/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId, status: "published" }),
      })
      const data = (await res.json()) as StatusResponse
      if (!res.ok) throw new Error(data.error || "Failed to update status")
      setAccepted((items) => items.filter((item) => item.id !== submissionId))
      setSubmissionId("")
      setNotice({ tone: "success", text: "Submission marked as published." })
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Failed to update status",
      })
    } finally {
      setPublishing(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Admin · Publish File Generator</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Publish files
          </h1>
          <p className="mt-2 max-w-[640px] text-sm leading-6 text-muted">
            Generate frontmatter, a lib/authors.ts entry, a cover-image query,
            and a lightly edited body. Copy the output into the repo, then create
            the file manually.
          </p>
        </div>
      </div>

      {notice && (
        <div
          className={`mt-5 rounded-lg border px-4 py-2.5 text-xs ${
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

      <section className="tool-panel mt-5 p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Select from accepted pitches" hint="optional">
            <select
              value={submissionId}
              onChange={(event) => handleSelect(event.target.value)}
              className="workspace-input min-h-11"
              disabled={loadingPitches}
            >
              <option value="">
                {loadingPitches ? "Loading accepted pitches…" : "Paste manually below"}
              </option>
              {accepted.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.senderName} · {item.subject}
                </option>
              ))}
            </select>
          </Field>

          <Field
            label="Author Bio"
            hint="from their email — trim to 1–2 sentences"
          >
            <textarea
              value={authorBio}
              onChange={(event) => setAuthorBio(event.target.value)}
              rows={3}
              className="workspace-input min-h-[76px] resize-y text-sm"
              placeholder="Short bio for the author entry…"
            />
          </Field>
        </div>

        <div className="mt-4">
          <Field label="Article Draft" hint="Markdown or plain text">
            <textarea
              value={articleDraft}
              onChange={(event) => setArticleDraft(event.target.value)}
              rows={12}
              className="workspace-input min-h-[260px] resize-y font-mono text-xs leading-6"
              placeholder="Paste the full article draft here…"
            />
          </Field>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Author Name">
            <input
              value={authorName}
              onChange={(event) => handleNameChange(event.target.value)}
              className="workspace-input min-h-11"
              placeholder="Jane Doe"
            />
          </Field>
          <Field label="Author Slug" hint="auto-generated, editable">
            <input
              value={authorSlug}
              onChange={(event) => setAuthorSlug(slugify(event.target.value))}
              className="workspace-input min-h-11 font-mono text-sm"
              placeholder="jane-doe"
            />
          </Field>
          <Field label="Author Title / Role">
            <input
              value={authorTitle}
              onChange={(event) => setAuthorTitle(event.target.value)}
              className="workspace-input min-h-11"
              placeholder="Staff Engineer at Acme"
            />
          </Field>
          <Field label="Author Website">
            <input
              value={authorWebsite}
              onChange={(event) => setAuthorWebsite(event.target.value)}
              className="workspace-input min-h-11"
              placeholder="https://example.com"
            />
          </Field>
          <Field label="Author LinkedIn">
            <input
              value={authorLinkedin}
              onChange={(event) => setAuthorLinkedin(event.target.value)}
              className="workspace-input min-h-11"
              placeholder="https://linkedin.com/in/…"
            />
          </Field>
          <Field label="Author GitHub" hint="optional">
            <input
              value={authorGithub}
              onChange={(event) => setAuthorGithub(event.target.value)}
              className="workspace-input min-h-11"
              placeholder="https://github.com/…"
            />
          </Field>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-2xs text-tertiary">
            The article draft and author fields are required. AI never invents
            links or code.
          </p>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="btn-primary min-h-11 px-5 py-2.5 text-sm"
          >
            {generating ? "Generating…" : "⚡ Generate Publish Files"}
          </button>
        </div>
      </section>

      {output && (
        <section className="tool-panel mt-5 space-y-5 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold tracking-tight">
              Generated output
            </h2>
            <button
              type="button"
              onClick={handleMarkPublished}
              disabled={publishing || !submissionId}
              className="btn-secondary min-h-10 px-4 py-2 text-xs"
            >
              {publishing ? "Updating…" : "Mark as Published"}
            </button>
          </div>

          <OutputBlock title="MDX Frontmatter" value={output.mdxFrontmatter} />
          <OutputBlock title="Author Entry (lib/authors.ts)" value={output.authorEntry} />

          <section>
            <h3 className="font-mono text-2xs uppercase tracking-wider text-tertiary">
              Suggested Cover Image Query
            </h3>
            <p className="mt-2 rounded-lg border border-border bg-bg px-4 py-3 text-sm text-muted">
              <span className="font-medium text-fg">{output.coverImageQuery}</span>
              <span className="ml-2 text-tertiary">→ Unsplash search</span>
            </p>
          </section>

          <OutputBlock title="Edited Article Body" value={output.editedBody} />

          <section>
            <h3 className="font-mono text-2xs uppercase tracking-wider text-tertiary">
              File Path
            </h3>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-bg px-4 py-3">
              <code className="font-mono text-xs text-teal">{output.filePath}</code>
              <span className="text-2xs text-tertiary">
                {output.readTime} · slug: {output.slug}
              </span>
            </div>
          </section>
        </section>
      )}
    </div>
  )
}

export default function PublishPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-muted">Loading publish generator…</div>
      }
    >
      <PublishPageContent />
    </Suspense>
  )
}
