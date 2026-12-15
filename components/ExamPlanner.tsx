"use client";

import { useRef, useState } from "react";
import { GraduationCap, Layers, ListChecks, Pencil, Plus, Target, Trash2 } from "lucide-react";
import { examKey, removeExamPlan, saveExamPlan, type SavedKit } from "@/lib/store";
import { addDays, useToday } from "@/lib/srs";
import {
  cleanExamName,
  examDateProblem,
  examGroups,
  MAX_DAYS_AHEAD,
  MAX_EXAM_NAME_CHARS,
  planFor,
  shortDate,
  untilText,
  type ExamGroup,
  type ExamPlan,
  type PracticeSuggestion,
} from "@/lib/exam-plan";
import { FormattedText } from "./FormattedText";
import { showToast } from "./Toast";
import { dangerButton, ModalDialog, primaryButton, quietButton } from "./ModalDialog";
import type { TabId } from "./Workspace";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const PRACTICE_REASONS: Record<PracticeSuggestion["reason"], string> = {
  first: "You haven't tried one on it yet.",
  check: "A few days have passed: see how much has stuck.",
  final: "One last run before the test.",
};

const MOCK_REASONS: Record<PracticeSuggestion["reason"], string> = {
  first: "Questions from every kit, mixed like the real test.",
  check: "A few days have passed: see how much has stuck.",
  final: "One last run through everything before the test.",
};

const smallButton =
  "flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition [&_svg]:shrink-0";

/**
 * Upcoming tests on the home screen, each with today's plan, plus a way to plan one. Kits
 * planned for an upcoming test show here, not in the Today panel's own list.
 */
export function ExamPlans({
  history,
  onOpen,
  onMock,
}: {
  history: SavedKit[];
  onOpen: (id: string, tab: TabId) => void;
  /** Opens a mock exam across a test's kits (by the test's key). */
  onMock: (examKey: string) => void;
}) {
  const today = useToday();
  const [editing, setEditing] = useState<ExamGroup | "new" | null>(null);
  if (!today) return null;

  const groups = examGroups(history);
  const upcoming = groups.filter((g) => g.date >= today);
  const past = groups.filter((g) => g.date < today);

  return (
    <div className="mt-5 space-y-3">
      {upcoming.map((group) => (
        <ExamCard
          key={group.key}
          group={group}
          plan={planFor(group, today)}
          onOpen={onOpen}
          onMock={() => onMock(group.key)}
          onEdit={() => setEditing(group)}
        />
      ))}

      {past.map((group) => (
        <p key={group.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line px-4 py-3 text-sm">
          <span className="text-muted">
            Your <span className="text-ink">{group.name}</span> was on {shortDate(group.date)}. Hope it went well!
          </span>
          <button
            type="button"
            onClick={() => removeExamPlan(group)}
            className="text-accent underline underline-offset-2 hover:opacity-80"
          >
            Remove the plan
          </button>
        </p>
      ))}

      {upcoming.length === 0 ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-line px-4 py-3">
          <GraduationCap className="size-5 shrink-0 text-accent" aria-hidden />
          <p className="min-w-0 flex-1 basis-56 text-sm text-muted">
            <span className="font-medium text-ink">Got a test coming up?</span> Add its date and StudyForge plans
            each day so you&apos;ve covered everything in time.
          </p>
          <button type="button" onClick={() => setEditing("new")} className={`${smallButton} border border-line bg-surface hover:bg-surface-2`}>
            <Plus className="size-4" /> Plan a test
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="-my-1 flex items-center gap-1.5 py-1 text-xs text-muted transition hover:text-ink"
        >
          <Plus className="size-3.5" /> Plan another test
        </button>
      )}

      <ExamDialog
        open={editing !== null}
        editing={editing === "new" ? null : editing}
        history={history}
        today={today}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}

/** One upcoming test: when, how ready, and today's plan. */
function ExamCard({
  group,
  plan,
  onOpen,
  onMock,
  onEdit,
}: {
  group: ExamGroup;
  plan: ExamPlan;
  onOpen: (id: string, tab: TabId) => void;
  onMock: () => void;
  onEdit: () => void;
}) {
  // With two or more kits, practice exams are mock exams across all of them.
  const quizKits = group.kits.filter((k) => k.kit.quiz.length > 0).length;
  const mock = quizKits >= 2;
  const todo = plan.kits.filter((k) => k.due + k.newToday + k.pointsToday > 0);
  const practiceKit = plan.practice && group.kits.find((k) => k.id === plan.practice?.kitId);
  const many = group.kits.length > 1;
  const summary = [
    plan.totals.due && `${plural(plan.totals.due, "card")} to review`,
    plan.totals.newToday && `${plan.totals.newToday} new ${plan.totals.newToday === 1 ? "card" : "cards"}`,
    plan.totals.pointsToday && plural(plan.totals.pointsToday, "mastery point"),
  ].filter(Boolean);

  return (
    <article
      aria-labelledby={`exam-${group.key}`}
      className="rounded-xl border border-accent/30 bg-accent-soft/40 p-4"
    >
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-52">
          <h3 id={`exam-${group.key}`} className="flex items-center gap-2 font-semibold">
            <GraduationCap className="size-4 shrink-0 text-accent" aria-hidden />
            <span className="truncate">{group.name}</span>
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            {shortDate(group.date)} · <span className="font-medium text-ink">{untilText(plan.daysLeft)}</span>
            {many && ` · ${plural(group.kits.length, "kit")}`}
            {plan.finalReview && plan.daysLeft > 0 && " · final review"}
          </p>
        </div>
        <div className="ml-auto flex items-start gap-3">
          <Readiness percent={plan.readiness} />
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit the plan for ${group.name}`}
            title="Edit plan"
            className="-m-1.5 grid size-9 place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <Pencil className="size-4" />
          </button>
        </div>
      </div>

      <p className="mt-3 text-sm">
        {plan.daysLeft === 0 ? (
          <>
            <span className="font-medium">Good luck today!</span>{" "}
            {summary.length > 0 && <span className="text-muted">A last quick look: {summary.join(", ")}.</span>}
          </>
        ) : plan.doneToday ? (
          <span className="text-muted">
            <span className="font-medium text-ink">You&apos;re done for today.</span> Come back tomorrow for the next
            part.
          </span>
        ) : (
          <>
            <span className="font-medium">Today:</span>{" "}
            <span className="text-muted">{summary.length ? summary.join(", ") : "a practice exam"}.</span>
          </>
        )}
      </p>

      {(todo.length > 0 || practiceKit) && (
        <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
          {todo.map(({ saved, due, newToday, pointsToday }) => (
            <li key={saved.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
              <div className="min-w-0 flex-1 basis-48">
                {many && (
                  <p className="truncate text-sm font-medium">
                    <FormattedText text={saved.kit.title} />
                  </p>
                )}
                <p className="text-xs text-muted tabular-nums">
                  {[due && `${due} to review`, newToday && `${newToday} new`, pointsToday && plural(pointsToday, "mastery point")]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex gap-2">
                {due + newToday > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpen(saved.id, "flashcards")}
                    aria-label={many ? `Cards: ${saved.kit.title.replace(/\*\*/g, "")}` : undefined}
                    className={`${smallButton} bg-accent font-medium text-accent-ink hover:opacity-90`}
                  >
                    <Layers className="size-4" /> Cards
                  </button>
                )}
                {pointsToday > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpen(saved.id, "mastery")}
                    aria-label={many ? `Mastery: ${saved.kit.title.replace(/\*\*/g, "")}` : undefined}
                    className={`${smallButton} border border-line bg-surface hover:bg-surface-2`}
                  >
                    <Target className="size-4" /> Mastery
                  </button>
                )}
              </div>
            </li>
          ))}
          {practiceKit && plan.practice && (
            <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-sm font-medium">
                  {mock ? (
                    `Practice exam: all ${quizKits} kits`
                  ) : (
                    <>Practice exam{many && <>: <FormattedText text={practiceKit.kit.title} /></>}</>
                  )}
                </p>
                <p className="text-xs text-muted">
                  {(mock ? MOCK_REASONS : PRACTICE_REASONS)[plan.practice.reason]}
                </p>
              </div>
              <button
                type="button"
                onClick={mock ? onMock : () => onOpen(practiceKit.id, "quiz")}
                className={`${smallButton} border border-line bg-surface hover:bg-surface-2`}
              >
                <ListChecks className="size-4" /> {mock ? "Start practice exam" : "Take exam"}
              </button>
            </li>
          )}
        </ul>
      )}
      {mock && !plan.practice && (
        <button
          type="button"
          onClick={onMock}
          className="mt-3 flex items-center gap-1.5 text-xs text-muted transition hover:text-ink"
        >
          <ListChecks className="size-3.5" /> Take a practice exam on all {quizKits} kits
        </button>
      )}
    </article>
  );
}

/** "54% ready" with a small bar. */
function Readiness({ percent }: { percent: number }) {
  return (
    <div
      className="w-28 shrink-0 text-right"
      title="How ready you are: worked out from the cards you know, the mastery points you've passed and your latest practice exam score"
    >
      <p className="text-xs text-muted">
        <span className="text-sm font-semibold text-ink tabular-nums">{percent}%</span> ready
      </p>
      <div
        role="progressbar"
        aria-label="Readiness for this test"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"
      >
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** Plan a new test, or change or remove one. */
export function ExamDialog({
  open,
  onClose,
  editing,
  history,
  today,
  preselect,
}: {
  open: boolean;
  onClose: () => void;
  editing: ExamGroup | null;
  history: SavedKit[];
  today: string;
  /** A kit to tick to start with (planning from that kit's page). */
  preselect?: string;
}) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      labelId="exam-dialog-title"
      title={editing ? "Edit your test plan" : "Plan a test"}
      description="StudyForge will show you what to study each day, so you've covered everything by the test."
    >
      {/* Mounted only while open, so the form starts fresh each time. */}
      {open && <ExamForm editing={editing} history={history} today={today} preselect={preselect} onDone={onClose} />}
    </ModalDialog>
  );
}

type Problems = { name?: string; date?: string; kits?: string; save?: string };

const FIELD =
  "mt-1.5 block w-full rounded-lg border bg-bg/60 px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent";
const INVALID = "border-bad";

/** A field's own message, read out as soon as it appears. */
function FieldProblem({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 text-sm text-bad">
      {text}
    </p>
  );
}

function ExamForm({
  editing,
  history,
  today,
  preselect,
  onDone,
}: {
  editing: ExamGroup | null;
  history: SavedKit[];
  today: string;
  preselect?: string;
  onDone: () => void;
}) {
  const [name, setName] = useState(editing?.name ?? "");
  const [date, setDate] = useState(editing?.date ?? "");
  const [chosen, setChosen] = useState<string[]>(
    editing ? editing.kits.map((k) => k.id) : preselect ? [preselect] : history.length === 1 ? [history[0].id] : [],
  );
  // What's wrong, field by field, all at once: one press of Save shows everything to fix.
  const [problems, setProblems] = useState<Problems>({});
  // Set on the first press until the plan is stored, so a double tap saves once.
  const busy = useRef(false);
  // Fixing a field clears its own message (and any save failure); the others stay until the next save.
  const clear = (field: keyof Problems) =>
    setProblems((current) => {
      const next = { ...current };
      delete next[field];
      delete next.save;
      return next;
    });
  const edit =
    <T,>(field: keyof Problems, set: (value: T) => void) =>
    (value: T) => {
      clear(field);
      set(value);
    };

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current) return;
    const clean = cleanExamName(name);
    const found: Problems = {};
    if (!clean) found.name = "Give the test a name, like \"Biology test\".";
    const dateIssue = examDateProblem(date, today);
    if (dateIssue) found.date = dateIssue;
    if (chosen.length === 0) found.kits = "Tick at least one kit this test covers.";
    if (!clean || found.date || found.kits) {
      setProblems(found);
      // Take the student to the first thing to fix (it may be scrolled out of sight on a phone).
      const first = found.name ? "exam-name" : found.date ? "exam-date" : "exam-kits";
      document.getElementById(first)?.focus();
      return;
    }
    busy.current = true;
    // Saved in this browser (and synced to the account by the usual sync). Only a stored plan
    // closes the form and says "saved"; if the browser refuses, nothing changes and the form
    // stays open with everything still filled in.
    if (!saveExamPlan(editing, { name: clean, date }, chosen)) {
      busy.current = false;
      setProblems({
        save: "Your plan wasn't saved because your browser is out of space. Delete a kit you no longer need in History, then press Save again.",
      });
      return;
    }
    showToast(`Plan saved: ${clean} on ${shortDate(date)}.`);
    onDone();
  }

  function remove(exam: ExamGroup) {
    if (busy.current) return;
    if (!removeExamPlan(exam)) {
      setProblems({ save: "The plan couldn't be removed because your browser is out of space. Try again after deleting a kit you no longer need." });
      return;
    }
    busy.current = true;
    showToast(`Plan removed: ${exam.name}.`);
    onDone();
  }

  const toggle = (id: string) => {
    clear("kits");
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  };
  const editingKey = editing?.key;

  return (
    <form onSubmit={save} noValidate className="mt-4 space-y-4">
      <div>
        <label htmlFor="exam-name" className="text-sm font-medium">
          Test name
        </label>
        <input
          id="exam-name"
          value={name}
          onChange={(e) => edit<string>("name", setName)(e.target.value)}
          maxLength={MAX_EXAM_NAME_CHARS}
          placeholder="e.g. Biology test"
          autoComplete="off"
          aria-invalid={problems.name ? true : undefined}
          aria-describedby={problems.name ? "exam-name-problem" : undefined}
          className={`${FIELD} ${problems.name ? INVALID : "border-line"} placeholder:text-muted`}
        />
        <FieldProblem id="exam-name-problem" text={problems.name} />
      </div>
      <div>
        <label htmlFor="exam-date" className="text-sm font-medium">
          Date
        </label>
        <input
          id="exam-date"
          type="date"
          value={date}
          min={today}
          max={addDays(today, MAX_DAYS_AHEAD)}
          onChange={(e) => edit<string>("date", setDate)(e.target.value)}
          aria-invalid={problems.date ? true : undefined}
          aria-describedby={problems.date ? "exam-date-problem" : undefined}
          className={`${FIELD} ${problems.date ? INVALID : "border-line"}`}
        />
        <FieldProblem id="exam-date-problem" text={problems.date} />
      </div>
      <fieldset className="min-w-0" aria-describedby={problems.kits ? "exam-kits-problem" : undefined}>
        <legend className="text-sm font-medium">Which kits are on this test?</legend>
        <ul
          id="exam-kits"
          // Focusable only so a missing tick can take the student here.
          tabIndex={-1}
          className={`mt-1.5 max-h-56 divide-y divide-line overflow-y-auto rounded-lg border outline-none ${problems.kits ? INVALID : "border-line"}`}
        >
          {history.map((saved) => {
            const elsewhere = saved.exam && examKey(saved.exam) !== editingKey ? saved.exam : null;
            return (
              <li key={saved.id}>
                <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 text-sm hover:bg-surface-2">
                  <input
                    type="checkbox"
                    checked={chosen.includes(saved.id)}
                    onChange={() => toggle(saved.id)}
                    className="mt-0.5 size-4 shrink-0 accent-accent"
                  />
                  <span className="min-w-0">
                    <span className="block truncate">
                      <FormattedText text={saved.kit.title} />
                    </span>
                    {elsewhere && (
                      <span className="block text-xs text-muted">
                        Already in your {elsewhere.name} plan. Ticking it moves it to this test.
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        <FieldProblem id="exam-kits-problem" text={problems.kits} />
      </fieldset>

      {problems.save && (
        <p role="alert" className="rounded-lg border border-bad/40 bg-bad-soft px-3 py-2 text-sm text-bad">
          {problems.save}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center">
        {editing && (
          <button
            type="button"
            onClick={() => remove(editing)}
            className={`${dangerButton} sm:mr-auto`}
          >
            <Trash2 className="size-4" /> Remove plan
          </button>
        )}
        <button type="button" onClick={onDone} className={`${quietButton} ${editing ? "" : "sm:ml-auto"}`}>
          Cancel
        </button>
        <button type="submit" className={primaryButton}>
          {editing ? "Save changes" : "Save plan"}
        </button>
      </div>
    </form>
  );
}
