"use client";

import { useRef, useState } from "react";
import { BookOpenCheck, Globe, LoaderCircle, MessageCircleQuestion, RotateCw, Send, Sparkles, Trash2 } from "lucide-react";
import { clearAnswers, recordAnswer, type SavedKit } from "@/lib/store";
import { askKit } from "@/lib/ask";
import { MAX_QUESTION_CHARS, notesFallShort, type AskMode } from "@/lib/ask-events";
import { ApiError } from "@/lib/upload";
import { getUserKey } from "@/lib/user-key";
import { weakTopics } from "@/lib/insights";
import { FormattedText } from "./FormattedText";

/** Extra context for a question asked from an "Explain" button. */
export type AskOptions = { about?: string; focus?: string; mode?: AskMode };

type Pending = {
  id: string;
  question: string;
  about?: string;
  focus?: string;
  mode?: AskMode;
  text: string;
  busy: boolean;
  error?: string;
};

/**
 * The question being answered right now. Lives in the workspace so an answer
 * keeps streaming while the student looks at another tab.
 */
export function useAsk(saved: SavedKit) {
  const [pending, setPending] = useState<Pending | null>(null);

  async function ask(question: string, options: AskOptions = {}) {
    if (pending?.busy) return;
    const entry: Pending = { id: crypto.randomUUID(), question, ...options, text: "", busy: true };
    setPending(entry);
    const update = (patch: Partial<Pending>) =>
      setPending((p) => (p && p.id === entry.id ? { ...p, ...patch } : p));
    try {
      const answer = await askKit(
        { kit: saved.kit, question, focus: options.focus, mode: options.mode ?? "notes" },
        (text) => update({ text }),
        getUserKey(),
      );
      recordAnswer(saved.id, {
        id: entry.id,
        question,
        about: options.about,
        focus: options.focus,
        source: options.mode ?? "notes",
        answer,
        askedAt: Date.now(),
      });
      setPending((p) => (p && p.id === entry.id ? null : p));
    } catch (e) {
      const message =
        e instanceof ApiError && e.temporary
          ? "The free AI services are busy right now. Try again in a minute."
          : e instanceof Error
            ? e.message
            : "Something went wrong.";
      update({ busy: false, error: message });
    }
  }

  return { pending, ask, dismiss: () => setPending(null) };
}

export type Asker = ReturnType<typeof useAsk>;

/** An answer: paragraphs, with "- " lines shown as a bulleted list. */
function AnswerText({ text }: { text: string }) {
  const blocks: ({ kind: "p"; text: string } | { kind: "ul"; items: string[] })[] = [];
  for (const line of text.split("\n")) {
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const last = blocks[blocks.length - 1];
    if (bullet) {
      if (last?.kind === "ul") last.items.push(bullet[1]);
      else blocks.push({ kind: "ul", items: [bullet[1]] });
    } else if (line.trim()) {
      if (last?.kind === "p") last.text += ` ${line.trim()}`;
      else blocks.push({ kind: "p", text: line.trim() });
    } else {
      blocks.push({ kind: "p", text: "" });
    }
  }
  return (
    <div className="space-y-2 text-[15px] leading-7">
      {blocks.map((b, i) =>
        b.kind === "ul" ? (
          <ul key={i} className="space-y-1">
            {b.items.map((item, j) => (
              <li key={j} className="flex gap-2.5">
                <span className="mt-3 size-1.5 shrink-0 rounded-full bg-accent/70" />
                <span>
                  <FormattedText text={item} />
                </span>
              </li>
            ))}
          </ul>
        ) : b.text ? (
          <p key={i}>
            <FormattedText text={b.text} />
          </p>
        ) : null,
      )}
    </div>
  );
}

/** Where an answer came from: the student's notes, or general knowledge they asked for. */
function SourceBadge({ source, answer = "" }: { source: AskMode; answer?: string }) {
  // A reply that is only "your notes don't cover this" didn't come from the notes; it checked them.
  const onlyChecked = /^\s*your notes don['’]t cover/i.test(answer);
  return source === "general" ? (
    <div className="mb-2 rounded-lg border border-warn/40 bg-warn-soft/60 px-3 py-2 text-xs">
      <p className="flex items-center gap-1.5 font-medium text-ink">
        <Globe className="size-3.5 text-warn" /> General knowledge, not from your notes
      </p>
      <p className="mt-0.5 text-muted">AI can make mistakes. Check this with your textbook or teacher before relying on it.</p>
    </div>
  ) : (
    <p className="mb-1.5 flex items-center gap-1.5 text-xs text-muted">
      <BookOpenCheck className="size-3.5 text-good" /> {onlyChecked ? "Checked your notes" : "From your notes"}
    </p>
  );
}

function GeneralButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="mt-3 flex items-center gap-1.5 rounded-lg border border-warn/40 bg-surface px-3 py-1.5 text-xs transition hover:bg-warn-soft disabled:opacity-40"
    >
      <Globe className="size-3.5 text-warn" /> Answer from general knowledge
    </button>
  );
}

function QuestionBlock({ question, about }: { question: string; about?: string }) {
  return (
    <div className="rounded-xl bg-surface-2/70 px-4 py-3">
      {about && (
        <p className="mb-1 truncate text-xs text-muted">
          About: <FormattedText text={about} />
        </p>
      )}
      <p className="text-sm font-medium">
        <FormattedText text={question} />
      </p>
    </div>
  );
}

/** Ready-made questions built from this kit, for students who don't know what to ask. */
function suggestionsFor(saved: SavedKit): string[] {
  const { summary } = saved.kit;
  const out: string[] = [];
  const weak = weakTopics(saved, 1)[0];
  if (weak) out.push(`Explain ${weak.name} simply, step by step.`);
  const confused = summary.confusedTerms[0];
  if (confused) out.push(`What's the difference between ${confused.termA} and ${confused.termB}?`);
  const flow = summary.sections.find((s) => s.processFlow);
  if (flow) out.push(`Walk me through ${flow.heading.toLowerCase()} in order.`);
  const term = summary.keyTerms[0];
  if (term) out.push(`Give me an everyday analogy for ${term.term}.`);
  out.push("What are the 3 most important ideas to remember for the exam?");
  return out.slice(0, 4);
}

export function AskPanel({ saved, asker }: { saved: SavedKit; asker: Asker }) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const answers = saved.answers ?? [];
  const { pending } = asker;
  const busy = pending?.busy === true;

  function submit(question: string) {
    const q = question.trim();
    if (q.length < 3 || busy) return;
    setDraft("");
    void asker.ask(q);
    requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-semibold">
            <MessageCircleQuestion className="size-5 text-accent" /> Ask about this kit
          </h2>
          <p className="mt-1 text-sm text-muted">
            Answers come from this study kit, which was made from your notes. If your notes don&apos;t cover
            something, it says so, and you can ask for a general answer instead (clearly labelled).
          </p>
        </div>
        {answers.length > 0 && !busy && (
          <button
            onClick={() => clearAnswers(saved.id)}
            className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <Trash2 className="size-3.5" /> Clear
          </button>
        )}
      </div>

      <div className="mt-6 space-y-6">
        {answers.map((a, i) => {
          const source = a.source ?? "notes";
          const next = answers[i + 1];
          const followedUp =
            (next?.source === "general" && next.question === a.question) ||
            (pending?.mode === "general" && pending.question === a.question && i === answers.length - 1);
          return (
            <div key={a.id} className="space-y-3">
              {/* A general follow-up repeats the question just above it: don't show it twice. */}
              {!(source === "general" && answers[i - 1]?.question === a.question) && (
                <QuestionBlock question={a.question} about={a.about} />
              )}
              <div className="px-1">
                <SourceBadge source={source} answer={a.answer} />
                <AnswerText text={a.answer} />
                {source === "notes" && notesFallShort(a.answer) && !followedUp && (
                  <GeneralButton
                    disabled={busy}
                    onClick={() => void asker.ask(a.question, { about: a.about, focus: a.focus, mode: "general" })}
                  />
                )}
              </div>
            </div>
          );
        })}

        {pending && (
          <div className="space-y-3" aria-live="polite">
            {!(pending.mode === "general" && answers[answers.length - 1]?.question === pending.question) && (
              <QuestionBlock question={pending.question} about={pending.about} />
            )}
            <div className="px-1">
              {(pending.text || pending.mode === "general") && <SourceBadge source={pending.mode ?? "notes"} answer={pending.text} />}
              {pending.text && <AnswerText text={pending.text} />}
              {pending.busy && !pending.text && (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <LoaderCircle className="size-4 animate-spin text-accent" />{" "}
                  {pending.mode === "general" ? "Thinking..." : "Reading your kit..."}
                </p>
              )}
              {pending.error && (
                <div role="alert" className="mt-2 rounded-xl border border-bad/30 bg-bad-soft/60 p-3 text-sm">
                  <p>{pending.error}</p>
                  <div className="mt-2 flex gap-2">
                    <button
                      onClick={() =>
                        void asker.ask(pending.question, { about: pending.about, focus: pending.focus, mode: pending.mode })
                      }
                      className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs transition hover:bg-surface-2"
                    >
                      <RotateCw className="size-3.5" /> Try again
                    </button>
                    <button onClick={asker.dismiss} className="rounded-lg px-3 py-1.5 text-xs text-muted hover:text-ink">
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {answers.length === 0 && !pending && (
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
              <Sparkles className="size-3.5" /> Try asking
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {suggestionsFor(saved).map((s) => (
                <button
                  key={s}
                  onClick={() => submit(s)}
                  className="rounded-full border border-line bg-bg/60 px-3 py-1.5 text-left text-sm transition hover:border-accent hover:bg-accent-soft"
                >
                  <FormattedText text={s} />
                </button>
              ))}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="mt-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
      >
        <label htmlFor="ask-question" className="sr-only">
          Your question
        </label>
        <div className="flex items-end gap-2 rounded-xl border border-line bg-bg/60 p-2 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/30">
          <textarea
            id="ask-question"
            rows={2}
            value={draft}
            maxLength={MAX_QUESTION_CHARS}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit(draft);
              }
            }}
            placeholder="Ask anything about this kit, e.g. “Why does this step come first?”"
            className="min-h-11 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none"
          />
          <button
            type="submit"
            disabled={busy || draft.trim().length < 3}
            className="flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-ink transition hover:opacity-90 disabled:opacity-40"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />} Ask
          </button>
        </div>
        <p className="mt-1.5 flex justify-between text-xs text-muted">
          <span>Enter to send · Shift+Enter for a new line</span>
          <span className="tabular-nums">
            {draft.length} / {MAX_QUESTION_CHARS}
          </span>
        </p>
      </form>
    </div>
  );
}
