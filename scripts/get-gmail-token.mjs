/**
 * Gmail OAuth helper (no build step required).
 *
 * Usage:
 *   npm run gmail:token
 *
 *   1. Enable the Gmail API and create an OAuth client in Google Cloud.
 *   2. Put GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.
 *   3. Run the command above and approve access in the browser.
 *   4. The script writes the new GOOGLE_REFRESH_TOKEN into .env.
 *
 * Scopes: gmail.readonly + gmail.send. access_type=offline + prompt=consent
 * guarantees Google returns a refresh token.
 *
 * If the consent screen is still in "Testing" mode, Google expires external
 * refresh tokens after 7 days. Publish the app (or use an Internal app on
 * Workspace) to stop having to re-run this weekly.
 */
import http from "node:http"
import fs from "node:fs"
import path from "node:path"
import { exec } from "node:child_process"
import { google } from "googleapis"

// Load .env so the script works when run directly.
function loadDotEnv() {
  const envPath = path.join(process.cwd(), ".env")
  if (!fs.existsSync(envPath)) return

  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (!match || process.env[match[1]] !== undefined) continue
    process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "")
  }
}

function updateDotEnv(key, value) {
  const envPath = path.join(process.cwd(), ".env")
  if (!fs.existsSync(envPath)) return false

  const contents = fs.readFileSync(envPath, "utf8")
  const line = `${key}="${value}"`
  const pattern = new RegExp(`^${key}=.*$`, "m")

  const next = pattern.test(contents)
    ? contents.replace(pattern, line)
    : `${contents.replace(/\s*$/, "")}\n${line}\n`

  fs.writeFileSync(envPath, next)
  return true
}

loadDotEnv()

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
]

const PORT = Number(process.env.GMAIL_OAUTH_PORT ?? 3456)
const REDIRECT_URI =
  process.env.GMAIL_OAUTH_REDIRECT_URI ??
  `http://localhost:${PORT}/oauth2callback`
const REDIRECT_URL = new URL(REDIRECT_URI)
const CALLBACK_PATH = REDIRECT_URL.pathname
const LISTEN_PORT = Number(REDIRECT_URL.port || 80)

async function preflight(authUrl) {
  try {
    console.log("Checking that Google accepts the redirect URI…")
    const response = await fetch(authUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    })
    const html = await response.text()
    if (html.includes("redirect_uri_mismatch")) {
      console.error("\n✖ Google rejected this redirect URI:\n")
      console.error(`  ${REDIRECT_URI}\n`)
      console.error(
        "  Fix — Google Cloud Console → APIs & Services → Credentials → your OAuth client:"
      )
      console.error(
        "    • Web application client: add the exact URI above under “Authorized redirect URIs”."
      )
      console.error(
        "    • Or create a new “Desktop app” client and put its ID/secret in .env."
      )
      console.error(
        "\n  Tip: use the same URL as GOOGLE_* variables from the Gmail OAuth client,"
      )
      console.error("  not the NextAuth AUTH_GOOGLE_* client.\n")
      process.exit(1)
    }
  } catch {
    // Network hiccup during preflight should not block the real flow.
  }
}

function openBrowser(url) {
  const command =
    process.platform === "darwin"
      ? `open "${url}"`
      : process.platform === "win32"
        ? `cmd /c start "" "${url}"`
        : `xdg-open "${url}"`

  exec(command, (error) => {
    if (error) {
      console.log("\nCould not open a browser automatically. Open this URL:\n")
      console.log(url)
    }
  })
}

function waitForCode() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", REDIRECT_URI)

      if (url.pathname !== CALLBACK_PATH) {
        res.writeHead(404, { "Content-Type": "text/plain" })
        res.end("Not found")
        return
      }

      const code = url.searchParams.get("code")
      const oauthError = url.searchParams.get("error")

      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
      if (code) {
        res.end(
          "<h1>Gmail connected</h1><p>You can close this tab and return to the terminal.</p>"
        )
        server.close()
        resolve(code)
      } else {
        res.end(
          `<h1>Authorization failed</h1><p>${oauthError ?? "No code returned."}</p>`
        )
        server.close()
        reject(new Error(oauthError ?? "Google did not return an authorization code"))
      }
    })

    server.on("error", reject)

    server.listen(LISTEN_PORT, () => {
      console.log(`Waiting for the Google callback on ${REDIRECT_URI} …`)
    })

    const timeout = setTimeout(() => {
      server.close()
      reject(new Error("Timed out waiting for the Google callback (10 minutes)"))
    }, 10 * 60 * 1000)
    timeout.unref()
  })
}

async function main() {
  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    console.error(
      "Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET. Add them to .env first."
    )
    process.exit(1)
  }

  const oauth2Client = new google.auth.OAuth2(
    clientId,
    clientSecret,
    REDIRECT_URI
  )

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
  })

  console.log("\nAuthorize Gmail access by opening this URL:\n")
  console.log(authUrl)
  console.log("")
  console.log(`Redirect URI: ${REDIRECT_URI}`)
  console.log(
    "If you see redirect_uri_mismatch, register that exact URI on the OAuth client.\n"
  )
  await preflight(authUrl)
  openBrowser(authUrl)

  const code = await waitForCode()
  const { tokens } = await oauth2Client.getToken(code)

  if (!tokens.refresh_token) {
    console.error(
      "\nGoogle did not return a refresh token. Revoke the app's access at " +
        "https://myaccount.google.com/permissions and run the script again."
    )
    process.exit(1)
  }

  console.log("\nSuccess. New refresh token:\n")
  console.log(`GOOGLE_REFRESH_TOKEN="${tokens.refresh_token}"\n`)

  if (updateDotEnv("GOOGLE_REFRESH_TOKEN", tokens.refresh_token)) {
    console.log("✔ Updated GOOGLE_REFRESH_TOKEN in .env.")
    console.log("  Restart `npm run dev` if it was already running.")
  } else {
    console.log("Add the line above to .env (and your Vercel env vars).")
  }

  console.log("\nVerify with: npm run gmail:check\n")
}

main().catch((error) => {
  console.error("\nGmail token setup failed:", error)
  process.exit(1)
})
