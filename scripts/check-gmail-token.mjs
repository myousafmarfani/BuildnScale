// Verifies the stored Gmail refresh token without touching the inbox.
// Usage: npm run gmail:check
import { setDefaultResultOrder } from "node:dns"
import { google } from "googleapis"

setDefaultResultOrder("ipv4first")

const clientId = process.env.GOOGLE_CLIENT_ID
const clientSecret = process.env.GOOGLE_CLIENT_SECRET
const refreshToken = process.env.GOOGLE_REFRESH_TOKEN

if (!clientId || !clientSecret || !refreshToken) {
  console.error(
    "✖ Missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET or GOOGLE_REFRESH_TOKEN in .env."
  )
  process.exit(1)
}

const auth = new google.auth.OAuth2(clientId, clientSecret)
auth.setCredentials({ refresh_token: refreshToken })

try {
  const { token } = await auth.getAccessToken()
  if (!token) throw new Error("Google returned no access token.")

  const gmail = google.gmail({ version: "v1", auth })
  const { data } = await gmail.users.getProfile({ userId: "me" })

  console.log("✔ Gmail refresh token is valid.")
  console.log(`  Account:  ${data.emailAddress}`)
  console.log(`  Messages: ${data.messagesTotal ?? "unknown"}`)
} catch (error) {
  const detail = error?.response?.data
  if (detail?.error === "invalid_grant") {
    console.error("✖ Gmail authorization expired or was revoked.")
    console.error("  Fix: npm run gmail:token")
    console.error("  Then: restart `npm run dev`.")
  } else {
    console.error(
      "✖ Gmail check failed:",
      detail?.error_description ?? detail?.error ?? error?.message ?? error
    )
  }
  process.exit(1)
}
