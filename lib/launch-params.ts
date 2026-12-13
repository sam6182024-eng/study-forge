/**
 * URL parameters that open the app in a particular state. They're read once on load and then
 * removed from the address bar.
 *
 * - ?open=<id>: a saved kit ("Save to my kits" on a shared link lands here).
 * - ?review=<id>: a saved kit on its Flashcards tab (tapping a flashcard reminder).
 * - ?sample: the built-in sample kit (the "Try the sample kit" app shortcut in the manifest).
 * - ?title=&text=&url=: text shared to the installed app from another app (the manifest's
 *   share_target). It lands in the paste box, ready to generate.
 */
export const LAUNCH_PARAMS = ["open", "review", "sample", "title", "text", "url"] as const;

export type Launch =
  | { kind: "open"; id: string }
  | { kind: "review"; id: string }
  | { kind: "sample" }
  | { kind: "shared"; text: string }
  | null;

export function readLaunchParams(params: URLSearchParams, maxChars: number): Launch {
  const open = params.get("open");
  if (open) return { kind: "open", id: open };
  const review = params.get("review");
  if (review) return { kind: "review", id: review };
  if (params.has("sample")) return { kind: "sample" };

  const title = params.get("title")?.trim() ?? "";
  const text = params.get("text")?.trim() ?? "";
  const url = params.get("url")?.trim() ?? "";
  // Apps often repeat the link or the title inside the text; keep each piece once.
  const parts = [title && !text.includes(title) ? title : "", text, url && !text.includes(url) ? url : ""].filter(Boolean);
  const shared = parts.join("\n\n").slice(0, maxChars);
  return shared ? { kind: "shared", text: shared } : null;
}
