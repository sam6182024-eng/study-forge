"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { MessagePage, PRIMARY_ACTION, SECONDARY_ACTION } from "@/components/InfoPage";

/**
 * Shown when a page crashes while it renders, in place of a blank screen. Kits live in the
 * browser's storage, so nothing is lost: "Try again" usually brings the page straight back.
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <MessagePage
      icon={<TriangleAlert className="size-7" aria-hidden />}
      title="Something went wrong on this page"
      actions={
        <>
          <button type="button" onClick={() => retry()} className={PRIMARY_ACTION}>
            <RotateCcw className="size-4" aria-hidden /> Try again
          </button>
          {/* A full page load on purpose: if the home page is what crashed, a client-side <Link> to "/"
              can leave the broken page on screen. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className={SECONDARY_ACTION}>
            Go to the home page
          </a>
        </>
      }
    >
      Your study kits are still saved in this browser. Try again, and if it keeps happening, tell us on the{" "}
      <Link href="/contact" className="text-accent underline underline-offset-4">
        contact page
      </Link>
      .
    </MessagePage>
  );
}
