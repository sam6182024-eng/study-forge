import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { accountsConfigured } from "@/lib/admin-access";
import { AdminSignIn, RememberAccount } from "@/components/admin/AdminControls";
import {
  AccountsSection,
  FeedbackSection,
  LogSection,
  OverviewSection,
  SharesSection,
} from "@/components/admin/AdminSections";
import { adminViewer } from "./guard";

export const metadata: Metadata = {
  title: "Admin · StudyForge",
  robots: { index: false, follow: false },
};

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "accounts", label: "Accounts" },
  { id: "feedback", label: "Feedback" },
  { id: "shares", label: "Shared links" },
  { id: "log", label: "Activity log" },
] as const;
type TabId = (typeof TABS)[number]["id"];

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function AdminPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
      <Link href="/" className="inline-flex min-h-10 items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Back to StudyForge
      </Link>
      <Suspense fallback={<p className="mt-6 text-muted">Loading the admin page…</p>}>
        <Admin searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function Admin({ searchParams }: { searchParams: SearchParams }) {
  if (!accountsConfigured()) {
    return <Notice title="Admin isn't set up yet">Google sign-in needs to be set up before the admin page works.</Notice>;
  }
  const viewer = await adminViewer();
  if (!viewer) {
    return (
      <Notice title="StudyForge admin">
        <p>Sign in with the admin Google account to continue.</p>
        <div className="mt-4">
          <AdminSignIn />
        </div>
      </Notice>
    );
  }
  if (viewer === "not-admin") {
    return (
      <Notice title="No admin access">
        <RememberAccount />
        This account can&apos;t open the admin page. <Link href="/" className="underline underline-offset-2">Go back to StudyForge</Link>.
      </Notice>
    );
  }

  const params = await searchParams;
  const requested = one(params.tab);
  const tab: TabId = TABS.some((t) => t.id === requested) ? (requested as TabId) : "overview";

  return (
    <>
      <RememberAccount />
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          <ShieldCheck className="size-7 text-accent" aria-hidden="true" /> Admin
        </h1>
        <p className="text-sm text-muted">Signed in as {viewer.email}</p>
      </div>

      <nav aria-label="Admin sections" className="mt-5 overflow-x-auto">
        <ul className="flex min-w-max gap-1 rounded-xl border border-line bg-surface p-1">
          {TABS.map((t) => (
            <li key={t.id}>
              <Link
                href={t.id === "overview" ? "/admin" : `/admin?tab=${t.id}`}
                aria-current={t.id === tab ? "page" : undefined}
                className={`flex min-h-10 items-center rounded-lg px-4 text-sm font-medium transition ${
                  t.id === tab ? "bg-accent text-accent-ink" : "text-muted hover:bg-surface-2 hover:text-ink"
                }`}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-6">
        {tab === "overview" && <OverviewSection />}
        {tab === "accounts" && (
          <AccountsSection query={one(params.q) ?? ""} page={Number(one(params.page) ?? 0) || 0} adminId={viewer.id} />
        )}
        {tab === "feedback" && <FeedbackSection show={one(params.show) ?? "open"} />}
        {tab === "shares" && <SharesSection query={one(params.q) ?? ""} />}
        {tab === "log" && <LogSection />}
      </div>
    </>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 max-w-xl rounded-2xl border border-line bg-surface p-6">
      <h1 className="text-xl font-semibold">{title}</h1>
      <div className="mt-2 text-muted">{children}</div>
    </section>
  );
}
