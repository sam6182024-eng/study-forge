import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Everything the app loads comes from its own origin, except file uploads, which the browser sends
 * straight to Gemini's upload URL. AI calls happen on the server and fonts are self-hosted.
 * Inline scripts stay allowed because Next.js streams them and a nonce would turn off the
 * prerendered shell (see the Content Security Policy guide).
 * 'wasm-unsafe-eval' lets pdf.js use its WebAssembly decoders; workers come from our origin or blob:.
 */
const csp = [
  "default-src 'self'",
  // In development Vercel Analytics loads its debug script from its CDN; in production it's same-origin.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval' https://va.vercel-scripts.com" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // Uploads go from the browser straight to Gemini's resumable upload URL (see lib/upload.ts).
  "connect-src 'self' https://generativelanguage.googleapis.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  /**
   * Content negotiation for AI agents: a request that accepts text/markdown gets the home page
   * as Markdown, and a Markdown 404 where there's no page. Browsers never send that Accept value,
   * so they keep getting HTML. See the content negotiation section of the backend-for-frontend guide.
   */
  async rewrites() {
    const wantsMarkdown = [{ type: "header" as const, key: "accept", value: "(.*)text/markdown(.*)" }];
    return {
      beforeFiles: [{ source: "/", destination: "/index.md", has: wantsMarkdown }],
      afterFiles: [],
      fallback: [{ source: "/:path*", destination: "/not-found.md", has: wantsMarkdown }],
    };
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
