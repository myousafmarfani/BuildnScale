// Creates or updates the single admin user that the existing NextAuth
// CredentialsProvider can sign in. Authorization is still decided by
// ADMIN_EMAIL in lib/admin-auth.ts; this only guarantees that a User row with
// that email exists and has a usable password hash.
//
// Usage: npm run admin:ensure
import bcrypt from "bcryptjs"
import { PrismaClient } from "@prisma/client"

const prisma = new PrismaClient()

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
const password = process.env.ADMIN_PASSWORD

function fail(message) {
  console.error(`✖ ${message}`)
  process.exit(1)
}

if (!email) fail("ADMIN_EMAIL is not set. Add it to .env first.")
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  fail(`ADMIN_EMAIL does not look like an email address: ${email}`)
}
if (!password || password.length < 8) {
  fail("ADMIN_PASSWORD is missing or shorter than 8 characters. Add it to .env.")
}

try {
  const passwordHash = await bcrypt.hash(password, 12)

  const existing = await prisma.user.findUnique({ where: { email } })
  const user = existing
    ? await prisma.user.update({
        where: { email },
        data: { passwordHash, emailVerified: existing.emailVerified ?? new Date() },
      })
    : await prisma.user.create({
        data: {
          email,
          name: "Editorial Admin",
          passwordHash,
          emailVerified: new Date(),
        },
      })

  console.log(`✔ Admin user ${user.email} (${user.id}) ${existing ? "updated" : "created"}.`)
  console.log("  Sign in at /sign-in with ADMIN_EMAIL and ADMIN_PASSWORD from .env.")
} catch (error) {
  console.error("✖ Failed to create the admin user:", error)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
