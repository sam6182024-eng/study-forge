/**
 * What a returning student should do next, worked out from what's saved in
 * the browser: streak, cards due, exam trend and weak topics.
 */
import { examHistory, MASTERY_THRESHOLD, pointPercent, quizPercent, type SavedKit, type TopicScore } from "./store";
import { addDays, effectiveDue, type CardSchedule } from "./srs";

/** Days in a row with some studying, ending today (or yesterday, if today hasn't started yet). */
export function studyStreak(days: string[], today: string) {
  if (!today) return { streak: 0, studiedToday: false };
  const set = new Set(days);
  const studiedToday = set.has(today);
  let day = studiedToday ? today : addDays(today, -1);
  let streak = 0;
  while (set.has(day)) {
    streak++;
    day = addDays(day, -1);
  }
  return { streak, studiedToday };
}

/** Cards to review today, split into ones studied before ("due") and never-seen ones ("fresh"). */
export function cardCounts(saved: SavedKit, today: string) {
  let due = 0;
  let fresh = 0;
  if (!today) return { due, fresh };
  for (const card of saved.kit.flashcards) {
    const s: CardSchedule | undefined = saved.srs?.[card.id];
    if (!s) fresh++;
    else if (effectiveDue(s, today, saved.exam?.date) <= today) due++;
  }
  return { due, fresh };
}

/** Full-exam scores as percentages, oldest first. */
export function examScores(saved: SavedKit) {
  return examHistory(saved.quizResult)
    .map((a) => quizPercent({ ...a, missedIds: [] }))
    .filter((p): p is number => p != null);
}

export type WeakTopic = {
  name: string;
  percent: number;
  /** "exam": from exam questions tagged with this topic; "mastery": a mastery point's mini-quiz. */
  source: "exam" | "mastery";
};

/** How many recent exams count towards a topic's score. */
const RECENT_EXAMS = 3;

/** Topics scoring under the mastery threshold, weakest first. */
export function weakTopics(saved: SavedKit, limit = 3): WeakTopic[] {
  const byTopic = new Map<string, TopicScore>();
  for (const attempt of examHistory(saved.quizResult).slice(-RECENT_EXAMS)) {
    for (const [topic, score] of Object.entries(attempt.topics ?? {})) {
      const sum = byTopic.get(topic) ?? { correct: 0, total: 0 };
      byTopic.set(topic, { correct: sum.correct + score.correct, total: sum.total + score.total });
    }
  }
  const weak: WeakTopic[] = [];
  for (const [name, { correct, total }] of byTopic) {
    const percent = total > 0 ? Math.round((correct / total) * 100) : 100;
    if (percent < MASTERY_THRESHOLD) weak.push({ name, percent, source: "exam" });
  }
  const seen = new Set(weak.map((w) => w.name.toLowerCase()));
  for (const lp of saved.kit.learningPoints) {
    const percent = pointPercent(saved.mastery?.[lp.id]);
    if (percent == null || percent >= MASTERY_THRESHOLD || seen.has(lp.title.toLowerCase())) continue;
    weak.push({ name: lp.title, percent, source: "mastery" });
  }
  return weak.sort((a, b) => a.percent - b.percent).slice(0, limit);
}

/** Right answers per topic in one exam. Questions without a topic are left out. */
export function topicScores(
  questions: { id: string; topic?: string; correctIndex: number }[],
  answers: Record<string, number>,
): Record<string, TopicScore> {
  const scores: Record<string, TopicScore> = {};
  for (const q of questions) {
    if (!q.topic) continue;
    const s = (scores[q.topic] ??= { correct: 0, total: 0 });
    s.total++;
    if (answers[q.id] === q.correctIndex) s.correct++;
  }
  return scores;
}
