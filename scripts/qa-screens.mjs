// Visual QA: screenshots every page at mobile + desktop in ar/en and flags horizontal overflow.
// Usage: BASE=http://localhost:3000 OUT=/tmp/naqah-shots node scripts/qa-screens.mjs [page-filter]
import { chromium } from "@playwright/test";
import { accessSync, constants, existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:3000";
const OUT = process.env.OUT ?? "/tmp/naqah-shots";
export const PAGES = [
  "",
  "/start",
  "/app",
  "/app/herd",
  "/app/lab",
  "/app/tickets",
  "/app/calls",
  "/app/settings",
  "/signup",
  "/login",
  "/login/success",
  "/login/callback",
  "/welcome",
  "/choose-plan",
  "/app/voice-lab",
];
export const PAUSED_ACCOUNT_PAGES = ["/login", "/signup", "/login/success", "/login/callback", "/choose-plan"];
export const REDIRECT_PAGES = [...PAUSED_ACCOUNT_PAGES, "/welcome"];
export const VIEWPORTS = [
  { name: "m", width: 375, height: 812 },
  { name: "d", width: 1440, height: 900 },
];

const EXECUTABLE_NAMES = new Set(["chrome", "Chromium", "headless_shell", "chrome-headless-shell"]);

export function chromiumCacheRoots(homeDirectory = homedir(), platform = process.platform) {
  if (platform === "darwin") return [join(homeDirectory, "Library", "Caches", "ms-playwright")];
  if (platform === "linux") return [join(homeDirectory, ".cache", "ms-playwright")];
  return [];
}

function canExecute(path) {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function findCachedChromiumExecutable({
  expectedPath = chromium.executablePath(),
  homeDirectory = homedir(),
  platform = process.platform,
} = {}) {
  if (existsSync(expectedPath)) return undefined;

  for (const root of chromiumCacheRoots(homeDirectory, platform)) {
    if (!existsSync(root)) continue;
    const pending = [{ path: root, depth: 0 }];
    while (pending.length) {
      const current = pending.pop();
      let entries;
      try {
        entries = readdirSync(current.path, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
      } catch {
        continue;
      }
      for (const entry of entries) {
        const path = join(current.path, entry.name);
        if (entry.isDirectory() && current.depth < 8) {
          pending.push({ path, depth: current.depth + 1 });
          continue;
        }
        if ((!entry.isFile() && !entry.isSymbolicLink()) || !EXECUTABLE_NAMES.has(basename(path)) || !canExecute(path)) continue;
        const cacheDirectory = relative(root, path).split(sep)[0];
        if (/^chromium(?:_headless_shell)?-/i.test(cacheDirectory)) return path;
      }
    }
  }
  return undefined;
}

async function runScreens() {
  const filter = process.argv[2];
  mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch({ channel: "chrome" });
  const problems = [];
  for (const locale of ["ar", "en"]) {
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, locale: locale === "ar" ? "ar-SA" : "en-US" });
      const page = await ctx.newPage();
      await page.addInitScript(() => localStorage.setItem("naqah-tour-v1", JSON.stringify({ state: "dismissed" })));
      page.on("pageerror", (e) => problems.push(`[${locale}/${vp.name}] pageerror: ${e.message}`));
      page.on("console", (msg) => {
        if (msg.type() === "error") problems.push(`[${locale}/${vp.name}] console: ${msg.text().slice(0, 200)}`);
      });
      // A fresh demo entry seeds the lived-in sample from the browser store.
      await page.goto(`${BASE}/${locale}/app`, { waitUntil: "networkidle" });
      const demo = page.getByRole("button", { name: locale === "ar" ? "استكشف العرض التجريبي" : "Explore the demo" });
      if (await demo.count()) await demo.first().click();
      await page.waitForFunction(() => {
        const workspace = JSON.parse(localStorage.getItem("naqah-workspace-v1") ?? "null")?.state?.workspace;
        return workspace?.setupComplete && workspace.reports?.length >= 20;
      }, null, { timeout: 15_000 });
      for (const p of PAGES) {
        if (filter && !(p || "/home").includes(filter)) continue;
        const url = `${BASE}/${locale}${p}`;
        await page.goto(url, { waitUntil: "networkidle" });
        await page.waitForTimeout(900);
        if (REDIRECT_PAGES.includes(p)) {
          const expectedPath = `/${locale}`;
          const landed = new URL(page.url());
          const statusTexts = await page.locator("[role='status']").allInnerTexts();
          const pausedText = locale === "ar" ? "الحسابات متوقفة مؤقتًا" : "Accounts are paused";
          const hasPausedNotice = statusTexts.some((text) => text.includes(pausedText));
          const noticeIsCorrect = p === "/welcome" || landed.searchParams.get("notice") === "accounts-paused" || hasPausedNotice;
          const redirected = landed.pathname === expectedPath && noticeIsCorrect;
          if (!redirected) problems.push(`[${locale}/${vp.name}] ${p} did not redirect home with the paused notice (landed at ${new URL(page.url()).pathname}${new URL(page.url()).search})`);
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (overflow > 1) problems.push(`[${locale}/${vp.name}] ${p || "/"} horizontal overflow ${overflow}px`);
        const name = `${locale}-${vp.name}-${(p || "/home").replaceAll("/", "_").replace(/^_/, "")}.png`;
        await page.screenshot({ path: `${OUT}/${name}`, fullPage: true, animations: "disabled" });
      }
      await ctx.close();
    }
  }
  await browser.close();
  console.log(problems.length ? problems.join("\n") : "NO PROBLEMS");
  if (problems.length) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await runScreens();
}
