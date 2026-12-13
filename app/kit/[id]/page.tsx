import { Suspense } from "react";
import type { Metadata } from "next";
import { getSharedKit } from "@/lib/share-store";
import { plainTitle } from "@/lib/share-text";
import { SharedKitView, SharedKitMissing, SharedKitSkeleton } from "@/components/SharedKitView";

export async function generateMetadata({ params }: PageProps<"/kit/[id]">): Promise<Metadata> {
  const { id } = await params;
  const kit = await getSharedKit(id).catch(() => null);
  if (!kit) return { title: "Shared kit not found · StudyForge", robots: { index: false } };
  const title = `${plainTitle(kit.title)} · StudyForge shared kit`;
  // Shown under the link in group chats, next to the kit's own picture (opengraph-image.tsx).
  const description = `${kit.flashcards.length} flashcards, ${kit.quiz.length} practice questions and a summary. Open it free, no sign-up.`;
  return {
    title,
    description,
    openGraph: { title, description, siteName: "StudyForge", type: "website" },
    twitter: { card: "summary_large_image", title, description },
    robots: { index: false },
  };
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
