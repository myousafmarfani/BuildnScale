import { NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { requireAdminApi } from "@/lib/admin-auth"
import { prisma } from "@/lib/prisma"
import {
  extractBodyText,
  getHeader,
  getMessage,
  gmailAuthErrorMessage,
  listMessages,
  resolveGmailTab,
} from "@/lib/gmail-mcp"
import { classifyEmails } from "@/lib/claude-editorial"
import type { RawEmail } from "@/types/editorial"

export const runtime = "nodejs"
export const maxDuration = 300

const BATCH_SIZE = 20

function parseSender(from: string): { name: string; email: string } {
  const match = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/)
  if (match) {
    const name = match[1].trim()
    const email = match[2].trim()
    return { name: name || email.split("@")[0], email }
  }

  const email = from.trim()
  return {
    name: email.includes("@") ? email.split("@")[0] : email || "Unknown sender",
    email: email.includes("@") ? email : "",
  }
}

function toDate(value: string | number | undefined): Date {
  if (typeof value === "number" && Number.isFinite(value)) return new Date(value)
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) return parsed
  }
  return new Date()
}

/** List saved submissions for the triage dashboard. */
export async function GET() {
  const { error } = await requireAdminApi()
  if (error) return error

  const submissions = await prisma.submission.findMany({
    orderBy: { receivedAt: "desc" },
  })

  return NextResponse.json({ submissions })
}

/** Pull all new messages from Gmail, classify them, and persist submissions. */
export async function POST() {
  const { error } = await requireAdminApi()
  if (error) return error

  try {
    const mailbox = process.env.ADMIN_EMAIL || "hello@buildnscale.dev"
    const messages = await listMessages(`to:${mailbox}`, true, 200)

    const messageIds = messages
      .map((message) => message.id)
      .filter((id): id is string => Boolean(id))

    const existing = await prisma.submission.findMany({
      where: { gmailMessageId: { in: messageIds } },
      select: { gmailMessageId: true },
    })
    const known = new Set(existing.map((row) => row.gmailMessageId))
    const unseen = messages.filter(
      (message) => message.id && !known.has(message.id)
    )

    const rawEmails: RawEmail[] = []

    for (const message of unseen) {
      if (!message.id) continue

      const full = await getMessage(message.id)
      const payload = full.payload
      const subject = getHeader(payload, "Subject") || "(no subject)"
      const from = getHeader(payload, "From")
      const sender = parseSender(from)
      const receivedAt = full.internalDate
        ? toDate(Number(full.internalDate))
        : toDate(getHeader(payload, "Date"))

      rawEmails.push({
        gmailMessageId: message.id,
        gmailThreadId: full.threadId ?? message.threadId ?? "",
        gmailTab: resolveGmailTab(full.labelIds ?? message.labelIds),
        senderName: sender.name,
        senderEmail: sender.email,
        subject,
        bodyText: extractBodyText(payload),
        receivedAt: receivedAt.toISOString(),
      })
    }

    let saved = 0

    for (let start = 0; start < rawEmails.length; start += BATCH_SIZE) {
      const batch = rawEmails.slice(start, start + BATCH_SIZE)
      const classifications = await classifyEmails(batch)

      const rows: Prisma.SubmissionCreateManyInput[] = batch.map((email, index) => {
        const result =
          classifications.find((item) => item.index === index) ??
          classifications[index]

        return {
          gmailMessageId: email.gmailMessageId,
          gmailThreadId: email.gmailThreadId,
          gmailTab: email.gmailTab,
          senderName: email.senderName,
          senderEmail: email.senderEmail,
          subject: email.subject,
          bodyText: email.bodyText,
          receivedAt: new Date(email.receivedAt),
          type: result?.type ?? "other",
          aiScore: result?.aiScore ?? 0,
          aiVerdict: result?.aiVerdict ?? "review",
          aiSummary: result?.aiSummary ?? "Classification unavailable.",
          aiNotes: result?.aiNotes ?? null,
          aiDraftReply: result?.aiDraftReply ?? "",
        }
      })

      const created = await prisma.submission.createMany({
        data: rows,
        skipDuplicates: true,
      })
      saved += created.count
    }

    return NextResponse.json({
      fetched: messages.length,
      new: rawEmails.length,
      saved,
    })
  } catch (error) {
    const authMessage = gmailAuthErrorMessage(error)
    console.error("Inbox fetch failed:", authMessage ?? error)
    return NextResponse.json(
      {
        error:
          authMessage ??
          (error instanceof Error ? error.message : "Failed to fetch emails"),
      },
      { status: authMessage ? 503 : 500 }
    )
  }
}
