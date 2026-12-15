-- Editorial admin submissions.
-- Mirrors the Prisma Submission model. Run once in Supabase SQL editor if the
-- table is missing. Do not run `prisma migrate deploy` without baselining the
-- existing database (see docs/ai-benchmarks.md).

CREATE TABLE IF NOT EXISTS "Submission" (
  "id" TEXT NOT NULL,
  "gmailMessageId" TEXT NOT NULL,
  "gmailThreadId" TEXT NOT NULL,
  "gmailTab" TEXT NOT NULL,
  "senderName" TEXT NOT NULL,
  "senderEmail" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "bodyText" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL,
  "type" TEXT NOT NULL,
  "aiScore" INTEGER NOT NULL,
  "aiVerdict" TEXT NOT NULL,
  "aiSummary" TEXT NOT NULL,
  "aiNotes" TEXT,
  "aiDraftReply" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "humanNotes" TEXT,
  "replySent" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Submission_gmailMessageId_key"
  ON "Submission"("gmailMessageId");

CREATE INDEX IF NOT EXISTS "Submission_status_idx" ON "Submission"("status");
CREATE INDEX IF NOT EXISTS "Submission_type_idx" ON "Submission"("type");
CREATE INDEX IF NOT EXISTS "Submission_senderEmail_idx" ON "Submission"("senderEmail");
