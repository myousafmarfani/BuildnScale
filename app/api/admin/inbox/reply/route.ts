import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/admin-auth"
import { prisma } from "@/lib/prisma"
import { sendReply, gmailAuthErrorMessage } from "@/lib/gmail-mcp"

export const runtime = "nodejs"

interface ReplyBody {
  submissionId?: string
  replyBody?: string
}

/** Send a reply in the original Gmail thread and mark the submission. */
export async function POST(request: Request) {
  const { error } = await requireAdminApi()
  if (error) return error

  try {
    const body = (await request.json()) as ReplyBody
    const submissionId = body.submissionId?.trim()
    const replyBody = body.replyBody?.trim()

    if (!submissionId || !replyBody) {
      return NextResponse.json(
        { error: "submissionId and replyBody are required" },
        { status: 400 }
      )
    }

    const submission = await prisma.submission.findUnique({
      where: { id: submissionId },
    })

    if (!submission) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 })
    }

    const subject = /^re:/i.test(submission.subject.trim())
      ? submission.subject
      : `Re: ${submission.subject}`

    await sendReply(
      submission.gmailThreadId,
      submission.senderEmail,
      subject,
      replyBody
    )

    await prisma.submission.update({
      where: { id: submission.id },
      data: { replySent: true },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    const authMessage = gmailAuthErrorMessage(error)
    console.error("Inbox reply failed:", authMessage ?? error)
    return NextResponse.json(
      {
        error:
          authMessage ??
          (error instanceof Error ? error.message : "Failed to send reply"),
      },
      { status: authMessage ? 503 : 500 }
    )
  }
}
