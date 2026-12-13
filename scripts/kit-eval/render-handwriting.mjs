/**
 * Renders the handwritten-notes test images: notes in a handwriting font on lined paper,
 * slightly rotated and unevenly lit, like a phone photo of an exercise book.
 *
 *   node scripts/kit-eval/render-handwriting.mjs <path to puppeteer-core> [chrome path]
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const [pptrPath, chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe"] = process.argv.slice(2);
const puppeteer = (await import(pathToFileURL(pptrPath).href)).default;
const corpus = new URL("./corpus/", import.meta.url);

const PAGES = {
  "handwritten-enzymes": {
    font: "'Ink Free', 'Segoe Print', cursive",
    rotate: -1.6,
    lines: [
      "Enzymes — Bio unit 2",
      "• biological catalysts = speed up reactions, not used up",
      "• made of protein, each has an active site",
      "• lock + key: substrate fits active site exactly",
      "  → enzyme-substrate complex → products released",
      "• induced fit: active site changes shape slightly",
      "• optimum temp ≈ 37°C in humans",
      "  too hot → bonds break → active site changes = DENATURED",
      "• pH: pepsin (stomach) best at pH 2, amylase pH 7",
      "• amylase: starch → maltose (saliva + pancreas)",
      "• protease: protein → amino acids",
      "• lipase: lipids → fatty acids + glycerol",
    ],
  },
  "handwritten-cold-war": {
    font: "'Segoe Print', 'Ink Free', cursive",
    rotate: 1.2,
    lines: [
      "History — Origins of the Cold War",
      "1945 Yalta (Feb) + Potsdam (Jul–Aug) conferences",
      "  - Germany split into 4 zones, Berlin too",
      "1946 Churchill 'Iron Curtain' speech (Fulton, Missouri)",
      "1947 Truman Doctrine → containment of communism",
      "     Marshall Plan: $13 billion aid to W. Europe",
      "1948–49 Berlin Blockade → Berlin Airlift (318 days)",
      "1949 NATO formed; USSR tests first atomic bomb",
      "1955 Warsaw Pact = Soviet answer to NATO",
      "Key idea: ideology clash, capitalism vs communism",
    ],
  },
};

const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 900, height: 1150, deviceScaleFactor: 1 });
for (const [name, { font, rotate, lines }] of Object.entries(PAGES)) {
  const html = `<!doctype html><html><body style="margin:0;background:#5b4a3a">
  <div style="position:absolute;inset:40px 60px;transform:rotate(${rotate}deg);
    background:repeating-linear-gradient(#fdfbf3 0 39px,#9cc1e4 39px 40px);
    box-shadow:0 10px 30px rgba(0,0,0,.45);padding:70px 40px 40px 90px;
    border-left:3px solid #e8a0a0;font-family:${font};font-size:25px;line-height:40px;color:#1e2a6e">
    ${lines.map((l, i) => `<div style="white-space:pre;${i === 0 ? "text-decoration:underline;font-size:29px" : ""}">${l}</div>`).join("")}
  </div>
  <div style="position:absolute;inset:0;background:radial-gradient(ellipse at 30% 20%,rgba(255,255,240,.18),rgba(0,0,0,.28) 85%)"></div>
  </body></html>`;
  await page.setContent(html);
  writeFileSync(new URL(`${name}.jpg`, corpus), await page.screenshot({ type: "jpeg", quality: 82 }));
  // The answer key: what the photo says, for checking kits made from it.
  writeFileSync(new URL(`${name}.answer.txt`, corpus), `${lines.map((l) => l.trim()).join("\n")}\n`);
  console.log(`rendered ${name}.jpg`);
}
await browser.close();
