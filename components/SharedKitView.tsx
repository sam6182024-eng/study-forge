"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, Check, Copy, GraduationCap, Layers, ListChecks, Plus, QrCode } from "lucide-react";
import type { StudyKit } from "@/lib/schema";
import { saveKit, savedCopyOf, useHistory } from "@/lib/store";
import { SummaryTab } from "./SummaryTab";
import { BrowseDeck } from "./FlashcardsTab";
import { QuizTab } from "./QuizTab";
import { FormattedText } from "./FormattedText";
import { BoardQr } from "./ShareButton";
import { showToast } from "./Toast";

const TABS = [
  { id: "summary", label: "Summary", icon: BookOpen },
  { id: "flashcards", label: "Flashcards", icon: Layers },
  { id: "quiz", label: "Exam", icon: ListChecks },
] as const;

type TabId = (typeof TABS)[number]["id"];

function TopBar({ children }: { children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur print:hidden">
      <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label="StudyForge home">
          <span className="grid size-9 place-items-center rounded-xl bg-accent text-accent-ink">
            <GraduationCap className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-tight">StudyForge</span>
        </Link>
        <div className="ml-auto flex items-center gap-2">{children}</div>
      </div>
    </header>
  );
}

/** A shared kit: study it here, or save a copy to work with it fully. */
export function SharedKitView({ kit }: { kit: StudyKit }) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("summary");
  const [saved, setSaved] = useState(false);
  // A teacher handed the link can put it straight on the classroom screen.
  const [board, setBoard] = useState(false);
  // Opened again (a second scan of the QR code): open the copy they have, not a second one.
  const history = useHistory();
  const copy = useMemo(() => savedCopyOf(history, kit), [history, kit]);

  function saveCopy() {
    try {
      const entry = saveKit(kit, ["Shared kit"]);
      setSaved(true);
      router.push(`/?open=${encodeURIComponent(entry.id)}`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Couldn't save the kit.", "bad");
    }
  }

  return (
    <>
      <TopBar>
        <button
          onClick={() => setBoard(true)}
          title="Show a QR code for the board"
          className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm text-muted transition hover:border-accent hover:text-ink"
        >
          <QrCode className="size-4" />
          <span className="hidden sm:inline">Show QR code</span>
          <span className="sr-only sm:hidden">Show a QR code</span>
        </button>
        {copy && !saved ? (
          <Link
            href={`/?open=${encodeURIComponent(copy.id)}`}
            title="You've saved this kit already. Open your copy, with your flashcards and scores"
            className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-ink transition hover:opacity-90"
          >
            Open my copy <ArrowRight className="size-4" />
          </Link>
        ) : (
          <button
            onClick={saveCopy}
            disabled={saved}
            title="Save a copy to your kits, so StudyForge keeps track of your flashcards, scores and mastery"
            className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-ink transition hover:opacity-90 disabled:opacity-60"
          >
            {saved ? <Check className="size-4" /> : <Plus className="size-4" />}
            {saved ? "Saved" : "Save to my kits"}
          </button>
        )}
      </TopBar>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        <section className="rounded-2xl border border-line bg-surface print:rounded-none print:border-0 print:bg-transparent">
          <div className="border-b border-line px-5 pt-5 sm:px-7 print:border-0 print:p-0">
            <p className="flex items-center gap-1.5 text-xs text-muted print:hidden">
              <Copy className="size-3.5" /> Shared study kit · view only
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight print:text-[15pt]">
              <FormattedText text={kit.title} />
            </h1>
            <div role="tablist" className="-mx-1 mt-5 -mb-px flex gap-1 overflow-x-auto px-1 pb-px print:hidden">
              {TABS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  id={`shared-tab-${id}`}
                  role="tab"
                  aria-selected={tab === id}
                  aria-controls={tab === id ? "shared-panel" : undefined}
                  onClick={() => setTab(id)}
                  className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 pb-3 text-sm whitespace-nowrap transition ${
                    tab === id
                      ? "border-accent font-medium text-ink"
                      : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  <Icon className="size-4" />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div role="tabpanel" id="shared-panel" aria-labelledby={`shared-tab-${tab}`} className="p-5 sm:p-7 print:p-0 print:pt-2">
            {tab === "summary" && <SummaryTab summary={kit.summary} />}
            {tab === "flashcards" && (
              <div className="mx-auto max-w-2xl">
                <BrowseDeck kitId={null} kitTitle={kit.title} deck={kit.flashcards} review={[]} emptyReview={false} />
              </div>
            )}
            {tab === "quiz" && (
              <QuizTab
                kitId={null}
                kitTitle={kit.title}
                questions={kit.quiz}
                notSaved={
                  copy ? (
                    <>
                      This score isn&apos;t saved. Press <strong className="font-medium text-ink">Open my copy</strong> at
                      the top to practise where your scores are kept.
                    </>
                  ) : (
                    <>
                      This score isn&apos;t saved. Press <strong className="font-medium text-ink">Save to my kits</strong> at
                      the top to keep your scores.
                    </>
                  )
                }
              />
            )}
          </div>
        </section>
        <p className="mt-4 text-center text-xs text-muted print:hidden">
          Made with StudyForge.{" "}
          <Link href="/" className="text-accent underline underline-offset-2">
            Make your own kit
          </Link>{" "}
          from your notes, free.
        </p>
      </main>
      {board && <BoardQr title={kit.title} url={window.location.href.split(/[?#]/)[0]} onClose={() => setBoard(false)} />}
    </>
  );
}

export function SharedKitMissing() {
  return (
    <>
      <TopBar />
      <main className="mx-auto grid w-full max-w-5xl flex-1 place-items-center px-4 py-16 text-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">This shared kit isn&apos;t available</h1>
          <p className="mt-2 text-sm text-muted">The link may be mistyped, or the kit expired after 180 days.</p>
          <Link
            href="/"
            className="mt-6 inline-flex rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
          >
            Make your own study kit
          </Link>
        </div>
      </main>
    </>
  );
}

export function SharedKitSkeleton() {
  return (
    <>
      <TopBar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6" aria-busy="true">
        <section className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
          <div className="skeleton h-3 w-40" />
          <div className="skeleton mt-3 h-7 w-2/3" />
          <div className="mt-8 space-y-3">
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-11/12" />
            <div className="skeleton h-4 w-4/5" />
          </div>
        </section>
      </main>
    </>
  );
}
