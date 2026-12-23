import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/InfoPage";

export const metadata: Metadata = {
  title: "About StudyForge",
  description:
    "StudyForge is a free web app that turns your notes, PDFs and photos into a summary, flashcards and a practice exam.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <InfoPage title="About StudyForge">
      <p>
        StudyForge is a free web app for students. Give it the material you need to learn (lecture slides, a
        textbook chapter, photos of handwritten notes or pasted text) and in about a minute it writes a study kit
        made from that material.
      </p>

      <h2>What&apos;s in a study kit</h2>
      <ul>
        <li>
          <strong>Summary</strong>: an overview, key takeaways and a glossary of terms.
        </li>
        <li>
          <strong>Flashcards</strong>: flip cards or type your answers, with spaced repetition so each card comes back when it&apos;s due.
        </li>
        <li>
          <strong>Practice exam</strong>: a quiz that saves your score and puts missed questions in a review pile.
        </li>
        <li>
          <strong>Mastery points</strong>: the main learning points of the material, each with a short quiz.
        </li>
        <li>
          <strong>Ask your kit</strong>: questions answered from your notes. When the notes don&apos;t cover
          something, the answer says it&apos;s from general knowledge.
        </li>
      </ul>

      <h2>How it works</h2>
      <p>
        StudyForge reads your files with AI from Google (Gemini) and other AI services on their free plans, then
        builds the kit. You don&apos;t need an account: kits are saved in your browser, where you can save a backup,
        print them as a PDF study guide or share a link your class can study from. Saved kits also open offline, and you can install
        StudyForge as an app. If you like, sign in with Google to keep your kits on all your devices.
      </p>
      <p>
        AI can make mistakes, so check anything important against your own notes. Kits made from PDFs with text or
        PowerPoint slides usually name the page or slide an answer comes from, so you know where to look. If a
        flashcard or exam question looks wrong, use the <strong>Report a problem</strong> button next to it.
      </p>

      <h2>Contact</h2>
      <p>
        Ideas, bugs or questions: send a message from the <Link href="/contact">contact page</Link>. To see what
        happens to your files, read the{" "}
        <Link href="/privacy">privacy page</Link>.
      </p>
    </InfoPage>
  );
}
