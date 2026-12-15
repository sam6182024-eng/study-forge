import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/InfoPage";

export const metadata: Metadata = {
  title: "Terms of Use · StudyForge",
  description: "The rules for using StudyForge: what it is, what you can upload, fair use, and what it can't promise.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <InfoPage title="Terms of Use">
      <p>
        These terms are the rules for using StudyForge. They&apos;re written to be read, not skimmed past. By using
        StudyForge you agree to them. If you don&apos;t, please don&apos;t use it. Last updated 14 December 2026.
      </p>

      <h2>What StudyForge is</h2>
      <p>
        StudyForge turns notes you give it into a study kit: a summary, flashcards, practice exams and a study plan. It
        is free to use. An account is optional. The kits are written by AI models from other companies (see the{" "}
        <Link href="/privacy">privacy page</Link> for which ones and what they receive).
      </p>

      <h2>AI can make mistakes</h2>
      <ul>
        <li>
          Every kit is written by AI, and every answer is double-checked by a second AI model before you see it. Even
          so, a summary, flashcard or answer can still be wrong or leave something out.
        </li>
        <li>
          Use your kits to revise, not as the final word. If something disagrees with your teacher, textbook or notes,
          trust them, and use <strong>Report a problem</strong> so the item is removed.
        </li>
        <li>StudyForge isn&apos;t responsible for marks or results that depend on what a kit says.</li>
      </ul>

      <h2>What you upload</h2>
      <ul>
        <li>
          Only upload notes, slides and photos you&apos;re allowed to use for your own studying, such as your own notes
          or material your school gave you for your class.
        </li>
        <li>
          Don&apos;t upload anything private or confidential, or anything with other people&apos;s personal details.
          Making a kit sends your material to AI services.
        </li>
        <li>
          Your notes stay yours. StudyForge uses them only to make your kit, as the{" "}
          <Link href="/privacy">privacy page</Link> describes, and claims no ownership of them or of your kits.
        </li>
      </ul>

      <h2>Fair use</h2>
      <p>StudyForge is free because everyone shares the same free AI, so please:</p>
      <ul>
        <li>
          Don&apos;t try to get around the hourly or daily limits, for example by clearing your browser over and over or
          using scripts or bots.
        </li>
        <li>Don&apos;t use StudyForge to make anything illegal, hateful, or meant to harm or harass someone.</li>
        <li>Don&apos;t try to break, overload or get unauthorised access to StudyForge or its accounts.</li>
      </ul>
      <p>StudyForge may block access, remove shared kits or close accounts that break these rules.</p>

      <h2>Sharing kits</h2>
      <p>
        When you share a kit, anyone with the link can read it. Only share kits with people you mean to, and only kits
        you&apos;re allowed to share. You&apos;re responsible for what you share. StudyForge may remove a shared kit,
        for example after a complaint.
      </p>

      <h2>Young students</h2>
      <p>
        StudyForge is made for students. If you&apos;re under 13, or under the age your country sets for using online
        services on your own, use StudyForge with a parent&apos;s, guardian&apos;s or teacher&apos;s permission. Signing
        in is never needed to study.
      </p>

      <h2>Accounts</h2>
      <p>
        If you sign in, keep your Google account safe: anyone who can use it can see your kits. You can delete your
        StudyForge account, and the kits saved with it, at any time from the account menu.
      </p>

      <h2>Keep your own copy</h2>
      <p>
        Kits are saved in your browser, and in your account if you sign in. StudyForge does what it can to keep them,
        but can&apos;t promise they&apos;ll never be lost. For anything important, use <strong>Save backup</strong> to
        keep a copy.
      </p>

      <h2>Changes and availability</h2>
      <ul>
        <li>
          StudyForge is provided as it is, without guarantees that it will always be available, error-free or suited to
          a particular purpose.
        </li>
        <li>
          Features, limits and these terms may change. If paid plans are ever added, what they cost and include will be
          shown clearly before you pay, and the free version won&apos;t be taken away without notice.
        </li>
        <li>If these terms change in a way that matters, this page will say so, with a new date.</li>
      </ul>

      <h2>Questions</h2>
      <p>
        Send a message from the <Link href="/contact">contact page</Link>. See also{" "}
        <Link href="/privacy">what happens to your files and notes</Link>.
      </p>
    </InfoPage>
  );
}
