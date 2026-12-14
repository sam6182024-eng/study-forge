import type { Metadata } from "next";
import { StudyStudio } from "@/components/StudyStudio";
import { accountsConfigured } from "@/lib/admin-access";
import { KITS_PER_HOUR } from "@/lib/visitor-limit";
import { jsonLdScript, siteJsonLd } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function Home() {
  return (
    <>
      {/* Describes the app to search engines and AI (see the JSON-LD guide). */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(siteJsonLd()) }} />
      <StudyStudio accounts={accountsConfigured()} kitsPerHour={KITS_PER_HOUR} />
    </>
  );
}
