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
        You can use StudyForge without an account, and it doesn&apos;t ask for your name or email unless you choose to
        sign in. This page explains what happens to what you give it. In short: your kits live in your browser (and in
        your account, if you sign in), but making a kit sends your material to AI services, so{" "}
        <strong>don&apos;t upload anything private or confidential</strong>.
      </p>

      <h2>Your kits stay in your browser</h2>
      <p>
        Kits, flashcard progress and exam scores are saved in your browser&apos;s storage on your device. You can
        delete one kit, or clear them all, from the History menu. Clearing your browser&apos;s site data also removes
        them.
      </p>

      <h2>If you sign in (optional)</h2>
      <p>
        Signing in with Google keeps your kits on all your devices and gives you your own hourly kit limit. If you
        do:
      </p>
      <ul>
        <li>
          Google tells StudyForge your <strong>name and email address</strong>. StudyForge never sees your Google
          password, and doesn&apos;t use your Google account for anything else.
        </li>
        <li>
          Your <strong>kits, flashcard progress, exam scores and saved questions</strong> are stored with your account
          so they can sync. Up to 100 kits are kept.
        </li>
        <li>
          Each sign-in records the time, your <strong>IP address and browser type</strong>, to keep your account safe.
          These records are deleted when you sign out or after 30 days without use.
        </li>
        <li>
          StudyForge&apos;s administrator can see your name, email, when you joined and were last active, and how many
          kits your account keeps, but <strong>not what&apos;s in your kits</strong>. They can block or delete an
          account that breaks the rules, and every such action is logged.
        </li>
        <li>
          <strong>Delete account</strong> in the account menu deletes your account and every kit saved to it, right
          away. Kits already on your devices stay there until you remove them.
        </li>
      </ul>

      <h2>Making a kit and asking questions</h2>
      <ul>
        <li>
          Pasted text, and the questions you ask about a kit, go to our server and then to an AI service on its free
          plan: Groq, Mistral, OpenRouter or Google Gemini, depending on which one is available.
        </li>
        <li>
          Every new kit is then double-checked by Google Gemini: it gets the finished kit together with the text or
          files it was made from, and answers each question again to catch wrong answers. So pasted text always
          reaches Gemini too, whichever service wrote the kit.
        </li>
        <li>
          Files (PDFs and photos) go from your browser straight to Google&apos;s Gemini file service, and only Gemini
          reads them. StudyForge deletes them from Google once the kit is made, or when you cancel. After a temporary
          error they&apos;re kept so a retry can use them; Google deletes any file left behind after 48 hours.
        </li>
        <li>
          Word and PowerPoint files are opened in your browser and never uploaded. Only their text, including
          speaker notes, is sent, and it&apos;s handled like pasted text. If you add photos or scanned pages to the
          same kit, that text goes to Google&apos;s file service with them.
        </li>
        <li>
          Free plans come with each AI company&apos;s own rules, and some let the company use what&apos;s sent to
          improve its AI. That&apos;s why private or confidential material shouldn&apos;t go in.
        </li>
        <li>
          So that the same notes don&apos;t cost a second AI call, a finished kit is kept on our server for 30 days,
          labelled with a code worked out from the material it was made from (called a hash). Answers to questions
          are kept the same way for 30 days. Your original files aren&apos;t kept.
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
          Requests are counted per hour, so one visitor can&apos;t use up the free AI for everyone: per account if
          you&apos;re signed in, otherwise per browser (by a random ID your browser makes up, which says nothing about
          you) and per IP address, since a school&apos;s Wi-Fi often shares one. Each count is deleted after an hour.
        </li>
        <li>
          A bot check (Vercel BotID) runs when you make a kit, upload files, ask a question, share a kit, send
          feedback or turn reminders on or off.
        </li>
        <li>Page views are counted with Vercel Web Analytics, which doesn&apos;t use cookies.</li>
        <li>
          To see whether StudyForge helps, your browser sends an anonymous signal the first day you study or make a
          kit, and once more if you use it again within a week. It carries no ID, only the date you started, and is
          added to a daily total.
        </li>
      </ul>

      <h2>Feedback and problem reports</h2>
      <p>
        Feedback messages are stored without your IP address. A problem report includes the kit&apos;s title and the
        flashcard or question you flagged. If you rate StudyForge after studying, the rating, any comment and
        whether you&apos;d just used flashcards or a practice exam are stored with a short anonymous code (not your
        name, email or IP address), so we can tell how many different students rated. Please don&apos;t put personal
        details in feedback.
      </p>

      <h2>Where it runs</h2>
      <p>
        StudyForge is hosted on Vercel. Accounts and synced kits are kept in a Postgres database (Neon). Shared kits, saved copies of kits and answers, reminders,
        request counts, daily usage totals and feedback are kept in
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
