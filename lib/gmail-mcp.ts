import { setDefaultResultOrder } from "node:dns"
import { google, type gmail_v1 } from "googleapis"

// Local/container networks often advertise IPv6 without a working route.
// Prefer IPv4 so the OAuth token endpoint fails over cleanly instead of
// timing out (mirrors the AI client in claude-editorial.ts).
setDefaultResultOrder("ipv4first")

const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
]

export { GMAIL_SCOPES }

/**
 * Turn Google's OAuth failures into an actionable message for the admin UI.
 * Returns null for unrelated errors.
 */
export function gmailAuthErrorMessage(error: unknown): string | null {
  const detail = (
    error as { response?: { data?: { error?: string; error_description?: string } } }
  )?.response?.data

  if (detail?.error === "invalid_grant") {
    return "Gmail authorization expired or was revoked. Run `npm run gmail:token` to reconnect the account, then restart the dev server."
  }

  return null
}

function getOAuth2Client() {
  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Gmail OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REFRESH_TOKEN."
    )
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret)
  oauth2Client.setCredentials({ refresh_token: refreshToken })
  return oauth2Client
}

function getGmailClient() {
  return google.gmail({ version: "v1", auth: getOAuth2Client() })
}

/** Exchange the stored refresh token for a short-lived access token. */
export async function getAccessToken(): Promise<string> {
  const { token } = await getOAuth2Client().getAccessToken()

  if (!token) {
    throw new Error("Google did not return an access token. Re-run the Gmail OAuth setup.")
  }

  return token
}

/**
 * List Gmail messages matching a search query. Paginates until maxResults is
 * reached so a full mailbox sweep is not silently truncated.
 */
export async function listMessages(
  query: string,
  includeSpamTrash = true,
  maxResults = 200
): Promise<gmail_v1.Schema$Message[]> {
  const gmail = getGmailClient()
  const messages: gmail_v1.Schema$Message[] = []
  let pageToken: string | undefined

  do {
    const remaining = maxResults - messages.length
    if (remaining <= 0) break

    const { data } = await gmail.users.messages.list({
      userId: "me",
      q: query,
      includeSpamTrash,
      maxResults: Math.min(500, remaining),
      pageToken,
    })

    messages.push(...(data.messages ?? []))
    pageToken = data.nextPageToken ?? undefined
  } while (pageToken && messages.length < maxResults)

  return messages
}

/** Fetch one message in full format, including the MIME payload. */
export async function getMessage(messageId: string): Promise<gmail_v1.Schema$Message> {
  const gmail = getGmailClient()
  const { data } = await gmail.users.messages.get({
    userId: "me",
    id: messageId,
    format: "full",
  })
  return data
}

/**
 * Send a plain-text reply inside an existing Gmail thread. Keeping threadId
 * makes Gmail file the message as a reply rather than a new conversation.
 */
export async function sendReply(
  threadId: string,
  to: string,
  subject: string,
  body: string
): Promise<void> {
  const gmail = getGmailClient()

  const mime = [
    `To: ${to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    body,
  ].join("\r\n")

  await gmail.users.messages.send({
    userId: "me",
    requestBody: {
      raw: Buffer.from(mime, "utf8").toString("base64url"),
      threadId,
    },
  })
}

function decodeBody(data?: string | null): string {
  if (!data) return ""
  return Buffer.from(data, "base64url").toString("utf8")
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim()
}

/**
 * Walk the MIME tree and return readable text. Prefers every text/plain part;
 * falls back to flattened text/html when the sender only provided HTML.
 */
export function extractBodyText(
  payload?: gmail_v1.Schema$MessagePart | null
): string {
  if (!payload) return ""

  const plain: string[] = []
  const html: string[] = []

  const walk = (part: gmail_v1.Schema$MessagePart) => {
    const mimeType = (part.mimeType ?? "").toLowerCase()

    if (mimeType === "text/plain") {
      const text = decodeBody(part.body?.data)
      if (text.trim()) plain.push(text)
    } else if (mimeType === "text/html") {
      const text = decodeBody(part.body?.data)
      if (text.trim()) html.push(text)
    }

    for (const child of part.parts ?? []) {
      walk(child)
    }
  }

  walk(payload)

  if (plain.length > 0) {
    return plain.join("\n\n").trim()
  }

  if (html.length > 0) {
    return stripHtml(html.join("\n\n"))
  }

  return decodeBody(payload.body?.data).trim()
}

/** Map Gmail labels onto the three tabs surfaced by the triage dashboard. */
export function resolveGmailTab(
  labelIds?: string[] | null
): "primary" | "promotions" | "spam" {
  const labels = labelIds ?? []
  if (labels.includes("SPAM")) return "spam"
  if (labels.includes("CATEGORY_PROMOTIONS")) return "promotions"
  return "primary"
}

/** Read a header case-insensitively from a Gmail payload. */
export function getHeader(
  payload: gmail_v1.Schema$MessagePart | null | undefined,
  name: string
): string {
  const header = payload?.headers?.find(
    (h) => (h.name ?? "").toLowerCase() === name.toLowerCase()
  )
  return header?.value ?? ""
}
