import Link from "next/link";
import { ExternalLink, Search } from "lucide-react";
import {
  ACCOUNTS_PAGE_SIZE,
  listAccounts,
  listFeedback,
  listShares,
  overview,
  ratingSummary,
  readLog,
  type FeedbackItem,
} from "@/lib/admin-data";
import type { RatingSummary } from "@/lib/rating-summary";
import { LOCALE } from "@/lib/locale";
import { blockAccount, markFeedback, removeAccount, removeFeedback, takeDownShare, unblockAccount } from "@/app/admin/actions";
import { ConfirmSubmit, LocalTime, SubmitButton } from "./AdminControls";
import { KitsChart } from "./KitsChart";
import type { DayStats, ModelStats } from "@/lib/stats";

/* Server components for each /admin tab. Plain forms and links, so everything works by keyboard
   and screen reader, and each action is a server action that re-checks the admin. */

const card = "rounded-2xl border border-line bg-surface";
const th = "px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted";
const td = "px-3 py-3 align-top";

function Tile({ label, value, note, href }: { label: string; value: number | string; note?: string; href?: string }) {
  const body = (
    <>
      <span className="text-sm text-muted">{label}</span>
      <span className="mt-1 block text-3xl font-semibold tabular-nums">{value}</span>
      {note && <span className="mt-1 block text-sm text-muted">{note}</span>}
    </>
  );
  return href ? (
    <Link href={href} className={`${card} block p-4 transition hover:border-accent`}>
      {body}
    </Link>
  ) : (
    <div className={`${card} p-4`}>{body}</div>
  );
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "–");

/** A start day's week is over (and its "came back" count final) once it is 8 days old: a week plus time zones. */
const SETTLED_AGE = 8;

/* ---------------- overview ---------------- */

export async function OverviewSection() {
  const data = await overview();
  const today = data.days[data.days.length - 1];
  const week = data.days.slice(-7);
  // New students whose first week is over, so their "came back" count won't change.
  const settled = data.days.slice(0, Math.max(0, data.days.length - SETTLED_AGE));
  const started = sum(settled.map((d) => d.started));
  const cameBack = sum(settled.map((d) => d.came_back));
  // How the answer check went on fresh kits in the last 7 days (see lib/ai/verify.ts).
  const checksOther = sum(week.map((d) => d.checks_other));
  const checksSelf = sum(week.map((d) => d.checks_self));
  const checksFailed = sum(week.map((d) => d.checks_failed));
  const checksAll = checksOther + checksSelf + checksFailed;
  return (
    <section aria-labelledby="overview-title">
      <h2 id="overview-title" className="sr-only">
        Overview
      </h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Accounts"
          value={data.accounts?.total ?? "–"}
          note={data.accounts ? `${data.accounts.newThisWeek} new this week` : undefined}
          href="/admin?tab=accounts"
        />
        <Tile label="Active this week" value={data.accounts?.activeThisWeek ?? "–"} note="Accounts that used StudyForge" />
        <Tile label="Kits made today" value={today?.kits ?? 0} note={`${sum(week.map((d) => d.kits))} in the last 7 days`} />
        <Tile
          label="New feedback"
          value={data.feedbackNew}
          note={`${data.feedbackTotal} messages and reports in total`}
          href="/admin?tab=feedback&show=new"
        />
        <Tile label="Questions answered" value={sum(week.map((d) => d.questions))} note="Last 7 days" />
        <Tile label="Reminders planned" value={data.remindersPlanned} note="Devices with a reminder coming" />
        <Tile label="Synced kits" value={data.accounts?.syncedKits ?? "–"} note="Saved in accounts" />
        <Tile
          label="Came back within a week"
          value={percent(cameBack, started)}
          note={
            started
              ? `${cameBack} of ${started} new students who started ${SETTLED_AGE}–${data.days.length - 1} days ago`
              : "No new student has finished a first week yet"
          }
        />
        <Tile label="New students" value={sum(week.map((d) => d.started))} note="Last 7 days, one per browser" />
        <Tile
          label="Hit the hourly limit"
          value={sum(week.map((d) => d.limit_hits))}
          note="Last 7 days. High? Consider raising it."
        />
        <Tile
          label="Today's kit budget"
          value={`${data.budget.used} / ${data.budget.total}`}
          note={`${sum(week.map((d) => d.budget_hits))} kits refused in the last 7 days. Resets at midnight Pacific.`}
        />
        <Tile
          label="Answers double-checked"
          value={checksAll ? percent(checksOther + checksSelf, checksAll) : "–"}
          note={
            checksAll
              ? `Last 7 days: ${checksOther} by the second model, ${checksSelf} by the writer only, ${checksFailed} not checked (${sum(week.map((d) => d.check_calls))} checker calls)`
              : "No fresh kits checked in the last 7 days"
          }
        />
      </div>

      <div className="mt-5">
        <KitsChart days={data.days} />
      </div>

      <div className={`${card} mt-5 overflow-x-auto`}>
        <table className="w-full min-w-[52rem] text-sm">
          <caption className="px-4 pt-4 text-left font-semibold">Day by day (UTC)</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className={th}>Day</th>
              <th scope="col" className={th}>Kits made</th>
              <th scope="col" className={th}>AI busy or failed</th>
              <th scope="col" className={th}>Questions</th>
              <th scope="col" className={th}>Shares</th>
              <th scope="col" className={th}>Sign-ups</th>
              <th scope="col" className={th}>Feedback</th>
              <th scope="col" className={th}>Limit hits</th>
              <th scope="col" className={th}>Budget full</th>
              <th scope="col" className={th}>New students</th>
              <th scope="col" className={th}>Came back in a week</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {[...data.days].reverse().map((d, age) => (
              <tr key={d.day} className="border-b border-line last:border-0">
                <th scope="row" className={`${td} text-left font-medium`}>{d.day}</th>
                <td className={td}>{d.kits}</td>
                <td className={td}>{d.kit_failures}</td>
                <td className={td}>{d.questions}</td>
                <td className={td}>{d.shares}</td>
                <td className={td}>{d.signups}</td>
                <td className={td}>{d.feedback}</td>
                <td className={td}>{d.limit_hits}</td>
                <td className={td}>{d.budget_hits}</td>
                <td className={td}>{d.started}</td>
                <td className={td}>
                  {d.started ? `${d.came_back} (${percent(d.came_back, d.started)})` : "–"}
                  {d.started > 0 && age < SETTLED_AGE && <span className="text-muted"> so far</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-muted">
        Daily numbers started being counted when the admin page was added. New students and comebacks started being
        counted in December 2026: a new student is a browser that studied or made a kit for the first time, and it
        came back if it was used again on a later day within a week. Students from before then aren&apos;t counted.
      </p>
      <ModelsTable days={data.days} />
    </section>
  );
}

/**
 * Outcomes per AI model over the shown days. A free model that fails often, or is slow to
 * fail, makes students wait before the next model takes over.
 */
function ModelsTable({ days }: { days: DayStats[] }) {
  const totals = new Map<string, ModelStats>();
  for (const d of days) {
    for (const [model, s] of Object.entries(d.models)) {
      const t = totals.get(model) ?? { made: 0, failed: 0, waited: 0 };
      totals.set(model, { made: t.made + s.made, failed: t.failed + s.failed, waited: t.waited + s.waited });
    }
  }
  const rows = [...totals].sort((a, b) => b[1].made - a[1].made || b[1].failed - a[1].failed);
  const all = rows.reduce((n, [, s]) => n + s.made, 0);
  return (
    <div className={`${card} mt-5 overflow-x-auto`}>
      <table className="w-full text-sm">
        <caption className="px-4 pt-4 text-left font-semibold">Which AI made the kits (last {days.length} days)</caption>
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={th}>Model</th>
            <th scope="col" className={th}>Kits made</th>
            <th scope="col" className={th}>Share</th>
            <th scope="col" className={th}>Failed tries</th>
            <th scope="col" className={th}>Avg. wait when it failed</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={5} className={`${td} text-left text-muted`}>
                No kits counted yet. Cached kits aren&apos;t counted, only ones an AI made.
              </td>
            </tr>
          ) : (
            rows.map(([model, s]) => (
              <tr key={model} className="border-b border-line last:border-0">
                <th scope="row" className={`${td} text-left font-medium break-all`}>{model}</th>
                <td className={td}>{s.made}</td>
                <td className={td}>{all ? `${Math.round((s.made / all) * 100)}%` : "–"}</td>
                <td className={td}>{s.failed}</td>
                <td className={td}>{s.failed ? `${Math.round(s.waited / s.failed)}s` : "–"}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- accounts ---------------- */

export async function AccountsSection({ query, page, adminId }: { query: string; page: number; adminId: string }) {
  const { rows, total } = await listAccounts(query, page);
  const pages = Math.max(1, Math.ceil(total / ACCOUNTS_PAGE_SIZE));
  const pageHref = (p: number) => `/admin?tab=accounts${query ? `&q=${encodeURIComponent(query)}` : ""}${p ? `&page=${p}` : ""}`;
  return (
    <section aria-labelledby="accounts-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="accounts-title" className="text-xl font-semibold">
          Accounts <span className="text-base font-normal text-muted">({total})</span>
        </h2>
        <SearchForm tab="accounts" query={query} label="Search by name or email" />
      </div>
      <p className="mt-2 text-sm text-muted">
        You see who has an account and how many kits it keeps, never what&apos;s in the kits.
      </p>

      {rows.length === 0 ? (
        <p className={`${card} mt-4 p-6 text-muted`}>{query ? "No accounts match that search." : "No accounts yet."}</p>
      ) : (
        <div className={`${card} mt-4 overflow-x-auto`}>
          <table className="w-full min-w-[52rem] text-sm">
            <caption className="sr-only">Accounts, newest first</caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={th}>Name and email</th>
                <th scope="col" className={th}>Joined</th>
                <th scope="col" className={th}>Last active</th>
                <th scope="col" className={th}>Kits</th>
                <th scope="col" className={th}>Status</th>
                <th scope="col" className={th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="border-b border-line last:border-0">
                  <th scope="row" className={`${td} text-left font-normal`}>
                    <span className="block font-medium">{a.name}</span>
                    <span className="block break-all text-muted">{a.email}</span>
                  </th>
                  <td className={td}>
                    <LocalTime iso={a.createdAt.toISOString()} dateOnly />
                  </td>
                  <td className={td}>{a.lastActive ? <LocalTime iso={a.lastActive.toISOString()} /> : "—"}</td>
                  <td className={`${td} tabular-nums`}>{a.kits}</td>
                  <td className={td}>
                    {a.banned ? (
                      <span className="rounded-full bg-bad/10 px-2.5 py-1 text-xs font-medium text-bad">Blocked</span>
                    ) : (
                      <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium">Active</span>
                    )}
                  </td>
                  <td className={td}>
                    {a.id === adminId ? (
                      <span className="text-muted">That&apos;s you</span>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <form action={a.banned ? unblockAccount : blockAccount}>
                          <input type="hidden" name="id" value={a.id} />
                          <SubmitButton label={`${a.banned ? "Unblock" : "Block"} ${a.name}`}>
                            {a.banned ? "Unblock" : "Block"}
                          </SubmitButton>
                        </form>
                        <form action={removeAccount}>
                          <input type="hidden" name="id" value={a.id} />
                          <ConfirmSubmit label={`Delete ${a.name}'s account`} confirmText="Yes, delete account and kits">
                            Delete
                          </ConfirmSubmit>
                        </form>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Account pages" className="mt-4 flex items-center justify-between text-sm">
          {page > 0 ? <Link href={pageHref(page - 1)} className="underline underline-offset-4">Previous</Link> : <span />}
          <span className="text-muted">
            Page {page + 1} of {pages}
          </span>
          {page + 1 < pages ? <Link href={pageHref(page + 1)} className="underline underline-offset-4">Next</Link> : <span />}
        </nav>
      )}
      <p className="mt-4 text-sm text-muted">
        <strong className="text-ink">Block</strong> signs the account out everywhere and stops it signing in.{" "}
        <strong className="text-ink">Delete</strong> removes the account and its synced kits for good (kits already on
        the student&apos;s devices stay there).
      </p>
    </section>
  );
}

function SearchForm({ tab, query, label }: { tab: string; query: string; label: string }) {
  return (
    <form role="search" action="/admin" className="flex gap-2">
      <input type="hidden" name="tab" value={tab} />
      <label className="sr-only" htmlFor={`${tab}-search`}>
        {label}
      </label>
      <input
        id={`${tab}-search`}
        name="q"
        defaultValue={query}
        placeholder={label}
        className="min-h-10 w-64 max-w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent"
      />
      <button type="submit" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-sm hover:bg-surface-2">
        <Search className="size-4" aria-hidden="true" /> Search
      </button>
    </form>
  );
}

/* ---------------- feedback ---------------- */

const FILTERS = [
  { id: "open", label: "To do" },
  { id: "new", label: "New" },
  { id: "handled", label: "Handled" },
  { id: "all", label: "All" },
] as const;

const REASONS: Record<string, string> = { wrong: "Wrong answer", confusing: "Confusing", "not-in-notes": "Not in my notes" };
const MOODS: Record<string, string> = { love: "Loving it", ok: "It's OK", frustrated: "Frustrated" };
const STATUS_LABEL = { new: "New", read: "Read", handled: "Handled" } as const;

export async function FeedbackSection({ show }: { show: string }) {
  const [{ items: all, total }, ratings] = await Promise.all([listFeedback(500), ratingSummary()]);
  // A rating without a comment has nothing to read or handle: it only counts in the summary.
  const items = all.filter((f) => f.type !== "rating" || f.comment);
  const filter = FILTERS.some((f) => f.id === show) ? show : "open";
  const visible = items.filter((f) =>
    filter === "all" ? true : filter === "open" ? f.status !== "handled" : f.status === filter,
  );
  const counts = {
    open: items.filter((f) => f.status !== "handled").length,
    new: items.filter((f) => f.status === "new").length,
    handled: items.filter((f) => f.status === "handled").length,
    all: items.length,
  };
  return (
    <section aria-labelledby="feedback-title">
      <RatingsPanel summary={ratings} />

      <h2 id="feedback-title" className="mt-8 text-xl font-semibold">
        Feedback and problem reports <span className="text-base font-normal text-muted">({total})</span>
      </h2>
      <nav aria-label="Filter feedback" className="mt-3 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={`/admin?tab=feedback&show=${f.id}`}
            aria-current={filter === f.id ? "page" : undefined}
            className={`min-h-10 rounded-full border px-4 py-2 text-sm ${
              filter === f.id ? "border-accent bg-accent-soft font-medium" : "border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            {f.label} ({counts[f.id]})
          </Link>
        ))}
      </nav>

      {visible.length === 0 ? (
        <p className={`${card} mt-4 p-6 text-muted`}>Nothing here. 🎉</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {visible.map((f) => (
            <FeedbackCard key={f.id} item={f} />
          ))}
        </ul>
      )}
    </section>
  );
}

const ACTIVITY_LABEL = { flashcards: "after flashcards", exam: "after a practice exam" } as const;
const oneDecimal = (n: number | null) => (n === null ? "–" : n.toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

/** The 1-5 ratings from the "How helpful was StudyForge?" popup, at a glance. */
function RatingsPanel({ summary }: { summary: RatingSummary }) {
  const most = Math.max(1, ...summary.distribution);
  return (
    <div aria-labelledby="ratings-title">
      <h2 id="ratings-title" className="text-xl font-semibold">
        Student ratings
      </h2>
      {summary.total === 0 ? (
        <p className={`${card} mt-3 p-6 text-muted`}>No ratings yet. Students are asked after their first study session.</p>
      ) : (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div className={`${card} p-4`}>
            <dl className="grid grid-cols-3 gap-3">
              <div>
                <dt className="text-sm text-muted">Ratings</dt>
                <dd className="text-2xl font-semibold tabular-nums">{summary.total}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Average</dt>
                <dd className="text-2xl font-semibold tabular-nums">
                  {oneDecimal(summary.average)}
                  <span className="text-sm font-normal text-muted"> / 5</span>
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Students</dt>
                <dd className="text-2xl font-semibold tabular-nums">{summary.students}</dd>
              </div>
            </dl>
            <p className="mt-1 text-xs text-muted">
              {summary.byActivity.flashcards} after flashcards · {summary.byActivity.exam} after a practice exam
            </p>
            <ul aria-label="Ratings from 5 down to 1" className="mt-4 grid gap-1.5">
              {[5, 4, 3, 2, 1].map((n) => {
                const count = summary.distribution[n - 1];
                return (
                  <li key={n} className="grid grid-cols-[1.5rem_1fr_2.5rem] items-center gap-2 text-sm">
                    <span className="tabular-nums text-muted">{n}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-surface-2">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${(count / most) * 100}%` }} />
                    </span>
                    <span className="text-end tabular-nums">{count}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className={`${card} p-4`}>
            <h3 className="text-sm font-medium">By week</h3>
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr className="text-start text-muted">
                  <th scope="col" className="py-1 text-start font-normal">Week of</th>
                  <th scope="col" className="py-1 text-end font-normal">Ratings</th>
                  <th scope="col" className="py-1 text-end font-normal">Average</th>
                </tr>
              </thead>
              <tbody>
                {summary.trend.map((w) => (
                  <tr key={w.start} className="border-t border-line">
                    <td className="py-1">
                      {new Date(`${w.start}T00:00:00Z`).toLocaleDateString(LOCALE, { day: "numeric", month: "short", timeZone: "UTC" })}
                    </td>
                    <td className="py-1 text-end tabular-nums">{w.count}</td>
                    <td className="py-1 text-end tabular-nums">{oneDecimal(w.average)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {summary.recentComments.length > 0 && (
            <div className={`${card} p-4 md:col-span-2`}>
              <h3 className="text-sm font-medium">Recent comments</h3>
              <ul className="mt-2 grid gap-3">
                {summary.recentComments.map((r, i) => (
                  <li key={i} className="text-sm">
                    <p className="whitespace-pre-wrap">{r.comment}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {r.rating}/5 · {ACTIVITY_LABEL[r.activity]} · <LocalTime iso={r.at} />
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FeedbackCard({ item }: { item: FeedbackItem }) {
  const heading =
    item.type === "feedback"
      ? `Feedback${item.mood ? ` · ${MOODS[item.mood]}` : ""}`
      : item.type === "rating"
        ? `Rating · ${item.rating}/5 · ${ACTIVITY_LABEL[item.activity]}`
        : `Problem report · ${REASONS[item.reason] ?? item.reason}`;
  return (
    <li className={`${card} p-4 ${item.status === "new" ? "border-l-4 border-l-accent" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{heading}</h3>
        <span className="text-sm text-muted">
          <LocalTime iso={item.at} /> · {STATUS_LABEL[item.status]}
        </span>
      </div>

      {item.type === "feedback" ? (
        <p className="mt-2 whitespace-pre-wrap">{item.message}</p>
      ) : item.type === "rating" ? (
        <p className="mt-2 whitespace-pre-wrap">{item.comment}</p>
      ) : (
        <div className="mt-2 grid gap-1.5 text-sm">
          <p>
            <span className="text-muted">Kit:</span> {item.kitTitle}
          </p>
          {item.item.kind === "card" ? (
            <>
              <p>
                <span className="text-muted">Card front:</span> {item.item.front}
              </p>
              <p>
                <span className="text-muted">Card back:</span> {item.item.back}
              </p>
            </>
          ) : (
            <>
              <p>
                <span className="text-muted">Question:</span> {item.item.question}
              </p>
              <ol className="ml-5 list-[upper-alpha]">
                {item.item.options.map((o, i) => (
                  <li key={i} className={i === (item.item as { correctIndex: number }).correctIndex ? "font-medium" : ""}>
                    {o}
                    {i === (item.item as { correctIndex: number }).correctIndex && " (marked correct)"}
                  </li>
                ))}
              </ol>
              <p>
                <span className="text-muted">Explanation:</span> {item.item.explanation}
              </p>
            </>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {item.status !== "read" && item.status !== "handled" && (
          <StatusForm id={item.id} status="read">Mark as read</StatusForm>
        )}
        {item.status !== "handled" ? (
          <StatusForm id={item.id} status="handled" tone="primary">
            Mark as handled
          </StatusForm>
        ) : (
          <StatusForm id={item.id} status="new">Move back to to-do</StatusForm>
        )}
        <form action={removeFeedback}>
          <input type="hidden" name="id" value={item.id} />
          <ConfirmSubmit confirmText="Yes, delete it">Delete</ConfirmSubmit>
        </form>
      </div>
    </li>
  );
}

function StatusForm({
  id,
  status,
  children,
  tone,
}: {
  id: string;
  status: string;
  children: React.ReactNode;
  tone?: "primary";
}) {
  return (
    <form action={markFeedback}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <SubmitButton tone={tone}>{children}</SubmitButton>
    </form>
  );
}

/* ---------------- shared links ---------------- */

/** Accepts a whole share link or just its id. */
function shareIdFrom(text: string) {
  const match = text.trim().match(/([A-Za-z0-9_-]{12})\/?$/);
  return match ? match[1] : text.trim();
}

export async function SharesSection({ query }: { query: string }) {
  const { rows, total } = await listShares(300);
  const q = query.trim();
  const id = shareIdFrom(q);
  const visible = q ? rows.filter((r) => r.id === id || r.title.toLowerCase().includes(q.toLowerCase())) : rows;
  return (
    <section aria-labelledby="shares-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="shares-title" className="text-xl font-semibold">
          Shared links <span className="text-base font-normal text-muted">({total})</span>
        </h2>
        <SearchForm tab="shares" query={query} label="Paste a link or search titles" />
      </div>
      <p className="mt-2 text-sm text-muted">
        Shared kits are public to anyone with the link. Take one down if it&apos;s inappropriate; links expire on their
        own 180 days after the last share.
      </p>

      {visible.length === 0 ? (
        <p className={`${card} mt-4 p-6 text-muted`}>{q ? "No shared link matches that." : "No shared links yet."}</p>
      ) : (
        <div className={`${card} mt-4 overflow-x-auto`}>
          <table className="w-full min-w-[40rem] text-sm">
            <caption className="sr-only">Shared links, most recently shared first</caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={th}>Kit</th>
                <th scope="col" className={th}>Cards</th>
                <th scope="col" className={th}>Last shared</th>
                <th scope="col" className={th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => (
                <tr key={s.id} className="border-b border-line last:border-0">
                  <th scope="row" className={`${td} text-left font-medium`}>
                    {s.title}
                    <span className="block font-mono text-xs font-normal text-muted">{s.id}</span>
                  </th>
                  <td className={`${td} tabular-nums`}>{s.cards}</td>
                  <td className={td}>{s.lastShared ? <LocalTime iso={s.lastShared.toISOString()} /> : "—"}</td>
                  <td className={td}>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`/kit/${s.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-sm hover:bg-surface-2"
                      >
                        Open <ExternalLink className="size-4" aria-hidden="true" />
                        <span className="sr-only">(opens in a new tab)</span>
                      </a>
                      <form action={takeDownShare}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="title" value={s.title} />
                        <ConfirmSubmit label={`Take down ${s.title}`} confirmText="Yes, take it down">
                          Take down
                        </ConfirmSubmit>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ---------------- log ---------------- */

export async function LogSection() {
  const entries = await readLog(200);
  return (
    <section aria-labelledby="log-title">
      <h2 id="log-title" className="text-xl font-semibold">
        Activity log
      </h2>
      <p className="mt-2 text-sm text-muted">Every block, deletion and take-down made from this page.</p>
      {entries.length === 0 ? (
        <p className={`${card} mt-4 p-6 text-muted`}>Nothing yet.</p>
      ) : (
        <div className={`${card} mt-4 overflow-x-auto`}>
          <table className="w-full min-w-[36rem] text-sm">
            <caption className="sr-only">Admin actions, newest first</caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={th}>When</th>
                <th scope="col" className={th}>What</th>
                <th scope="col" className={th}>On</th>
                <th scope="col" className={th}>By</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e, i) => (
                <tr key={i} className="border-b border-line last:border-0">
                  <td className={td}>
                    <LocalTime iso={e.at.toISOString()} />
                  </td>
                  <th scope="row" className={`${td} text-left font-medium`}>
                    {e.action}
                    {e.detail && <span className="block font-normal text-muted">{e.detail}</span>}
                  </th>
                  <td className={`${td} break-all`}>{e.target}</td>
                  <td className={`${td} break-all text-muted`}>{e.adminEmail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
