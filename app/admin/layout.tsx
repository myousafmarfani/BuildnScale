import type { Metadata } from "next"
import Link from "next/link"
import { Brand } from "@/components/layout/Brand"
import { ThemeToggle } from "@/components/ui/ThemeToggle"
import { requireAdmin } from "@/lib/admin-auth"

export const metadata: Metadata = {
  title: "Editorial Admin · BuildnScale",
  robots: { index: false, follow: false },
}

export const dynamic = "force-dynamic"

const NAV_ITEMS = [
  { href: "/admin/inbox", label: "Inbox", hint: "Triage pitches" },
  { href: "/admin/publish", label: "Publish Generator", hint: "Build MDX files" },
]

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  await requireAdmin()

  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="site-nav">
        <div className="mx-auto flex h-[calc(var(--site-header-height)-1px)] w-full max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <Brand href="/admin/inbox" />
            <span className="hidden rounded-full border border-border bg-raised px-2 py-0.5 font-mono text-2xs uppercase tracking-wider text-muted sm:inline">
              Editorial admin
            </span>
          </div>
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Admin navigation">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-lg px-2.5 py-2 text-xs text-muted transition-colors hover:bg-raised hover:text-fg sm:text-sm"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/"
              className="hidden text-xs text-tertiary transition-colors hover:text-fg sm:inline"
            >
              View site
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1600px]">
        <aside className="hidden w-[220px] shrink-0 border-r border-border bg-surface px-3 py-6 lg:block">
          <p className="workspace-nav-label">Editorial</p>
          <nav className="space-y-1" aria-label="Editorial sections">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="workspace-nav-item"
              >
                <span className="flex min-w-0 flex-col">
                  <span>{item.label}</span>
                  <span className="text-2xs text-tertiary">{item.hint}</span>
                </span>
              </Link>
            ))}
          </nav>
          <div className="mt-8 rounded-xl border border-border bg-bg p-3">
            <p className="font-mono text-2xs uppercase tracking-wider text-tertiary">
              Reminder
            </p>
            <p className="mt-2 text-xs leading-5 text-muted">
              Publish files are generated here. Creating the file and pushing to
              git is still a manual step.
            </p>
          </div>
        </aside>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  )
}
