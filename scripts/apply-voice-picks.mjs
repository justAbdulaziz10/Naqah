import { createServer } from "vite";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TAKE_DIR } from "./generate-landing-voice-takes.mjs";
import { applyVoicePicks } from "./lib/voice-picks.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const audioDir = join(root, "public/audio/call");
const manifestFile = join(root, "src/lib/callAudio/manifest.json");

async function main() {
  const picksPath = process.argv[2];
  if (!picksPath) throw new Error("Usage: node scripts/apply-voice-picks.mjs <picks.json>");
  const picks = JSON.parse(readFileSync(resolve(picksPath), "utf8"));
  const catalogPath = join(TAKE_DIR, "catalog.json");
  if (!existsSync(catalogPath)) throw new Error(`Take catalog is missing: ${catalogPath}`);
  const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  let vite;
  try {
    vite = await createServer({ configFile: false, root, appType: "custom", server: { middlewareMode: true }, resolve: { alias: { "@": join(root, "src") } }, logLevel: "error" });
    const hashApi = await vite.ssrLoadModule("/src/lib/callAudio/hash.ts");
    const { changes } = applyVoicePicks({ catalog, picks, hashApi, sourceDir: TAKE_DIR, audioDir, manifest, manifestFile });
    console.log(`Applied ${changes.length} voice picks to ${audioDir} and refreshed the audio manifest.`);
  } finally { await vite?.close(); }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
