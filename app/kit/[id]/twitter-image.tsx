import { getSharedKit } from "@/lib/share-store";
import { kitShareImage, SHARE_IMAGE_SIZE, shareImage } from "@/lib/share-image";

export const alt = "A study kit shared from StudyForge";
export const size = SHARE_IMAGE_SIZE;
export const contentType = "image/png";

/** A shared kit's link preview shows its own title; a missing kit gets the usual StudyForge picture. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const kit = await getSharedKit(id).catch(() => null);
  return kit ? kitShareImage(kit) : shareImage();
}

