import type { DayStats } from "@/lib/stats";

/**
 * Kits made per day, as bars (one series, so no legend). Each bar has a text label for hover
 * and screen readers, and the same numbers are in the table below it.
 */
export function KitsChart({ days }: { days: DayStats[] }) {
  const max = Math.max(1, ...days.map((d) => d.kits));
  const peak = days.reduce((best, d) => (d.kits > best.kits ? d : best), days[0]);
  return (
    <figure className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">Kits made per day</span>
        <span className="text-sm text-muted">Last {days.length} days (UTC)</span>
      </figcaption>
      {days.every((d) => d.kits === 0) && (
        <p className="mt-3 text-sm text-muted">No kits made in these {days.length} days yet.</p>
      )}
      <div className="mt-4 flex h-40 items-end gap-[2px] border-b border-line" role="list" aria-label="Kits made per day">
        {days.map((d) => {
          const label = `${d.day}: ${d.kits} ${d.kits === 1 ? "kit" : "kits"}`;
          return (
            <div key={d.day} role="listitem" aria-label={label} title={label} className="group relative flex h-full flex-1 items-end">
              <div
                className="w-full rounded-t-[4px] bg-accent/80 transition group-hover:bg-accent"
                style={{ height: d.kits ? `${Math.max(3, (d.kits / max) * 100)}%` : "0" }}
              />
              {d === peak && d.kits > 0 && (
                <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-xs tabular-nums text-muted">{d.kits}</span>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted" aria-hidden="true">
        <span>{days[0]?.day.slice(5)}</span>
        <span>{days[days.length - 1]?.day.slice(5)}</span>
      </div>
    </figure>
  );
}
