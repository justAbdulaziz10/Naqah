// Renders the social share image (Open Graph, LinkedIn, X) from the real landing:
// the night phone mid-call beside the NAQAH lockup and promise, in the landing's dusk palette.
//
// Usage:
//   npx next dev -p 3630                         # any running dev server of this checkout
//   node scripts/render-og-image.mjs             # OG_BASE=http://localhost:3630 by default
//
// Steps: open /ar, answer the sample call («رد»), wait for Ahmed's answer about Wadha, capture the phone
// (transparent corners, 2x), then lay it out with the brand fonts the site already loads (Alexandria for
// Arabic, Montserrat for Latin) and write a palette PNG to opengraph-image.png and twitter-image.png.
// Also writes a 520px preview to $OG_PREVIEW when set, to check the LinkedIn thumbnail size.
// Needs Google Chrome (Playwright channel "chrome"); set CHROMIUM_PATH to use another Chromium.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const BASE = process.env.OG_BASE ?? "http://localhost:3630";
const OUT = ["src/app/[locale]/opengraph-image.png", "src/app/[locale]/twitter-image.png"];
const camel = readFileSync("src/components/brand/CamelMark.tsx", "utf8").match(/CAMEL_PATH =\s*"([^"]+)"/)[1];

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: "chrome" },
);

// 1. The phone, from the landing, mid-call.
const live = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
await live.goto(`${BASE}/ar`, { waitUntil: "networkidle", timeout: 120_000 });
const answerKey = live.getByRole("button", { name: "رد" }).first();
await answerKey.scrollIntoViewIfNeeded();
await answerKey.click();
await live.waitForFunction(
  () => [...document.querySelectorAll(".ph-bubble")].some((bubble) => bubble.textContent.includes("وضحة")),
  null,
  { timeout: 60_000 },
);
await live.evaluate(() => {
  const frame = document.querySelector("[data-phone-frame]");
  // Only the phone: no page header over it, no page behind its rounded corners, no demo-only pill.
  for (let node = frame.parentElement; node; node = node.parentElement) node.style.background = "transparent";
  const style = document.createElement("style");
  style.textContent = `header{display:none!important} [data-phone-frame] button.rounded-full{visibility:hidden}
    .ph-chat > p[aria-hidden]{visibility:hidden} .ph-line{animation:none!important}`;
  document.head.append(style);
});
await live.waitForTimeout(400);
const phone = await live.locator("[data-phone-frame]").first().screenshot({ omitBackground: true, animations: "disabled" });

// 2. The share image.
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(`${BASE}/ar`, { waitUntil: "networkidle" });
await page.evaluate(
  ({ camel, phone }) => {
    document.documentElement.setAttribute("dir", "rtl");
    document.body.innerHTML = `
  <style>
    .og{position:fixed;inset:0;overflow:hidden;color:#f6eee0;font-family:var(--font-montserrat);
      background:
        radial-gradient(520px 420px at 250px 330px, rgba(216,173,108,.26), transparent 70%),
        radial-gradient(900px 300px at 50% 118%, rgba(216,121,58,.16), transparent 70%),
        linear-gradient(180deg,#1d1611 0%,#241b15 58%,#2a2019 100%)}
    .ar{font-family:var(--font-alexandria)}
    .phone{position:absolute;left:84px;top:48px;width:340px;filter:drop-shadow(0 30px 50px rgba(0,0,0,.55))}
    .col{position:absolute;right:96px;top:64px;width:640px;height:500px;display:flex;flex-direction:column;
      align-items:flex-end;text-align:right}
    .lockup{display:flex;align-items:center;gap:18px;direction:ltr}
    .rule{flex:none;width:72px;height:2px;background:#b68a58;opacity:.75;margin:30px 0 26px}
  </style>
  <div class="og">
    <img class="phone" src="data:image/png;base64,${phone}" alt="">
    <div class="col">
      <div class="lockup">
        <span style="font-size:30px;font-weight:700;letter-spacing:.16em;color:#f6eee0">NAQAH</span>
        <span class="ar" style="font-size:34px;font-weight:600;color:#d8ad6c">ناقة</span>
        <svg viewBox="0 0 990 767" style="height:50px;width:65px;fill:#b68a58"><g transform="translate(0,767) scale(0.1,-0.1)"><path d="${camel}"/></g></svg>
      </div>
      <div style="margin-top:auto">
        <div class="ar" style="font-size:88px;font-weight:700;line-height:1.22;color:#fffaf1">اطمئنان،<br>دون انشغال</div>
        <div style="direction:ltr;white-space:nowrap;font-size:31px;font-weight:500;color:#d8ad6c;margin-top:14px">Peace of mind, without the busyness.</div>
      </div>
      <div class="rule"></div>
      <div class="ar" style="font-size:27px;font-weight:500;color:#efe7d6">مساعد صوتي لعزب الإبل</div>
      <div style="direction:ltr;font-size:21px;font-weight:500;color:#d6c6ab;margin-top:8px;letter-spacing:.01em">The AI voice agent for private camel ranches</div>
    </div>
  </div>`;
  },
  { camel, phone: phone.toString("base64") },
);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(600);
const shot = await page.screenshot();
await browser.close();

const png = await sharp(shot).png({ palette: true, quality: 92, effort: 10, compressionLevel: 9 }).toBuffer();
for (const path of OUT) writeFileSync(path, png);
if (process.env.OG_PREVIEW) await sharp(shot).resize(520).png().toFile(process.env.OG_PREVIEW);
console.log(`Wrote ${OUT.join(" and ")} (${Math.round(png.length / 1024)} KB)`);
