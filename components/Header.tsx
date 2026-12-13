"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  GraduationCap,
  History,
  Moon,
  Plus,
  Sun,
  Trash2,
} from "lucide-react";
import {
  clearHistory,
  deleteKit,
  quizPercent,
  setTheme,
  useHistory,
  useTheme,
} from "@/lib/store";
import { dueCards, useToday } from "@/lib/srs";
import { FormattedText } from "./FormattedText";
import { ImportButton } from "./ImportButton";
import { AccountButton } from "./Account";

/** " (3 due)" after the card count, or nothing. */
function dueLabel(count: number) {
  return count > 0 ? ` (${count} due)` : "";
}

type Props = {
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  /** Importing is paused while a kit is being generated. */
  importDisabled?: boolean;
  /** Show sign-in (Google sign-in is set up). */
  accounts?: boolean;
};

export function Header({ activeId, onSelect, onNew, importDisabled, accounts = false }: Props) {
  const theme = useTheme();
  const history = useHistory();
  const today = useToday();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur print:hidden">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <button onClick={onNew} className="flex min-w-0 items-center gap-2 sm:gap-2.5" aria-label="StudyForge home">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-ink">
            <GraduationCap className="size-5" />
          </span>
          <span className="truncate text-base font-semibold tracking-tight max-[340px]:sr-only sm:text-lg">StudyForge</span>
        </button>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Hidden on the narrowest screens (or big text): the logo starts a new kit too. */}
          <button
            onClick={onNew}
            className="flex min-h-10 items-center gap-1 rounded-lg px-2 py-2 max-[299px]:hidden text-sm text-muted transition hover:bg-surface-2 hover:text-ink sm:gap-1.5 sm:px-3"
          >
            <Plus className="size-4" />
            {/* Icon only on the narrowest phones, so the StudyForge name isn't cut off. */}
            <span className="max-[400px]:sr-only">New</span>
            <span className="sr-only sm:not-sr-only"> kit</span>
          </button>

          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-haspopup="menu"
              className="flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-sm transition hover:bg-surface-2 sm:gap-2 sm:px-3"
            >
              <History className="size-4 text-muted" />
              <span className="sr-only sm:not-sr-only">History</span>
              {history.length > 0 && (
                <span className="rounded-full bg-accent-soft px-1.5 text-xs text-accent">
                  {history.length}
                  <span className="sr-only"> saved {history.length === 1 ? "kit" : "kits"}</span>
                </span>
              )}
              <ChevronDown className={`hidden size-4 text-muted transition sm:block ${open ? "rotate-180" : ""}`} />
            </button>

            {open && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-80 overflow-hidden max-sm:fixed max-sm:inset-x-4 max-sm:top-16 max-sm:w-auto rounded-xl border border-line bg-surface shadow-lg shadow-black/5"
              >
                <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                  <span className="text-xs font-medium uppercase tracking-wider text-muted">
                    Saved study kits
                  </span>
                  {history.length > 0 && (
                    <button
                      onClick={() => {
                        if (confirm("Delete all saved study kits?")) clearHistory();
                      }}
                      className="-my-2 px-1 py-2 text-xs text-muted hover:text-bad"
                    >
                      Clear all
                    </button>
                  )}
                </div>
                <ul className="max-h-96 overflow-y-auto p-1.5">
                  {history.length === 0 && (
                    <li className="px-3 py-6 text-center text-sm text-muted">
                      No saved kits yet. Generate one to see it here.
                    </li>
                  )}
                  {history.map((item) => (
                    <li key={item.id} className="group flex items-center">
                      <button
                        role="menuitem"
                        onClick={() => {
                          onSelect(item.id);
                          setOpen(false);
                        }}
                        className={`min-w-0 flex-1 rounded-lg px-3 py-2 text-left transition hover:bg-surface-2 ${
                          item.id === activeId ? "bg-accent-soft" : ""
                        }`}
                      >
                        <div className="truncate text-sm font-medium"><FormattedText text={item.kit.title} /></div>
                        <div className="truncate text-xs text-muted">
                          {new Date(item.createdAt).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                          })}{" "}
                          · {item.kit.flashcards.length} cards
                          {dueLabel(dueCards(item.kit.flashcards, item.srs, today, item.exam?.date).length)} ·{" "}
                          {item.kit.quiz.length} questions
                          {quizPercent(item.quizResult) != null &&
                            ` · ${quizPercent(item.quizResult)}%`}
                        </div>
                      </button>
                      <button
                        onClick={() => deleteKit(item.id)}
                        aria-label={`Delete ${item.kit.title}`}
                        className="ml-1 rounded-md p-2 text-muted opacity-0 transition hover:bg-bad-soft hover:text-bad focus:opacity-100 group-hover:opacity-100"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="border-t border-line p-2">
                  <ImportButton
                    disabled={importDisabled}
                    onImported={(id) => {
                      onSelect(id);
                      setOpen(false);
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={`Switch to soft ${theme === "dark" ? "light" : "dark"} mode`}
            title={theme === "dark" ? "Soft Light" : "Soft Dark"}
            className="grid size-10 place-items-center rounded-lg border border-line bg-surface transition hover:bg-surface-2"
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>

          <AccountButton enabled={accounts} />
        </div>
      </div>
    </header>
  );
}
