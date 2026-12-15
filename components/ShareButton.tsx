"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Copy, LoaderCircle, QrCode, Send, Share2, X } from "lucide-react";
import type { StudyKit } from "@/lib/schema";
import { chatLinks, plainTitle, shareMessage } from "@/lib/share-text";
import { ModalDialog, quietButton } from "./ModalDialog";
import { deviceHeaders } from "@/lib/device-id";

type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "ready"; url: string }
  | { kind: "error"; message: string };


/** Saves the kit on the server for a read-only public link, then offers ways to share it with a class. */
export function ShareButton({ kit, className }: { kit: StudyKit; className: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [open, setOpen] = useState(false);

  async function share() {
    // The link doesn't change for the same kit: reopen the menu without asking again.
    if (state.kind === "ready") return setOpen(true);
    setState({ kind: "busy" });
    try {
      const { title, summary, flashcards, quiz, learningPoints } = kit;
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...deviceHeaders() },
        body: JSON.stringify({ kit: { title, summary, flashcards, quiz, learningPoints } }),
      });
      const json = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!res.ok || !json?.id) throw new Error(json?.error ?? "Couldn't create a share link.");
      setState({ kind: "ready", url: `${window.location.origin}/kit/${json.id}` });
      setOpen(true);
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : "Couldn't create a share link." });
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <button
        onClick={share}
        disabled={state.kind === "busy"}
        title="Share a copy of this kit with your class"
        className={className}
      >
        {state.kind === "busy" ? <LoaderCircle className="size-4 animate-spin" /> : <Share2 className="size-4" />}
        <span>
          Share<span className="hidden sm:inline"> kit</span>
        </span>
      </button>
      {state.kind === "error" && (
        <p role="alert" className="text-xs text-bad">
          {state.message}
        </p>
      )}
      {state.kind === "ready" && (
        <ShareDialog open={open} onClose={() => setOpen(false)} title={kit.title} url={state.url} />
      )}
    </div>
  );
}

const noSubscription = () => () => {};
const hasShareSheet = () => typeof navigator.share === "function";

const optionButton =
  "flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line px-3 text-sm font-medium text-ink transition hover:border-accent hover:bg-surface-2";

function ShareDialog({ open, onClose, title, url }: { open: boolean; onClose: () => void; title: string; url: string }) {
  const [copied, setCopied] = useState(false);
  const [board, setBoard] = useState(false);
  // The system share sheet (phones, some desktops) reaches every chat app the student has.
  const canShare = useSyncExternalStore(noSubscription, hasShareSheet, () => false);
  const links = chatLinks(title, url);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: the link field is selected for copying by hand.
      document.getElementById("share-link")?.focus();
    }
  }

  async function systemShare() {
    try {
      await navigator.share({ title: plainTitle(title, 200), text: shareMessage(title, url).replace(`: ${url}`, "."), url });
    } catch {
      // Closed without sharing, or not allowed: nothing to do.
    }
  }

  return (
    <>
      <ModalDialog
        open={open}
        onClose={onClose}
        labelId="share-title"
        title="Share with your class"
        description="Anyone with the link can study this kit and save their own copy. Your progress and scores stay private."
      >
        <div className="mt-4 flex gap-2">
          <input
            id="share-link"
            readOnly
            value={url}
            aria-label="Share link"
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-lg border border-line bg-bg/60 px-3 text-sm text-muted"
          />
          <button type="button" onClick={copy} className={`${optionButton} shrink-0`}>
            {copied ? <Check className="size-4 text-good" /> : <Copy className="size-4" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="mt-5 text-xs font-medium tracking-wide text-muted uppercase">Send to a group chat</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {canShare && (
            <button type="button" onClick={systemShare} className={`${optionButton} col-span-2`}>
              <Share2 className="size-4" /> Share…
            </button>
          )}
          <a href={links.whatsapp} target="_blank" rel="noopener noreferrer" className={optionButton}>
            <WhatsAppIcon /> WhatsApp
          </a>
          <a href={links.telegram} target="_blank" rel="noopener noreferrer" className={optionButton}>
            <Send className="size-4 text-[#2aabee]" /> Telegram
          </a>
        </div>
        <p className="mt-5 text-xs font-medium tracking-wide text-muted uppercase">In class</p>
        <button type="button" onClick={() => setBoard(true)} className={`${optionButton} mt-2 w-full`}>
          <QrCode className="size-4" /> Show a QR code for the board
        </button>
        <div className="mt-5 flex justify-end">
          <button type="button" onClick={onClose} className={quietButton}>
            Done
          </button>
        </div>
      </ModalDialog>
      {board && <BoardQr title={title} url={url} onClose={() => setBoard(false)} />}
    </>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 fill-[#25d366]">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3a2.6 2.6 0 0 0-.8 1.9 4.5 4.5 0 0 0 1 2.4 10.3 10.3 0 0 0 4 3.5c1.5.6 2 .7 2.8.6.4-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.2-.4Z" />
    </svg>
  );
}

/**
 * Full screen, black on white whatever the theme (so phone cameras read it from the back of a
 * classroom): the QR code, the kit's title and the link for anyone typing it in.
 */
export function BoardQr({ title, url, onClose }: { title: string; url: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [path, setPath] = useState<{ d: string; size: number } | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    let alive = true;
    // Loaded only when a QR code is shown.
    import("qrcode").then(({ create }) => {
      if (!alive) return;
      const { modules } = create(url, { errorCorrectionLevel: "M" });
      let d = "";
      for (let y = 0; y < modules.size; y++) {
        for (let x = 0; x < modules.size; x++) if (modules.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
      }
      setPath({ d, size: modules.size });
    });
    return () => {
      alive = false;
    };
  }, [url]);

  const shortUrl = url.replace(/^https?:\/\//, "");
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="board-title"
      className="m-0 h-dvh max-h-none w-dvw max-w-none bg-white p-0 text-[#111]"
    >
      <div className="flex h-full flex-col items-center justify-center gap-[3vh] p-6 text-center">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 grid size-11 place-items-center rounded-full text-[#444] hover:bg-black/5"
        >
          <X className="size-6" />
        </button>
        <h2 id="board-title" className="max-w-[90vw] text-[clamp(1.25rem,3.5vw,2.75rem)] leading-tight font-semibold text-balance">
          {plainTitle(title, 200)}
        </h2>
        <div className="aspect-square w-[min(62vh,86vw)]">
          {path ? (
            <svg
              viewBox={`-2 -2 ${path.size + 4} ${path.size + 4}`}
              role="img"
              aria-label={`QR code for ${shortUrl}`}
              shapeRendering="crispEdges"
              className="size-full"
            >
              <rect x="-2" y="-2" width={path.size + 4} height={path.size + 4} fill="#fff" />
              <path d={path.d} fill="#000" />
            </svg>
          ) : (
            <div className="grid size-full place-items-center">
              <LoaderCircle className="size-8 animate-spin text-[#666]" />
            </div>
          )}
        </div>
        <p className="text-[clamp(1rem,2.2vw,1.6rem)] text-[#333]">Scan with your phone camera to study this kit, free</p>
        <p className="font-mono text-[clamp(0.85rem,1.8vw,1.3rem)] break-all text-[#555]">{shortUrl}</p>
      </div>
    </dialog>
  );
}
