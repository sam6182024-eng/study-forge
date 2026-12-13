import type { MetadataRoute } from "next";

/** Members Next.js's Manifest type doesn't list yet; browsers that don't know them ignore them. */
type ManifestExtras = {
  /** Links to the site open in the installed app when there is one (Chromium). */
  handle_links?: "auto" | "preferred" | "not-preferred";
  /** Lets Edge pin the app in its sidebar at this width. */
  edge_side_panel?: { preferred_width?: number };
};

const ICON = { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" };

export default function manifest(): MetadataRoute.Manifest & ManifestExtras {
  return {
    id: "/",
    name: "StudyForge",
    short_name: "StudyForge",
    description: "Turn your notes into a summary, flashcards and a practice exam.",
    lang: "en",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#f4f1ea",
    theme_color: "#f4f1ea",
    categories: ["education", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Store-style previews in the install dialog (Chrome, Edge) and in app stores.
    screenshots: [
      {
        src: "/screenshots/wide-kit.png",
        sizes: "1280x800",
        type: "image/png",
        form_factor: "wide",
        label: "A study kit with its summary, flashcards, quiz and mastery tabs",
      },
      {
        src: "/screenshots/narrow-home.png",
        sizes: "824x1784",
        type: "image/png",
        form_factor: "narrow",
        label: "Upload a PDF or photo of your notes, or paste text",
      },
      {
        src: "/screenshots/narrow-kit.png",
        sizes: "824x1784",
        type: "image/png",
        form_factor: "narrow",
        label: "The summary of a study kit on a phone",
      },
    ],
    // Long-press or right-click the app icon. ?sample is read in lib/launch-params.ts.
    shortcuts: [
      { name: "New study kit", short_name: "New kit", description: "Make a kit from your notes", url: "/", icons: [ICON] },
      {
        name: "Try the sample kit",
        short_name: "Sample kit",
        description: "Open a finished kit about photosynthesis",
        url: "/?sample",
        icons: [ICON],
      },
    ],
    // "Share" from another app on a phone sends text here; it lands in the paste box.
    share_target: {
      action: "/",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
    // Opening the app while it's already open brings that window forward, so a kit
    // that's still being made isn't lost.
    launch_handler: { client_mode: ["focus-existing", "auto"] },
    // There's no app-store version to send people to instead.
    prefer_related_applications: false,
    handle_links: "auto",
    edge_side_panel: { preferred_width: 480 },
  };
}
