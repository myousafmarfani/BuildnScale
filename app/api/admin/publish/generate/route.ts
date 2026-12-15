import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/admin-auth"
import { prisma } from "@/lib/prisma"
import { generatePublishFiles } from "@/lib/claude-editorial"
import type { PublishInput } from "@/types/editorial"

export const runtime = "nodejs"
export const maxDuration = 300

/** Generate MDX frontmatter + an author entry for an accepted article. */
export async function POST(request: Request) {
  const { error } = await requireAdminApi()
  if (error) return error

  try {
    const body = (await request.json()) as Partial<PublishInput>

    let articleDraft =
      typeof body.articleDraft === "string" ? body.articleDraft.trim() : ""

    if (!articleDraft && body.submissionId) {
      const submission = await prisma.submission.findUnique({
        where: { id: body.submissionId },
        select: { bodyText: true },
      })
      articleDraft = submission?.bodyText?.trim() ?? ""
    }

    const authorName =
      typeof body.authorName === "string" ? body.authorName.trim() : ""
    const authorTitle =
      typeof body.authorTitle === "string" ? body.authorTitle.trim() : ""
    const authorBio =
      typeof body.authorBio === "string" ? body.authorBio.trim() : ""

    if (!articleDraft || !authorName || !authorTitle || !authorBio) {
      return NextResponse.json(
        {
          error:
            "articleDraft, authorName, authorTitle and authorBio are required",
        },
        { status: 400 }
      )
    }

    const output = await generatePublishFiles({
      submissionId: body.submissionId,
      articleDraft,
      authorBio,
      authorName,
      authorTitle,
      authorSlug: body.authorSlug,
      authorWebsite: body.authorWebsite,
      authorLinkedin: body.authorLinkedin,
      authorGithub: body.authorGithub,
    })

    return NextResponse.json(output)
  } catch (error) {
    console.error("Publish generation failed:", error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate publish files",
      },
      { status: 500 }
    )
  }
}
