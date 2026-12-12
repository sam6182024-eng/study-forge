import { Suspense } from "react";
import type { Metadata } from "next";
import { getSharedKit } from "@/lib/share-store";
import { SharedKitView, SharedKitMissing, SharedKitSkeleton } from "@/components/SharedKitView";

export async function generateMetadata({ params }: PageProps<"/kit/[id]">): Promise<Metadata> {
  const { id } = await params;
  const kit = await getSharedKit(id).catch(() => null);
  return kit
    ? {
        title: `${kit.title.replace(/\*\*|\$/g, "")} · StudyForge shared kit`,
        description: "A read-only study kit shared from StudyForge: summary, flashcards and a practice exam.",
        robots: { index: false },
      }
    : { title: "Shared kit not found · StudyForge", robots: { index: false } };
}

async function SharedKit({ params }: { params: PageProps<"/kit/[id]">["params"] }) {
  const { id } = await params;
  const kit = await getSharedKit(id).catch((error) => {
    console.error("[kit page]", error instanceof Error ? error.message : error);
    return null;
  });
  return kit ? <SharedKitView kit={kit} /> : <SharedKitMissing />;
}

/** Read-only public view of a shared kit. */
export default function SharedKitPage({ params }: PageProps<"/kit/[id]">) {
  return (
    <Suspense fallback={<SharedKitSkeleton />}>
      <SharedKit params={params} />
    </Suspense>
  );
}
