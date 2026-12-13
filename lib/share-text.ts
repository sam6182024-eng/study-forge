/** Wording for sharing a kit: chat messages, chat-app links and plain titles for previews. */

/** A kit title as plain text: no **bold** marks, $math$ signs or LaTeX commands, at most `max` characters. */
export function plainTitle(title: string, max = 90) {
  const plain = title
    .replace(/\*\*/g, "")
    .replace(/\\[a-zA-Z]+/g, "")
    .replace(/[${}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

const ABOUT = "summary, flashcards and a practice exam. Free, no sign-up";

/** The message sent to a group chat with the link. */
export function shareMessage(title: string, url: string) {
  return `Study kit for "${plainTitle(title, 200)}": ${ABOUT}: ${url}`;
}

/** Links that open a chat app with the message ready to send. */
export function chatLinks(title: string, url: string) {
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(shareMessage(title, url))}`,
    // Telegram adds the link itself, above the text.
    telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(
      `Study kit for "${plainTitle(title, 200)}": ${ABOUT}.`,
    )}`,
  };
}
