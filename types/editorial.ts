export type EmailType = "article_pitch" | "affiliate" | "paid_collab" | "other"

export type SubmissionStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "request_draft"
  | "published"
  | "ignored"

export type AIVerdict = "accept" | "request_draft" | "decline" | "review"

export type GmailTab = "primary" | "promotions" | "spam"

export interface RawEmail {
  gmailMessageId: string
  gmailThreadId: string
  gmailTab: GmailTab
  senderName: string
  senderEmail: string
  subject: string
  bodyText: string
  receivedAt: string
}

export interface ClassificationResult {
  index: number
  type: EmailType
  aiScore: number
  aiVerdict: AIVerdict
  aiSummary: string
  aiNotes: string | null
  aiDraftReply: string
}

export interface PublishInput {
  submissionId?: string
  articleDraft: string
  authorBio: string
  authorName: string
  authorTitle: string
  authorSlug?: string
  authorWebsite?: string
  authorLinkedin?: string
  authorGithub?: string
}

export interface PublishOutput {
  mdxFrontmatter: string
  authorEntry: string
  slug: string
  coverImageQuery: string
  editedBody: string
  readTime: string
  filePath: string
}

/**
 * JSON shape returned by the admin inbox API. Prisma Date fields are serialized
 * as ISO strings over the wire.
 */
export interface Submission {
  id: string
  gmailMessageId: string
  gmailThreadId: string
  gmailTab: GmailTab
  senderName: string
  senderEmail: string
  subject: string
  bodyText: string
  receivedAt: string
  type: EmailType
  aiScore: number
  aiVerdict: AIVerdict
  aiSummary: string
  aiNotes: string | null
  aiDraftReply: string
  status: SubmissionStatus
  humanNotes: string | null
  replySent: boolean
  createdAt: string
  updatedAt: string
}
