import { ImageResponse } from "next/og";
import { plainTitle } from "./share-text";

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };
export const SHARE_IMAGE_ALT = "StudyForge: turn your notes into a plan to pass your test";

const BG = "#f4f1ea";
const SURFACE = "#faf8f3";
const INK = "#2f343b";
const MUTED = "#6f737a";
const ACCENT = "#4f7d74";
const ACCENT_SOFT = "#e1ebe6";
const LINE = "#e4dfd4";

function Pill({ label }: { label: string }) {
  return (
    <div
      style={{
        display: "flex",
        padding: "10px 24px",
        borderRadius: 999,
        background: ACCENT_SOFT,
        color: ACCENT,
        fontSize: 26,
      }}
    >
      {label}
    </div>
  );
}

/** The picture shown when a StudyForge link is shared in a chat or on social media. */
export function shareImage() {
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: BG, padding: 56 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "100%",
            height: "100%",
            background: SURFACE,
            border: `2px solid ${LINE}`,
            borderRadius: 40,
            padding: "52px 60px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 76,
                height: 76,
                borderRadius: 20,
                background: ACCENT,
              }}
            >
              {/* graduation cap */}
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#f7f5ef" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
                <path d="M22 10v6" />
                <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
              </svg>
            </div>
            <div style={{ display: "flex", fontSize: 40, color: INK }}>StudyForge</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ display: "flex", fontSize: 64, color: INK, lineHeight: 1.1, letterSpacing: -1.5 }}>
              Turn your notes into a plan to pass your test
            </div>
            <div style={{ display: "flex", fontSize: 30, color: MUTED }}>
              From a PDF, a photo or pasted text. Free, in about a minute.
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Pill label="Summary" />
              <Pill label="Flashcards" />
              <Pill label="Practice exam" />
            </div>
            {/* Call to action */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "16px 32px",
                borderRadius: 18,
                background: ACCENT,
                color: "#f7f5ef",
                fontSize: 32,
              }}
            >
              Try it free
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#f7f5ef" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14" />
                <path d="m12 5 7 7-7 7" />
              </svg>
            </div>
          </div>
        </div>
      </div>
    ),
    SHARE_IMAGE_SIZE,
  );
}

function Logo() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 76,
          height: 76,
          borderRadius: 20,
          background: ACCENT,
        }}
      >
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#f7f5ef" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
          <path d="M22 10v6" />
          <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
        </svg>
      </div>
      <div style={{ display: "flex", fontSize: 40, color: INK }}>StudyForge</div>
    </div>
  );
}


/**
 * The picture shown when a shared kit's link is posted in a group chat: the kit's own title and
 * what's in it, so classmates see what they're opening.
 */
export function kitShareImage(kit: { title: string; flashcards: unknown[]; quiz: unknown[] }) {
  const title = plainTitle(kit.title);
  const fontSize = title.length <= 36 ? 72 : title.length <= 60 ? 60 : 50;
  const parts = [`${kit.flashcards.length} flashcards`, `${kit.quiz.length} practice questions`, "a summary"];
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: BG, padding: 56 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "100%",
            height: "100%",
            background: SURFACE,
            border: `2px solid ${LINE}`,
            borderRadius: 40,
            padding: "52px 60px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Logo />
            <Pill label="Shared study kit" />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            <div style={{ display: "flex", fontSize, color: INK, lineHeight: 1.1, letterSpacing: -1.5 }}>{title}</div>
            <div style={{ display: "flex", fontSize: 32, color: MUTED }}>{parts.join(" · ")}</div>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", fontSize: 28, color: MUTED }}>Open it on any phone or computer</div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "16px 32px",
                borderRadius: 18,
                background: ACCENT,
                color: "#f7f5ef",
                fontSize: 32,
              }}
            >
              Study it free
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#f7f5ef" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14" />
                <path d="m12 5 7 7-7 7" />
              </svg>
            </div>
          </div>
        </div>
      </div>
    ),
    SHARE_IMAGE_SIZE,
  );
}
