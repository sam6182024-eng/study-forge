/**
 * End-to-end checks of the public, machine-readable endpoints against a running site.
 * Skipped unless BASE_URL is set, e.g. (PowerShell):
 *   $env:BASE_URL = "https://study-forge-liard.vercel.app"; npm test
 * or against `next start`: BASE_URL=http://localhost:3000 npm test
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { llmsTxtProblems, markdownLinks } from "./llms-format.mjs";

const BASE = process.env.BASE_URL?.replace(/\/$/, "");
const MISSING = "/__no-such-page-check";

const get = (path, accept) => fetch(`${BASE}${path}`, { headers: accept ? { Accept: accept } : {}, redirect: "follow" });
const varyHas = (res, name) =>
  (res.headers.get("vary") ?? "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .includes(name.toLowerCase());

describe("public endpoints", { skip: BASE ? false : "set BASE_URL to check a running site" }, () => {
  test("/ with Accept: text/markdown is Markdown, with Vary: Accept", async () => {
    const res = await get("/", "text/markdown");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /^text\/markdown/);
    assert.ok(varyHas(res, "Accept"), `Vary: ${res.headers.get("vary")}`);
    const body = await res.text();
    assert.ok(body.startsWith("# StudyForge\n"));
    assert.deepEqual(llmsTxtProblems(body), []);
  });

  test("/ with Accept: text/html is still the HTML page", async () => {
    const res = await get("/", "text/html");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /^text\/html/);
    assert.match(await res.text(), /<html/);
  });

  test("a missing page with Accept: text/markdown is a 404 in Markdown with links", async () => {
    const res = await get(MISSING, "text/markdown");
    assert.equal(res.status, 404);
    assert.match(res.headers.get("content-type") ?? "", /^text\/markdown/);
    const body = await res.text();
    assert.ok(body.length >= 20);
    const links = markdownLinks(body);
    assert.ok(links.some((l) => l.endsWith("/llms.txt")));
    assert.ok(links.some((l) => l.endsWith("/sitemap.xml")));
  });

  test("a missing page in a browser is still the HTML 404", async () => {
    const res = await get(MISSING, "text/html");
    assert.equal(res.status, 404);
    assert.match(res.headers.get("content-type") ?? "", /^text\/html/);
  });

  test("/llms.txt follows the llms.txt format", async () => {
    const res = await get("/llms.txt");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /^text\/plain/);
    const body = await res.text();
    assert.deepEqual(llmsTxtProblems(body), []);
    assert.match(body, /When to use StudyForge/);
  });

  test("/robots.txt allows crawling and points at the sitemap", async () => {
    const res = await get("/robots.txt");
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.match(body, /^User-Agent: \*$/m);
    assert.match(body, /^Allow: \/$/m);
    assert.match(body, /^Disallow: \/api\/$/m);
    assert.match(body, /^Disallow: \/admin$/m);
    assert.match(body, /^Sitemap: https?:\/\/\S+\/sitemap\.xml$/m);
  });

  test("/sitemap.xml lists the public pages and each one loads", async () => {
    const res = await get("/sitemap.xml");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /xml/);
    const body = await res.text();
    assert.match(body, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    const locs = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    assert.equal(locs.length, 5); // home, about, privacy, terms, contact
    for (const loc of locs) {
      // The sitemap holds production URLs; fetch the same paths on the site under test.
      const path = new URL(loc).pathname;
      const page = await get(path, "text/html");
      assert.equal(page.status, 200, path);
    }
  });

  test("the home page has a canonical link and valid WebApplication JSON-LD", async () => {
    const html = await (await get("/", "text/html")).text();
    assert.match(html, /<link rel="canonical" href="https?:\/\/[^"]+"/);
    const script = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(script, "no JSON-LD script");
    const ld = JSON.parse(script[1]);
    assert.equal(ld["@type"], "WebApplication");
    assert.equal(ld.name, "StudyForge");
    assert.ok(ld.keywords);
  });

  test("/about, /privacy, /terms and /contact load with their own canonical links", async () => {
    for (const path of ["/about", "/privacy", "/terms", "/contact"]) {
      const res = await get(path, "text/html");
      assert.equal(res.status, 200, path);
      assert.match(await res.text(), new RegExp(`<link rel="canonical" href="[^"]+${path}"`));
    }
  });

  test("the trust pages each have at least 500 characters of text", async () => {
    // Agent-readiness checks (Is Agentic) want real About, Contact and Privacy pages.
    for (const path of ["/about", "/privacy", "/terms", "/contact"]) {
      const html = await (await get(path, "text/html")).text();
      const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? "";
      const text = main.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, "x").replace(/\s+/g, " ").trim();
      assert.ok(text.length >= 500, `${path} has ${text.length} characters`);
    }
  });

  test("the web app manifest is served and every image in it loads", async () => {
    const res = await get("/manifest.webmanifest");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /manifest\+json|json/);
    const m = await res.json();
    assert.equal(m.id, "/");
    const images = [...m.icons, ...m.screenshots, ...m.shortcuts.flatMap((s) => s.icons ?? [])];
    for (const src of new Set(images.map((i) => i.src))) {
      const img = await get(src);
      assert.equal(img.status, 200, src);
      assert.equal(img.headers.get("content-type"), "image/png", src);
    }
  });

  test("the home page carries the Google Search Console verification tag", async () => {
    const html = await (await get("/", "text/html")).text();
    assert.match(html, /<meta name="google-site-verification" content="0XHaSQRXq51DgBbf0nbkeK9t90aS3d_Gu1ynE5Xk7b4"/);
  });

  test("accounts: nobody is signed in without a session", async () => {
    const res = await get("/api/account");
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { user: null });
    assert.match(res.headers.get("cache-control") ?? "", /no-store/);
  });

  test("accounts: kit sync needs a signed-in account", async () => {
    const res = await get("/api/kits");
    // 401 when accounts are on; 503 on a deployment without the accounts database.
    assert.ok([401, 503].includes(res.status), `status ${res.status}`);
    const put = await fetch(`${BASE}/api/kits`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.ok([401, 503].includes(put.status), `PUT status ${put.status}`);
  });

  test("admin: hidden from search engines and closed to visitors", async () => {
    const res = await get("/admin");
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<meta name="robots" content="noindex, nofollow"/);
    assert.ok(
      html.includes("Sign in with the admin Google account") || html.includes("Admin isn&#x27;t set up yet") || html.includes("set up yet"),
      "asks for the admin account (or says admin isn't set up)",
    );
    assert.ok(!html.includes("Accounts</span>"), "no admin data without signing in");
  });

  test("reminders: GET gives the VAPID public key", async () => {
    const res = await get("/api/reminders");
    assert.equal(res.status, 200);
    const { publicKey } = await res.json();
    assert.match(publicKey, /^[A-Za-z0-9_-]{80,}$/);
  });

  test("reminders: a bad request is refused, never saved", async () => {
    const res = await fetch(`${BASE}/api/reminders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: { endpoint: "https://evil.example/x", keys: {} }, hour: 99 }),
    });
    // 400 from validation, or 403 when the bot check (live site) stops a script first.
    assert.ok([400, 403].includes(res.status), `status ${res.status}`);
  });

  test("reminders: the hourly job refuses calls without the cron secret", async () => {
    for (const headers of [{}, { Authorization: "Bearer wrong" }]) {
      const res = await fetch(`${BASE}/api/reminders/send`, { method: "POST", headers });
      assert.equal(res.status, 401);
    }
  });

  test("the service worker is served from the root scope", async () => {
    const res = await get("/sw.js");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /javascript/);
  });

  test("the contact page has the feedback form", async () => {
    const html = await (await get("/contact", "text/html")).text();
    assert.match(html, /Send feedback/);
    assert.match(html, /<dialog[^>]+aria-labelledby="feedback-title"/);
  });
});
