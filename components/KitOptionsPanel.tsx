"use client";

import { useId, useState } from "react";
import { Check, ChevronDown, SlidersHorizontal } from "lucide-react";
import { KIT_STYLE_LABELS, KIT_STYLES, MAX_FOCUS_CHARS, type KitStyle } from "@/lib/schema";

const STYLE_HINTS: Record<KitStyle, string> = {
  simple: "Plain words, every term explained",
  examples: "More cases and scenario questions",
  exam: "Worded like real exam questions",
};

/**
 * Optional ways to steer a kit, folded away by default so the page stays
 * simple: up to three style chips and a short "Focus on" topic.
 */
export function KitOptionsPanel({
  styles,
  onStylesChange,
  focus,
  onFocusChange,
  disabled,
}: {
  styles: KitStyle[];
  onStylesChange: (styles: KitStyle[]) => void;
  focus: string;
  onFocusChange: (focus: string) => void;
  disabled: boolean;
}) {
  const id = useId();
  const chosen = styles.length + (focus.trim() ? 1 : 0);
  const [open, setOpen] = useState(chosen > 0);

  const toggle = (style: KitStyle) =>
    onStylesChange(KIT_STYLES.filter((s) => (s === style ? !styles.includes(s) : styles.includes(s))));

  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-md text-xs font-medium text-muted transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        <SlidersHorizontal className="size-3.5" aria-hidden />
        Customize <span className="font-normal">(optional)</span>
        {chosen > 0 && (
          <span className="rounded-full bg-accent-soft px-1.5 text-[11px] text-ink">{chosen} on</span>
        )}
        <ChevronDown className={`size-3.5 transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <div id={`${id}-panel`} className="mt-2.5 space-y-3">
          <fieldset className="min-w-0">
            <legend className="text-xs font-medium text-muted">Style</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {KIT_STYLES.map((style) => {
                const on = styles.includes(style);
                return (
                  <button
                    key={style}
                    type="button"
                    aria-pressed={on}
                    disabled={disabled}
                    title={STYLE_HINTS[style]}
                    onClick={() => toggle(style)}
                    className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs transition disabled:opacity-60 ${
                      on
                        ? "border-accent bg-accent-soft font-medium text-ink"
                        : "border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink"
                    }`}
                  >
                    {on && <Check className="size-3" aria-hidden />}
                    {KIT_STYLE_LABELS[style]}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label htmlFor={`${id}-focus`} className="text-xs font-medium text-muted">
              Focus on
            </label>
            <input
              id={`${id}-focus`}
              type="text"
              value={focus}
              disabled={disabled}
              maxLength={MAX_FOCUS_CHARS}
              onChange={(e) => onFocusChange(e.target.value)}
              placeholder="e.g. chapter 3, or the causes of WW1"
              aria-describedby={`${id}-focus-hint`}
              autoComplete="off"
              enterKeyHint="done"
              className="mt-1.5 block w-full rounded-lg border border-line bg-bg/60 px-3 py-2 text-sm outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
            />
            <p id={`${id}-focus-hint`} className="mt-1 text-xs text-muted">
              A topic or part of your notes. Leave it empty to cover everything.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
