This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## AI providers and environment variables

Text kits (pasted notes, PDFs with a text layer, and Word and PowerPoint files, whose text is read in the
browser by `lib/office-text.ts`) go through a free-tier fallback chain, skipping any
provider without a key: **Groq** → **Mistral** → **OpenRouter (`:free` models)** → **Gemini** → a backup Gemini model.
A free provider that fails (rate limited, removed, or no output within 25s) is skipped for a while, so later
kits don't wait on it. Kits stream to the browser: the summary appears while flashcards and questions are
still being written.
Images and scanned PDFs need a model that can see them, so they go to the Gemini models only.

| Variable | Purpose |
| --- | --- |
| `GROQ_API_KEY` | Groq free tier (console.groq.com). Optional. `GROQ_MODEL` overrides `llama-3.3-70b-versatile`. |
| `MISTRAL_API_KEY` | Mistral free "Experiment" plan (console.mistral.ai). Optional. `MISTRAL_MODEL` overrides `mistral-small-latest`. |
| `OPENROUTER_API_KEY` | OpenRouter, free models only. Optional. `OPENROUTER_MODEL` is a comma-separated list tried in order (default `google/gemma-4-31b-it:free,google/gemma-4-26b-a4b-it:free`). Free models come and go: check openrouter.ai/models for current `:free` ids. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini free tier. Needed for images and scanned PDFs. `GEMINI_MODEL` / `GEMINI_BACKUP_MODEL` override the models. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Upstash Redis: per-visitor rate limits and the kit cache. Without them both live in process memory. |
| `RATE_LIMIT_KITS_PER_HOUR` | Kits per visitor per hour (default 6): a signed-in student, or one browser (by a random ID it sends). Cache hits don't count. |
| `RATE_LIMIT_KITS_PER_NETWORK_PER_HOUR` | Kits per network address per hour from signed-out browsers together (default 100). A school's Wi-Fi is usually one address, so this is a whole school's ceiling; signed-in students don't count against it. Questions, uploads, shares, feedback and reminders have `..._PER_NETWORK_PER_HOUR` ceilings too (see `lib/visitor-limit.ts`). |
| `DAILY_KIT_BUDGET` | Kits per day on the shared keys, for everyone together (default 400). Past it, kits are refused until midnight Pacific time, when Google's free quota resets, and students see when that is in their own time. Each kit makes about one Gemini call on each of the two models (one writes it, the other checks its answers), so set it to about 80% of the smaller of the two models' daily request limits (500 a day each on the free tier: 400). Kits with a student's own key and cache hits don't count. |
| `RATE_LIMIT_SHARES_PER_HOUR` | New share links per visitor per hour (default 20). Shared kits live in Redis for 180 days at `/kit/[id]`. |

Generated kits are cached for 30 days under a SHA-256 of the normalised text (or Google's hashes of the
uploaded files) plus the detail level, so the same notes never cost a second AI call.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Feedback, reports and analytics

- **Send feedback** (page footer) and **Report a problem** (on flashcards and quiz questions) post to `/api/feedback`, which keeps the latest 2,000 entries in Redis under `studyforge:feedback`. No IP or other identifying data is stored. A reported item is also removed from the student's own kit (a kit always keeps at least one card and one question).
- Read them with `npm run feedback` (latest 30), `npm run feedback -- 100`, or `npm run feedback -- reports`. It needs the Redis variables in `.env.local` (`vercel env pull .env.local`).
- Page views are counted by Vercel Web Analytics (no cookies). Turn it on once in the Vercel dashboard: Project → Analytics → Enable.

## Install and offline

StudyForge is installable (`app/manifest.ts`, icons in `public/icons`). A service worker (`app/sw.js/route.ts`, production only) keeps the app's files on the device so saved kits, flashcards and exams work offline. Pages are fetched network-first; hashed `/_next/static` files come from the cache; API, analytics and bot-check requests always go to the network. Each deploy (new commit SHA) gets a new cache and the old one is deleted.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
