import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/admin-auth"
import { prisma } from "@/lib/prisma"
import type { SubmissionStatus } from "@/types/editorial"

const ALLOWED_STATUSES: SubmissionStatus[] = [
  "pending",
  "accepted",
  "declined",
  "request_draft",
  "published",
  "ignored",
]

interface StatusBody {
  submissionId?: string
  status?: string
  humanNotes?: string | null
}

/** Update the human decision on a submission. */
export async function PATCH(request: Request) {
  const { error } = await requireAdminApi()
  if (error) return error

  try {
    const body = (await request.json()) as StatusBody
    const submissionId = body.submissionId?.trim()
    const status = body.status?.trim()

    if (!submissionId || !status) {
      return NextResponse.json(
        { error: "submissionId and status are required" },
        { status: 400 }
      )
    }

    if (!ALLOWED_STATUSES.includes(status as SubmissionStatus)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 })
    }

    const data: { status: string; humanNotes?: string | null } = { status }
    if (body.humanNotes !== undefined) {
      data.humanNotes = body.humanNotes?.trim() || null
    }

    const submission = await prisma.submission.update({
      where: { id: submissionId },
      data,
    })

    return NextResponse.json({ submission })
  } catch (error) {
    console.error("Status update failed:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update status" },
      { status: 500 }
    )
  }
}
