import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
// Before globals.css so the overrides there win.
import "katex/dist/katex.min.css";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import { InlineScript } from "@/components/InlineScript";
import { OLD_BROWSER_ID, OLD_BROWSER_MESSAGE, oldBrowserScript } from "@/lib/old-browser";
import { Toaster } from "@/components/Toast";
import { ServiceWorker } from "@/components/AppShell";
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from "@/lib/site";
import { SAMPLE_SOURCE } from "@/lib/sample-kit";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const TITLE = SITE_TITLE;
const DESCRIPTION = SITE_DESCRIPTION;

export const metadata: Metadata = {
  // Share previews and canonical links need absolute URLs.
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, siteName: "StudyForge", type: "website", url: "/" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  appleWebApp: { capable: true, title: "StudyForge", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  // Proves ownership to Google Search Console. Must stay, or the site gets un-verified.
  verification: { google: "0XHaSQRXq51DgBbf0nbkeK9t90aS3d_Gu1ynE5Xk7b4" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f1ea" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1f25" },
  ],
};

// Applies the saved theme before first paint so there is no flash.
const themeScript = `(function(){try{var t=localStorage.getItem('studyforge:theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}})();`;

// Marks a returning student (one with a kit of their own, not just the sample) before first
// paint, so the first-visit page stays hidden until the app shows their own home screen.
// StudyStudio removes the mark once it has read the kits. Keep the key and sample name in
// step with HISTORY_KEY in lib/store.ts and SAMPLE_SOURCE in lib/sample-kit.ts.
const returningScript = `(function(){try{var h=JSON.parse(localStorage.getItem('studyforge:history')||'[]');if(Array.isArray(h)&&h.some(function(k){return k&&Array.isArray(k.sourceNames)&&k.sourceNames.indexOf(${JSON.stringify(SAMPLE_SOURCE)})<0})){document.documentElement.setAttribute('data-kits','')}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <InlineScript html={themeScript} />
        <InlineScript html={returningScript} />
        <InlineScript html={oldBrowserScript} />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        {/* Shown by oldBrowserScript only in browsers too old for StudyForge. Plain styles, since the theme may not load there. */}
        <div
          id={OLD_BROWSER_ID}
          role="alert"
          hidden
          suppressHydrationWarning
          style={{ background: "#fde68a", color: "#1b1f25", padding: "12px 16px", font: "15px/1.45 system-ui, sans-serif", textAlign: "center" }}
        >
          {OLD_BROWSER_MESSAGE}
        </div>
        {children}
        <Toaster />
        <ServiceWorker />
        {/* Page views only: no cookies, no personal data. */}
        <Analytics />
      </body>
    </html>
  );
}
