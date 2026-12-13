import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage } from "@/components/InfoPage";
import { FeedbackButton } from "@/components/FeedbackDialog";

export const metadata: Metadata = {
  title: "Contact · StudyForge",
  description: "How to reach StudyForge: send feedback, report a bug, or flag a wrong flashcard or exam question.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <InfoPage title="Contact">
      <p>
        StudyForge is a small, free project, and messages go through the feedback form below rather than email. It
        takes ideas, bug reports, questions about privacy and anything that was confusing.
      </p>

      <div className="rounded-2xl border border-line bg-surface p-5">
        <p className="font-medium">Send a message</p>
        <p className="mt-1 text-sm text-muted">Opens a short form. Up to 1,000 characters.</p>
        <FeedbackButton className="-ml-2 mt-2" />
      </div>

      <h2>Can I get a reply?</h2>
      <p>
        No. The form doesn&apos;t ask for your name or email, and messages are stored without your IP address, so
        there&apos;s no way to write back. That&apos;s also why you shouldn&apos;t put personal details in a message.
        Fixes and new features show up in the app itself.
      </p>

      <h2>A wrong flashcard or exam question</h2>
      <p>
        Use the <strong>Report a problem</strong> button next to the card or question instead. It sends the item along
        with the report, which makes it much easier to see what went wrong.
      </p>

      <h2>More about StudyForge</h2>
      <p>
        Read <Link href="/about">what StudyForge does</Link> and{" "}
        <Link href="/privacy">what happens to your files and notes</Link>.
      </p>
    </InfoPage>
  );
}
