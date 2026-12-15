import { getServerSession } from "next-auth"
import { redirect } from "next/navigation"
import { NextResponse } from "next/server"
import { authOptions } from "@/lib/auth"

/**
 * Server-page guard for /admin/. Redirects unauthenticated visitors to the
 * existing sign-in page and silently sends authenticated non-admins home.
 */
export async function requireAdmin() {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    redirect("/sign-in?callbackUrl=/admin/inbox")
  }

  const adminEmail = process.env.ADMIN_EMAIL
  if (!adminEmail || session.user.email !== adminEmail) {
    redirect("/")
  }

  return session
}

/**
 * API-route guard for /api/admin/. Returns a ready-to-return Response on
 * failure, or the admin session when the caller may proceed.
 */
export async function requireAdminApi() {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
      session: null,
    }
  }

  const adminEmail = process.env.ADMIN_EMAIL
  if (!adminEmail || session.user.email !== adminEmail) {
    return {
      error: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
      session: null,
    }
  }

  return { error: null, session }
}
