import { normaliseLearningPoints, storedKitSchema, upgradeStoredKit, type StudyKit } from "./schema";

/** A filesystem-safe file name based on the deck title. */
export function fileNameFor(title: string, suffix: string) {
  const base = title
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .replace(/[. ]+$/, "");
  return `${base || "Study Kit"}${suffix}`;
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Downloads the study kit (title, summary, flashcards, quiz, learning points) as JSON. */
export function exportKitJson(kit: StudyKit) {
  const { title, summary, flashcards, quiz, learningPoints } = kit;
  const json = JSON.stringify({ title, summary, flashcards, quiz, learningPoints }, null, 2);
  downloadBlob(new Blob([json], { type: "application/json" }), fileNameFor(title, ".json"));
}

/**
 * Parses and validates an imported file. Accepts a bare kit, or an object that
 * wraps it in a `kit` field. Throws an Error with a readable message.
 */
export function parseImportedKit(text: string): StudyKit {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a StudyForge backup.");
  }
  if (data && typeof data === "object" && "kit" in data && !("title" in data)) {
    data = (data as { kit: unknown }).kit;
  }

  // storedKitSchema also accepts older exports that have no learning points.
  const result = storedKitSchema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue.path.length ? issue.path.join(".") : "file";
    throw new Error(`Not a valid StudyForge kit (${where}: ${issue.message}).`);
  }

  const kit = upgradeStoredKit(result.data);
  const bad = kit.quiz.findIndex((q) => q.correctIndex >= q.options.length);
  if (bad !== -1) {
    throw new Error(
      `Not a valid StudyForge kit (quiz.${bad}.correctIndex points past the last option).`,
    );
  }

  // Ids drive review flags and quiz results, so make sure they are unique.
  const unique = (ids: string[]) => new Set(ids).size === ids.length;
  // Learning points get the same cleanup as freshly generated kits.
  return normaliseLearningPoints({
    ...kit,
    flashcards: unique(kit.flashcards.map((c) => c.id))
      ? kit.flashcards
      : kit.flashcards.map((c, i) => ({ ...c, id: `f${i + 1}` })),
    quiz: unique(kit.quiz.map((q) => q.id))
      ? kit.quiz
      : kit.quiz.map((q, i) => ({ ...q, id: `q${i + 1}` })),
  });
}
