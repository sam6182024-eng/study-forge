import Link from "next/link";
import { GraduationCap } from "lucide-react";

/** Layout for the plain text pages (About, Privacy): a slim header, readable text, a footer. */
export function InfoPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-line bg-bg/85">
        <div className="mx-auto flex h-16 max-w-3xl items-center px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="StudyForge home">
            <span className="grid size-9 place-items-center rounded-xl bg-accent text-accent-ink">
              <GraduationCap className="size-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight">StudyForge</span>
          </Link>
          <Link href="/" className="ml-auto rounded-lg px-2 py-2 text-sm text-accent underline underline-offset-4 hover:opacity-80">
            Open the app
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <div className="mt-6 space-y-4 text-base leading-7 [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-6">
          {children}
        </div>
      </main>
      <SiteLinks />
    </>
  );
}

const FOOT_LINKS = [
  { href: "/about", label: "About" },
  { href: "/privacy", label: "Privacy" },
  { href: "/contact", label: "Contact" },
];

/** About · Privacy · Contact, shown at the foot of every page. */
export function SiteLinks() {
  return (
    <nav aria-label="Site" className="pb-8 text-center text-sm text-muted print:hidden">
      {FOOT_LINKS.map(({ href, label }, i) => (
        <span key={href}>
          {i > 0 && <span aria-hidden="true">·</span>}
          <Link href={href} className="rounded px-2 py-2 underline-offset-4 hover:text-ink hover:underline">
            {label}
          </Link>
        </span>
      ))}
    </nav>
  );
}
