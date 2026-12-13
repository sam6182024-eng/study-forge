import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/InfoPage";

export const metadata: Metadata = {
  title: "Privacy · StudyForge",
  description: "What happens to the files, notes and questions you give StudyForge, and what is stored where.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <InfoPage title="Privacy">
      <p>
        StudyForge has no accounts and doesn&apos;t ask for your name or email. This page explains what happens to
        what you give it. In short: your kits live in your browser, but making a kit sends your material to AI
        providers, so <strong>don&apos;t upload anything private or confidential</strong>.
      </p>

      <h2>Your kits stay in your browser</h2>
      <p>
        Kits, flashcard progress and exam scores are saved in your browser&apos;s storage on your device. You can
        delete one kit, or clear them all, from the History menu. Clearing your browser&apos;s site data also removes
        them.
      </p>

      <h2>Making a kit and asking questions</h2>
      <ul>
        <li>
          Pasted text, and the questions you ask about a kit, go to our server and then to an AI provider on its free
          tier: Groq, Mistral, OpenRouter or Google Gemini, depending on which one is available.
        </li>
        <li>
          Files (PDFs and photos) go from your browser straight to Google&apos;s Gemini file service, and only Gemini
          reads them. StudyForge deletes them from Google once the kit is made, or when you cancel. After a temporary
          error they&apos;re kept so a retry can use them; Google deletes any file left behind after 48 hours.
        </li>
        <li>
          Free tiers come with the providers&apos; own terms, and some allow the provider to use what&apos;s sent to
          improve their models. That&apos;s why private or confidential material shouldn&apos;t go in.
        </li>
        <li>
          So that the same notes don&apos;t cost a second AI call, a finished kit is cached on our server for 30 days,
          filed under a fingerprint (a hash) of the material it was made from. Answers to questions are cached the
          same way for 30 days. Your original files aren&apos;t kept.
        </li>
        <li>
          If you use your own Gemini API key, it&apos;s kept in this browser tab only and is gone when you close the
          tab. It&apos;s sent with each request so our server can call Gemini for you, and it&apos;s never stored.
        </li>
      </ul>

      <h2>Share links</h2>
      <p>
        When you share a kit, a copy of the kit (not your original files) is stored on our server for 180 days after
        the last time it was shared. Anyone with the link can read it, so only share it with people you mean to.
      </p>

      <h2>Flashcard reminders</h2>
      <p>
        Reminders are off unless you turn them on. When they&apos;re on, our server keeps what it needs to send one
        notification a day: your browser&apos;s push address (from Google, Mozilla, Apple or Microsoft, depending on
        your browser), the time you picked and your time zone, and, for each kit with cards you&apos;ve studied, its
        title and how many cards are due on which days. It never gets your flashcards or notes. Turning reminders off
        deletes all of it, and it&apos;s deleted on its own if you don&apos;t open StudyForge for 90 days. The
        notifications themselves go through your browser&apos;s push service.
      </p>

      <h2>Keeping the free service working</h2>
      <ul>
        <li>
          Your IP address is used to count requests per hour, so one visitor can&apos;t use up the free AI quota.
          Each count is deleted after an hour.
        </li>
        <li>
          A bot check (Vercel BotID) runs when you make a kit, upload files, ask a question, share a kit, send
          feedback or turn reminders on or off.
        </li>
        <li>Page views are counted with Vercel Web Analytics, which doesn&apos;t use cookies.</li>
      </ul>

      <h2>Feedback and problem reports</h2>
      <p>
        Feedback messages are stored without your IP address. A problem report includes the kit&apos;s title and the
        flashcard or question you flagged. Please don&apos;t put personal details in feedback.
      </p>

      <h2>Where it runs</h2>
      <p>
        StudyForge is hosted on Vercel. Shared kits, cached kits and answers, reminders, request counts and feedback are kept in
        Upstash Redis.
      </p>

      <h2>Questions</h2>
      <p>
        Send a message from the <Link href="/contact">contact page</Link>. You can also read{" "}
        <Link href="/about">about StudyForge</Link>.
      </p>
    </InfoPage>
  );
}
