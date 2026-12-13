// Vercel BotID: attaches an invisible challenge to these requests so the
// server can turn away scripts before they spend the shared AI quota. No
// CAPTCHA; real visitors never see it.
import { initBotId } from "botid/client/core";
import { z } from "zod";

// Our Content-Security-Policy forbids eval. Zod probes for it once with new Function(), which the
// browser reports as a CSP issue even though Zod catches it. jitless skips the probe.
z.config({ jitless: true });

initBotId({
  protect: [
    // Generating a kit spends the free AI quota.
    { path: "/api/generate-study-kit", method: "POST" },
    // Opens an upload session on the shared Gemini key.
    { path: "/api/uploads", method: "POST" },
    // Answering a question about a kit spends the free AI quota.
    { path: "/api/ask", method: "POST" },
    // Writes a shared kit to the database.
    { path: "/api/share", method: "POST" },
    // Stores feedback and problem reports in the database.
    { path: "/api/feedback", method: "POST" },
    // Saves or deletes a flashcard reminder (the server then sends push notifications).
    { path: "/api/reminders", method: "POST" },
    { path: "/api/reminders", method: "DELETE" },
    // Adds to the anonymous "did students come back?" count.
    { path: "/api/came-back", method: "POST" },
  ],
});
