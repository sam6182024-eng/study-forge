import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FlaskConical, MapPinOff } from "lucide-react";
import { MessagePage, PRIMARY_ACTION, SECONDARY_ACTION } from "@/components/InfoPage";

export const metadata: Metadata = {
  title: "Page not found · StudyForge",
  robots: { index: false },
};

/** Any address StudyForge doesn't have. */
export default function NotFound() {
  return (
    <MessagePage
      icon={<MapPinOff className="size-7" aria-hidden />}
      title="This page doesn't exist"
      actions={
        <>
          <Link href="/" className={PRIMARY_ACTION}>
            Go to StudyForge <ArrowRight className="size-4" aria-hidden />
          </Link>
          <Link href="/?sample" className={SECONDARY_ACTION}>
            <FlaskConical className="size-4 text-accent" aria-hidden /> Try the sample kit
          </Link>
        </>
      }
    >
      The link may be mistyped or out of date. Your study kits are safe: they open from History on the home page.
    </MessagePage>
  );
}
