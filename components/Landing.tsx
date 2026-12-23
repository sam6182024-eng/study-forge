"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  Check,
  ChevronDown,
  CloudUpload,
  FlaskConical,
  GraduationCap,
  HardDrive,
  Layers,
  ListChecks,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  UsersRound,
} from "lucide-react";
import { MAX_FILE_BYTES, MAX_FILES, MAX_PAGES, MAX_PASTE_CHARS, MAX_TEXT_PAGES } from "@/lib/schema";
import { SAMPLE_KIT } from "@/lib/sample-kit";
import { previewPlan, type PlanDay } from "@/lib/plan-preview";
import { useToday } from "@/lib/srs";
import { shortDate } from "@/lib/exam-plan";
import { SummaryTab } from "./SummaryTab";
import { FlipCard } from "./FlashcardsTab";
import { QuizTab } from "./QuizTab";
import { FormattedText } from "./FormattedText";
import { CREATE_LABEL } from "./InputCard";
import { LOCALE } from "@/lib/locale";

/*
 * The first-visit home page around the upload card. Every claim here must stay true of the
 * app: no invented users, ratings or testimonials, and the privacy wording follows
 * app/privacy/page.tsx. Limits come from lib/schema.ts so they can't drift.
 */

type Actions = {
  /** Scrolls to the upload card and draws attention to it. */
  onCreate: () => void;
  /** Opens the built-in sample kit. */
  onSample: () => void;
};

const MB = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;

export const primaryCta =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-[15px] font-medium text-accent-ink shadow-card transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const secondaryCta =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-5 text-[15px] font-medium text-ink shadow-card transition hover:border-accent/50 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const HERO_FACTS = [
  "PDFs, Word, slides, photos",
  "Handwritten notes work",
  "Ready in about a minute",
  "Kits saved in your browser",
];

/** Headline, value and the two calls to action, beside the upload card. */
export function HeroCopy({ onCreate, onSample }: Actions) {
  return (
    <div className="min-w-0">
      <p className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-muted shadow-card">
        <Sparkles className="size-3.5 text-accent" aria-hidden /> AI study kits made from your own notes
      </p>
      <h1
        id="hero-title"
        className="mt-5 text-[2.5rem] leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[3.5rem]"
      >
        Stop guessing what to study. <span className="text-accent">Start preparing to pass.</span>
      </h1>
      <p className="mt-5 max-w-xl text-lg leading-8 text-muted">
        Upload your notes, PDFs, or lecture slides. StudyForge turns them into summaries, flashcards,
        practice exams, and a day-by-day study plan that fits your test date.
      </p>
      <div className="mt-8 flex flex-col gap-3 min-[460px]:flex-row">
        <button type="button" onClick={onCreate} data-cta="" className={primaryCta}>
          {CREATE_LABEL} <ArrowRight className="size-4" aria-hidden />
        </button>
        <button type="button" onClick={onSample} className={secondaryCta}>
          <FlaskConical className="size-4 text-accent" aria-hidden /> Explore a sample kit
        </button>
      </div>
      <p className="mt-4 text-sm font-medium text-ink">Free to start. No sign-up required.</p>
      <ul className="mt-6 grid max-w-md grid-cols-1 gap-x-6 gap-y-2 text-sm text-muted min-[400px]:grid-cols-2">
        {HERO_FACTS.map((fact) => (
          <li key={fact} className="flex items-center gap-2">
            <Check className="size-4 shrink-0 text-accent" aria-hidden /> {fact}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Everything below the hero on a first visit. */
export function LandingSections({ onCreate, onSample, kitsPerHour }: Actions & { kitsPerHour: number }) {
  return (
    <>
      <ProductPreview onSample={onSample} />
      <Benefits />
      <HowItWorks />
      <TrustAndPrivacy />
      <Faq kitsPerHour={kitsPerHour} />
      <FinalCta onCreate={onCreate} />
    </>
  );
}

function SectionHeading({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-xs font-semibold tracking-wider text-accent uppercase">{eyebrow}</p>
      <h2 id={id} className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        {title}
      </h2>
      {children && <p className="mt-4 text-base leading-7 text-pretty text-muted sm:text-lg">{children}</p>}
    </div>
  );
}

/* ---------------- product preview ---------------- */

const PREVIEW_TABS = [
  { id: "summary", label: "Summary", icon: BookOpen },
  { id: "flashcards", label: "Flashcards", icon: Layers },
  { id: "exam", label: "Practice exam", icon: ListChecks },
  { id: "plan", label: "Study plan", icon: CalendarCheck },
] as const;

type PreviewTab = (typeof PREVIEW_TABS)[number]["id"];

/** The first parts of the sample summary: enough to show the format without a wall of text. */
const PREVIEW_SUMMARY = {
  ...SAMPLE_KIT.summary,
  sections: SAMPLE_KIT.summary.sections.slice(1, 3),
  confusedTerms: SAMPLE_KIT.summary.confusedTerms.slice(0, 1),
  memoryTricks: SAMPLE_KIT.summary.memoryTricks.slice(0, 1),
  keyTerms: SAMPLE_KIT.summary.keyTerms.slice(0, 4),
};

/** The sample kit in the app's own screens, in a frame, so students see exactly what they'll get. */
function ProductPreview({ onSample }: { onSample: () => void }) {
  const [tab, setTab] = useState<PreviewTab>("summary");
  return (
    <section aria-labelledby="preview-title" className="border-t border-line bg-surface-2/40 py-20 sm:py-28">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
        <SectionHeading id="preview-title" eyebrow="Product preview" title="See what StudyForge creates">
          This is the sample kit on photosynthesis, shown in the same screens you get for your own notes. Try the
          flashcards and answer a few questions.
        </SectionHeading>

        <div className="mt-12 overflow-hidden rounded-2xl border border-line bg-surface shadow-pop">
          <div className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-6">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
              <GraduationCap className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                <FormattedText text={SAMPLE_KIT.title} />
              </p>
              <p className="text-xs text-pretty text-muted">
                {SAMPLE_KIT.flashcards.length} flashcards · {SAMPLE_KIT.quiz.length} exam questions ·{" "}
                {SAMPLE_KIT.learningPoints.length} mastery points
              </p>
            </div>
          </div>
          <div
            role="tablist"
            aria-label="Parts of a study kit"
            className="grid grid-cols-2 gap-1 border-b border-line bg-bg/40 p-1.5 sm:flex sm:px-4"
          >
            {PREVIEW_TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                id={`preview-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={tab === id}
                aria-controls={tab === id ? "preview-panel" : undefined}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => setTab(id)}
                onKeyDown={(e) => {
                  // Arrow keys move between tabs, as in any tab list.
                  const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                  if (!step) return;
                  e.preventDefault();
                  const i = PREVIEW_TABS.findIndex((t) => t.id === tab);
                  const next = PREVIEW_TABS[(i + step + PREVIEW_TABS.length) % PREVIEW_TABS.length].id;
                  setTab(next);
                  document.getElementById(`preview-tab-${next}`)?.focus();
                }}
                className={`flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 text-sm whitespace-nowrap transition sm:justify-start ${
                  tab === id ? "bg-surface font-medium text-ink shadow-card" : "text-muted hover:bg-surface/60 hover:text-ink"
                }`}
              >
                <Icon className={`size-4 ${tab === id ? "text-accent" : ""}`} aria-hidden /> {label}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id="preview-panel"
            aria-labelledby={`preview-tab-${tab}`}
            className="min-h-[30rem] p-4 sm:p-7"
          >
            {tab === "summary" && (
              <div className="relative max-h-[34rem] overflow-hidden">
                <SummaryTab summary={PREVIEW_SUMMARY} draft />
                <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-linear-to-t from-surface to-transparent" />
              </div>
            )}
            {tab === "flashcards" && <FlashcardPreview />}
            {tab === "exam" && (
              <QuizTab kitId={null} kitTitle={SAMPLE_KIT.title} questions={SAMPLE_KIT.quiz} startWith={3} reportable={false} shortcuts={false} />
            )}
            {tab === "plan" && <PlanPreview />}
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center gap-2 text-center">
          <button type="button" onClick={onSample} className={secondaryCta}>
            <FlaskConical className="size-4 text-accent" aria-hidden /> Explore the full sample kit
          </button>
          <p className="text-xs text-muted">Opens instantly, with nothing to upload.</p>
        </div>
      </div>
    </section>
  );
}

/** A few sample cards on the app's own flip card. No keyboard shortcuts, so the page still scrolls. */
function FlashcardPreview() {
  const cards = SAMPLE_KIT.flashcards.slice(0, 5);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const go = (delta: number) => {
    setFlipped(false);
    setIndex((i) => (i + delta + cards.length) % cards.length);
  };
  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between text-sm text-muted">
        <span>Spaced repetition brings each card back when it&apos;s due.</span>
        <span className="shrink-0 tabular-nums">
          {index + 1} / {cards.length}
        </span>
      </div>
      <FlipCard card={cards[index]} flipped={flipped} onFlip={() => setFlipped((f) => !f)} />
      <div className="mt-5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => go(-1)}
          className="min-h-10 rounded-lg border border-line bg-surface px-4 text-sm transition hover:bg-surface-2"
        >
          Previous
        </button>
        <button
          type="button"
          onClick={() => go(1)}
          className="min-h-10 rounded-lg border border-line bg-surface px-4 text-sm transition hover:bg-surface-2"
        >
          Next card
        </button>
      </div>
    </div>
  );
}

const PLAN_DAYS = 7;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What one day of the plan asks for, as short chips. */
function dayTasks(d: PlanDay) {
  return [
    d.newCards > 0 && plural(d.newCards, "new card"),
    d.dueCards > 0 && `${plural(d.dueCards, "card")} to review`,
    d.points > 0 && plural(d.points, "mastery point"),
    d.practice && "Practice exam",
  ].filter((t): t is string => Boolean(t));
}

/** A week of the real planner's output for the sample kit, with the test a week from today. */
function PlanPreview() {
  const today = useToday();
  // Dates depend on the student's own clock, so the plan is only worked out in the browser.
  if (!today) return <div className="skeleton h-80" />;
  const days = previewPlan(SAMPLE_KIT, today, PLAN_DAYS);
  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-sm text-muted">
        Say your test is a week from today. Add its date and StudyForge works out each day&apos;s share, so every card
        is learned in time and reviewed once more at the end. This is the plan it makes for the sample kit:
      </p>
      <ol className="mt-5 divide-y divide-line overflow-hidden rounded-xl border border-line">
        {days.map((d, i) => {
          const tasks = dayTasks(d);
          const testDay = d.daysLeft === 0;
          return (
            <li
              key={d.day}
              className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${testDay ? "bg-accent-soft/60" : i === 0 ? "bg-bg/50" : ""}`}
            >
              <span className="w-28 shrink-0 text-sm font-medium">
                {i === 0 ? "Today" : shortDate(d.day)}
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                {testDay ? (
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                    <GraduationCap className="size-4 text-accent" aria-hidden /> Test day. Good luck!
                  </span>
                ) : tasks.length > 0 ? (
                  tasks.map((t) => (
                    <span key={t} className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs">
                      {t}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-muted">Nothing due: you&apos;re on track</span>
                )}
              </span>
              {d.finalReview && !testDay && (
                <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn">Final review</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ---------------- benefits ---------------- */

const BENEFITS = [
  {
    icon: BookOpen,
    title: "Smart summaries",
    text: "Turn long notes into short, clear study notes.",
    detail: "The big picture, the key sections, terms people mix up, memory tricks and a list of key words.",
  },
  {
    icon: Layers,
    title: "AI flashcards",
    text: "Remember the key ideas, one card at a time.",
    detail: "Each card comes back just before you'd forget it, so it sticks.",
  },
  {
    icon: ListChecks,
    title: "Practice exams",
    text: "Test yourself before the real exam.",
    detail: "Every answer is explained, and the questions you miss go to a review pile.",
  },
  {
    icon: CalendarCheck,
    title: "Your study plan",
    text: "Know what to study every day until test day.",
    detail: "Add your test date to get each day's cards, mastery points and practice exams.",
  },
];

function Benefits() {
  return (
    <section aria-labelledby="benefits-title" className="border-t border-line py-20 sm:py-28">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">
        <SectionHeading id="benefits-title" eyebrow="What you get" title="Everything you need to prepare for your exam">
          One upload gives you a complete kit, all made from your own material, so you practise exactly what your
          class covered.
        </SectionHeading>
        <ul className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {BENEFITS.map(({ icon: Icon, title, text, detail }) => (
            <li
              key={title}
              className="flex flex-col rounded-2xl border border-line bg-surface p-6 shadow-card transition hover:border-accent/40"
            >
              <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
                <Icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-5 text-base font-semibold">{title}</h3>
              <p className="mt-1.5 text-sm leading-6 text-ink">{text}</p>
              <p className="mt-3 border-t border-line pt-3 text-sm leading-6 text-muted">{detail}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------------- how it works ---------------- */

const STEPS = [
  {
    icon: CloudUpload,
    title: "Upload your notes",
    text: "Drop in a PDF, a Word document, PowerPoint slides or a photo of handwritten notes. Or paste the text.",
  },
  {
    icon: Sparkles,
    title: "Get your study kit",
    text: "StudyForge reads your material and writes a summary, flashcards, a practice exam and mastery points, usually in about a minute.",
  },
  {
    icon: GraduationCap,
    title: "Practise and prepare for your exam",
    text: "Add your test date for a day-by-day plan, review the cards that are due, and see which topics need more work.",
  },
];

function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="border-t border-line bg-surface-2/40 py-20 sm:py-28">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading id="how-title" eyebrow="How it works" title={"From notes to exam\u2011ready in three simple steps"} />
        <ol className="relative mt-14 grid gap-10 md:grid-cols-3 md:gap-8">
          {/* The line joining the steps: down the side on phones, across on wider screens. */}
          <span aria-hidden className="absolute top-6 bottom-6 left-6 w-px bg-line md:hidden" />
          <span aria-hidden className="absolute top-6 right-[16.66%] left-[16.66%] hidden h-px bg-line md:block" />
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="relative flex gap-5 md:flex-col md:items-center md:text-center">
              <span className="relative grid size-12 shrink-0 place-items-center rounded-full border border-line bg-surface text-accent shadow-card">
                <Icon className="size-5" aria-hidden />
                <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-accent text-[11px] font-semibold text-accent-ink">
                  {i + 1}
                </span>
              </span>
              <div className="min-w-0 md:mt-5">
                <h3 className="text-base font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted md:mx-auto md:max-w-xs">{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mx-auto mt-12 flex max-w-2xl items-start gap-3 rounded-2xl border border-line bg-surface p-5 text-sm leading-6 text-muted shadow-card sm:items-center">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <UsersRound className="size-5" aria-hidden />
          </span>
          <span>
            <strong className="font-semibold text-ink">Studying with classmates?</strong> Share your kit with a link or a
            QR code. They can use it free, with no sign-up.{" "}
            <a
              href="#faq-sharing"
              // Opens the answer too; not every browser opens a <details> it jumps to.
              onClick={() => document.getElementById("faq-sharing")?.setAttribute("open", "")}
              className="font-medium text-accent underline-offset-4 hover:underline"
            >
              See how
            </a>
          </span>
        </p>
      </div>
    </section>
  );
}

/* ---------------- trust and privacy ---------------- */

// Each point restates app/privacy/page.tsx. Change both together.
const TRUST = [
  {
    icon: HardDrive,
    title: "Your kits stay in your browser",
    text: "No account needed. Kits, flashcard progress and scores are saved on your device, and you can delete one or all of them from History at any time.",
  },
  {
    icon: Trash2,
    title: "Uploaded files are deleted",
    text: "PDFs and photos go from your browser straight to Google's Gemini to be read, and StudyForge deletes them as soon as your kit is made. Word and PowerPoint files are read in your browser, and only their text is sent. Your original files aren't kept.",
  },
  {
    icon: UserRound,
    title: "Signing in is optional",
    text: "Sign in with Google only if you want your kits on your other devices. StudyForge's administrator can't see what's in your kits.",
  },
  {
    icon: ShieldCheck,
    title: "Plain talk about AI",
    text: "Kits are written by AI services on their free plans, and some may use what they're sent to improve their AI. Don't upload anything private or secret.",
  },
];

function TrustAndPrivacy() {
  return (
    <section id="privacy" aria-labelledby="trust-title" className="border-t border-line py-20 sm:py-28">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <SectionHeading id="trust-title" eyebrow="Trust and privacy" title="Your notes. Your learning. Your progress.">
          Here&apos;s what happens to what you give StudyForge, in plain words.
        </SectionHeading>
        <ul className="mt-14 grid gap-4 sm:grid-cols-2">
          {TRUST.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-4 rounded-2xl border border-line bg-surface p-6 shadow-card">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                <Icon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted">{text}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-center text-sm">
          <Link
            href="/privacy"
            className="inline-flex min-h-10 items-center gap-1.5 font-medium text-accent underline-offset-4 hover:underline"
          >
            Read the full privacy page <ArrowRight className="size-4" aria-hidden />
          </Link>
        </p>
      </div>
    </section>
  );
}

/* ---------------- FAQ ---------------- */

function faqItems(kitsPerHour: number): { q: string; a: React.ReactNode; id?: string }[] {
  return [
    {
      q: "What is StudyForge?",
      a: "A free web app that turns your own study material into a study kit: a summary, flashcards, a practice exam and mastery points. Add your test date and it plans what to study each day until then.",
    },
    {
      q: "Is StudyForge free?",
      a: `Yes. There's no paid plan and no trial. To share the free AI fairly, each person can make up to ${kitsPerHour} kits an hour (on school Wi-Fi, everyone on the network shares that). Signing in with Google gives you a limit of your own, and you can add your own free Gemini API key if you need more.`,
    },
    {
      q: "Do I need an account?",
      a: "No. Open the page and make a kit; nothing asks for your name or email. Signing in with Google is optional: it keeps your kits on all your devices and gives you your own hourly limit.",
    },
    {
      id: "faq-sharing",
      q: "Can I share my kit with classmates?",
      a: (
        <>
          <p>
            Yes. Open your kit and press <strong className="font-medium text-ink">Share</strong>. Send the link to your
            class group chat, or show the QR code so classmates can scan it with their phone camera.
          </p>
          <p className="mt-2">
            They don&apos;t need an account. They can study the kit straight away, and{" "}
            <strong className="font-medium text-ink">Save to my kits</strong> keeps track of their own flashcards and
            scores. Your own progress and scores stay private. The link shows the kit as it was when you shared it and
            keeps working for at least 180 days.
          </p>
        </>
      ),
    },
    {
      q: "What file types are supported?",
      a: `PDFs, Word documents (.docx), PowerPoint slides (.pptx) and photos in PNG, JPG or WEBP. Each kit can use up to ${MAX_FILES} files and ${MAX_TEXT_PAGES} PDF pages (${MAX_PAGES} if any are photos or scans), with files up to ${MB(MAX_FILE_BYTES)} each. You can also paste up to ${MAX_PASTE_CHARS.toLocaleString(LOCALE)} characters of text. Only the text of Word and PowerPoint files is read: if the pictures matter, save the file as a PDF first. Older .doc and .ppt files need saving as .docx, .pptx or PDF.`,
    },
    {
      q: "Can I upload handwritten notes?",
      a: "Yes. Take a clear, well-lit photo of each page and upload it like any other file. Neat handwriting gives the best results, and it's worth checking names and numbers against your notes.",
    },
    {
      q: "What does my study kit include?",
      a: (
        <>
          <ul className="list-disc space-y-1 pl-5">
            <li>A summary: the big picture, key sections, terms people mix up, memory tricks and a list of key words.</li>
            <li>Flashcards that come back just before you&apos;d forget them (this is called spaced repetition).</li>
            <li>A practice exam with explanations, plus a review pile for the questions you miss.</li>
            <li>Mastery points: the main ideas, each with a short quiz.</li>
            <li>Ask your kit: questions answered from your notes.</li>
          </ul>
          <p className="mt-2">
            You can choose Cram or Standard detail, pick a style (such as exam-style questions) and name a topic to
            focus on.
          </p>
        </>
      ),
    },
    {
      q: "How long does it take to make a kit?",
      a: "Usually about a minute. The summary appears as it's written, so you can start reading before the flashcards and exam are done. Long or scanned files can take longer, and if the free AI service is busy, StudyForge waits and tries again for you.",
    },
    {
      q: "Where are my study kits saved?",
      a: "In your browser, on the device you made them on. Open them from History at the top of the page; saved kits open offline too. To use them elsewhere, sign in with Google, save a backup file, or share a link.",
    },
    {
      q: "Are my notes private?",
      a: (
        <>
          Your kits stay in your browser, and uploaded files are deleted from Google once your kit is made. But making
          a kit sends your material to AI services on their free plans, and some may use it to improve their AI, so
          don&apos;t upload anything private or secret. A finished kit is also kept on our server for 30 days, labelled
          with a code worked out from your material (not the material itself), so the same notes don&apos;t need a
          second AI call. The{" "}
          <Link href="/privacy" className="text-accent underline underline-offset-4">
            privacy page
          </Link>{" "}
          has every detail.
        </>
      ),
    },
  ];
}

function Faq({ kitsPerHour }: { kitsPerHour: number }) {
  return (
    <section id="faq" aria-labelledby="faq-title" className="border-t border-line bg-surface-2/40 py-20 sm:py-28">
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
        <SectionHeading id="faq-title" eyebrow="FAQ" title="Frequently asked questions" />
        <div className="faq mt-12 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {faqItems(kitsPerHour).map(({ q, a, id }) => (
            <details key={q} id={id} name="faq" className="group">
              <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-4 text-start text-[15px] font-medium transition hover:bg-surface-2/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-6">
                {q}
                <ChevronDown className="faq-chevron size-4 shrink-0 text-muted transition-transform" aria-hidden />
              </summary>
              <div className="px-5 pb-5 text-sm leading-6 text-muted sm:px-6">{a}</div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- final call to action ---------------- */

/**
 * Phones and tablets: a Create button pinned to the bottom of the screen, shown only while
 * none of the page's own Create buttons is in view. Wide screens get one in the header instead.
 */
export function StickyCta({ show, onCreate }: { show: boolean; onCreate: () => void }) {
  return (
    <>
      {/* Room at the end of the page, so the bar never covers the footer. */}
      <div aria-hidden className="h-20 lg:hidden" />
      <div
        inert={!show}
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur transition-transform duration-300 lg:hidden print:hidden ${
          show ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <button type="button" onClick={onCreate} className={`${primaryCta} w-full`}>
          {CREATE_LABEL} <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
    </>
  );
}

function FinalCta({ onCreate }: { onCreate: () => void }) {
  return (
    <section aria-labelledby="final-title" className="border-t border-line py-20 sm:py-28">
      <div className="mx-auto w-full max-w-4xl px-4 sm:px-6">
        <div className="rounded-3xl border border-accent/25 bg-accent-soft/60 px-6 py-14 text-center sm:px-12">
          <h2 id="final-title" className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Your next exam starts with better preparation.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-muted sm:text-lg">
            Turn your notes into a study kit made just for you, and start preparing today.
          </p>
          <button type="button" onClick={onCreate} data-cta="" className={`${primaryCta} mt-8`}>
            Create your free study kit <ArrowRight className="size-4" aria-hidden />
          </button>
          <p className="mt-4 text-sm text-muted">Free to start. No sign-up required.</p>
        </div>
      </div>
    </section>
  );
}
