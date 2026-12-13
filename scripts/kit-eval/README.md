# Kit quality tests

Makes kits from the test material in `corpus/` with each AI model, using the app's own prompt,
schema, clean-up and time limits, then scores them. Results go to `eval-results/` (not committed).

```sh
npm run eval -- --out=eval-results/today                 # every file x every model (see CANDIDATES in run.mjs)
npm run eval -- --models=gemini-3.5-flash-lite --items=tiny-osmosis,math-quadratic --out=eval-results/quick
npm run eval:judge -- --out=eval-results/today          # automatic checks + an AI marker (Gemini Flash)
npm run eval:report -- --out=eval-results/today         # table per model, disputed answers -> report.md
node scripts/kit-eval/novel.mjs eval-results/today --list  # numbers and names a kit teaches that the notes don't contain
```

Options: `--detail=cram`, `--counts=off` (the old prompt without exact counts), `--limits=none`
(no time limits, to judge slow models' content). A run skips kits it already made, so it can resume.

Notes:
- Everything uses the free Gemini key in `.env.local`, which has daily limits per model. A full run
  makes about 80 kits; the marker needs one call per kit. Spread big runs over days.
- Gemma runs on Google's native API here; production reaches it through OpenRouter, so its speed
  (not its content) differs from production's.
- The marker is lenient (it rates almost everything 5/5). Its useful signal is answering each quiz
  question without the key: read every disputed answer yourself.
