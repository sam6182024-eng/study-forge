// Vercel BotID: attaches an invisible challenge to these requests so the
// server can turn away scripts before they spend the shared AI quota. No
// CAPTCHA; real visitors never see it.
import { initBotId } from "botid/client/core";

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
  ],
});
