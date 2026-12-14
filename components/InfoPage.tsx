import Link from "next/link";
import { ArrowRight, GraduationCap } from "lucide-react";

/** The StudyForge mark and name. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`flex min-w-0 items-center gap-2.5 ${className}`}>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-ink shadow-card">
        <GraduationCap className="size-5" aria-hidden />
      </span>
      <span className="truncate text-lg font-semibold tracking-tight">StudyForge</span>
    </span>
  );
}

/** Layout for the plain text pages (About, Privacy): a slim header, readable text, a footer. */
export function InfoPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" aria-label="StudyForge home" className="min-w-0">
            <Logo />
          </Link>
          <Link
            href="/"
            className="ml-auto inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
          >
            Open the app <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        <div className="mt-8 space-y-4 text-base leading-7 [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-12 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-6">
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

const FOOT_LINKS = [
  { href: "/about", label: "About" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/contact", label: "Contact" },
];

/** The foot of every page: the name, what it is, and About · Privacy · Terms · Contact. `children` adds app-only actions. */
export function SiteFooter({ children }: { children?: React.ReactNode }) {
  return (
    <footer className="mt-auto border-t border-line print:hidden">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm">
          <Link href="/" aria-label="StudyForge home" className="inline-block">
            <Logo />
          </Link>
          <p className="mt-3 text-sm leading-6 text-muted">
            Free study kits made from your own notes: summaries, flashcards, practice exams and a plan to your test
            day.
          </p>
        </div>
        <div className="flex flex-col gap-4 text-sm text-muted md:items-end">
          <nav aria-label="Site" className="-mx-2 flex flex-wrap gap-x-1">
            {FOOT_LINKS.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className="inline-flex min-h-10 items-center rounded-lg px-2 underline-offset-4 hover:text-ink hover:underline"
              >
                {label}
              </Link>
            ))}
          </nav>
          {children && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:justify-end">{children}</div>}
        </div>
      </div>
    </footer>
  );
}
