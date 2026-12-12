"use client";

import { useState } from "react";
import { Check, LoaderCircle, Share2 } from "lucide-react";
import type { StudyKit } from "@/lib/schema";

type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "done"; url: string; copied: boolean }
  | { kind: "error"; message: string };

/** Saves the kit on the server and copies its read-only public link. */
export function ShareButton({ kit, className }: { kit: StudyKit; className: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function share() {
    setState({ kind: "busy" });
    try {
      const { title, summary, flashcards, quiz, learningPoints } = kit;
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kit: { title, summary, flashcards, quiz, learningPoints } }),
      });
      const json = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!res.ok || !json?.id) throw new Error(json?.error ?? "Couldn't create a share link.");
      const url = `${window.location.origin}/kit/${json.id}`;
      let copied = false;
      try {
        await navigator.clipboard.writeText(url);
        copied = true;
      } catch {
        // Clipboard blocked: the link is shown for copying by hand.
      }
      setState({ kind: "done", url, copied });
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : "Couldn't create a share link." });
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <button
        onClick={share}
        disabled={state.kind === "busy"}
        title="Copy a read-only link classmates can open"
        className={className}
      >
        {state.kind === "busy" ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : state.kind === "done" && state.copied ? (
          <Check className="size-4 text-good" />
        ) : (
          <Share2 className="size-4" />
        )}
        {state.kind === "done" && state.copied ? (
          "Link copied"
        ) : (
          <span>
            Share<span className="hidden sm:inline"> Kit</span>
          </span>
        )}
      </button>
      {state.kind === "done" && (
        <input
          readOnly
          value={state.url}
          aria-label="Share link"
          onFocus={(e) => e.currentTarget.select()}
          className="w-64 max-w-[calc(100vw-4rem)] rounded-md border border-line bg-bg/60 px-2 py-1 text-xs text-muted"
        />
      )}
      {state.kind === "error" && (
        <p role="alert" className="text-xs text-bad">
          {state.message}
        </p>
      )}
    </div>
  );
}
