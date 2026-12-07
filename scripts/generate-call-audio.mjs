import { createServer } from "vite";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdtemp } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const audioDir = join(root, "public/audio/call");
const manifestFile = join(root, "src/lib/callAudio/manifest.json");
const RATE_PER_MINUTE = 0.015;
const MAX_PREFLIGHT_USD = 0.8;
const HARD_CAP_USD = 1;
const CAP_BYTES = 4 * 1024 * 1024;
const MODEL = "gpt-4o-mini-tts";
const DELIVERY = {
  ahmed: {
    ar: "Speak as a casual, relaxed Saudi camel-ranch worker in natural Najdi Gulf Arabic. Use a warm, conversational pace and clear Gulf pronunciation of names and numbers. Do not use formal Modern Standard Arabic pronunciation or an Egyptian or Levantine accent.",
    en: "Speak as a calm, natural worker replying on a phone call, relaxed and conversational.",
  },
};
const REPORT_CALL_KEY_LINES = [
  { role: "naqah", locale: "ar", text: "هلا أحمد، معك مساعد ناقة الآلي لتقرير العزبة." },
  { role: "naqah", locale: "ar", text: "كيف الحلال اليوم؟" },
  { role: "ahmed", locale: "ar", text: "كلها بخير" },
  { role: "ahmed", locale: "ar", text: "فيه وحدة تحتاج متابعة" },
  { role: "ahmed", locale: "ar", text: "ما أدري" },
  { role: "naqah", locale: "ar", text: "هذا ملخص التحديث: الحلال كله بخير، عدد الحلال: ما أدري، العلف: كافٍ، الماء: كافٍ، الشبك والسياج: سليم، المستلزمات البيطرية: كافٍ، هل حلبت النوق اليوم؟ وكم تقريباً، قلت: كل شيء تمام، هل زار العزبة أحد غريب، قلت: كل شيء تمام، المهمة: انقل وضحة للحظيرة المظللة وراقب أكلها: إيه، خلصت. أحفظه، ولا تبي تعدل شي؟" },
  { role: "naqah", locale: "en", text: "Hello Ahmed, this is NAQAH’s automated assistant for the ranch report." },
  { role: "naqah", locale: "en", text: "How are the camels today?" },
  { role: "ahmed", locale: "en", text: "All are well" },
  { role: "ahmed", locale: "en", text: "One needs attention" },
  { role: "ahmed", locale: "en", text: "I don’t know" },
  { role: "naqah", locale: "en", text: "Here’s the summary: All camels appear well; Camel count: I don’t know; Feed: Plenty; Water: Plenty; Fences: Intact; Vet supplies: Plenty; Were the camels milked today? Roughly how much: All good; Did any visitors come to the ranch: All good; Task: Move Wadha to the shaded pen and watch her eating: Yes, completed. Shall I save it, or would you like to correct something?" },
];

function parseArgs() {
  const args = process.argv.slice(2);
  const result = { dryRun: false, limit: Infinity };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--dry-run") result.dryRun = true;
    else if (args[i] === "--limit") {
      const limit = Number(args[++i]);
      if (!Number.isInteger(limit) || limit < 1) throw new Error("--limit must be a positive integer");
      result.limit = limit;
    } else throw new Error(`Unknown argument: ${args[i]}`);
  }
  return result;
}

function readEnvLocal() {
  const fromProcess = process.env.OPENAI_API_KEY;
  if (fromProcess) return fromProcess;
  const envFile = join(root, ".env.local");
  if (!existsSync(envFile)) return "";
  const match = readFileSync(envFile, "utf8").match(/^\s*OPENAI_API_KEY\s*=\s*(?:['"]([^'"\n]*)['"]|([^\s#]+))/m);
  return match?.[1] ?? match?.[2] ?? "";
}

function hashModule(server) {
  return server.ssrLoadModule("/src/lib/callAudio/hash.ts");
}

function lineClockDependent(text) {
  return /\b(?:\d{1,2}:\d{2}|20\d{2}-\d{2}-\d{2})\b/u.test(text);
}

function modelDelivery(source, locale) {
  const block = source.match(/const DELIVERY = Object\.freeze\(\{([\s\S]*?)\}\);/u)?.[1];
  const value = block?.match(new RegExp(`${locale}:\\s*'([^']*)'`, "u"))?.[1];
  if (!value) throw new Error(`Could not read ${locale} delivery instructions from voice bridge`);
  return value.trim();
}

function recordLine(lines, hashApi, role, locale, rawText) {
  const text = hashApi.normalizeCallText(rawText);
  if (!text || lineClockDependent(text)) return;
  const hash = hashApi.callAudioHash(role, locale, text);
  const prior = lines.get(hash);
  if (prior && (prior.text !== text || prior.role !== role || prior.locale !== locale)) throw new Error(`Hash collision at ${hash}`);
  if (!prior) lines.set(hash, { hash, role, locale, text });
}

function addLandingCopy(lines, landing, hashApi) {
  for (const locale of ["ar", "en"]) {
    const call = landing[locale].night.call;
    for (const turn of call.transcript) recordLine(lines, hashApi, turn.who === "ahmed" ? "ahmed" : "naqah", locale, turn.text);
    recordLine(lines, hashApi, "naqah", locale, call.readback.ask);
    recordLine(lines, hashApi, "ahmed", locale, call.readback.yes);
    recordLine(lines, hashApi, "naqah", locale, call.owner.summary);
    recordLine(lines, hashApi, "naqah", locale, call.owner.none);
  }
}

function sampleAnswer(session, locale) {
  if (session.replies.length) return { value: session.replies[0].value };
  if (session.inputMode === "number") return { text: "5" };
  if (session.inputMode === "time") return { text: "18:00" };
  if (session.inputMode === "text") return { text: locale === "ar" ? "تمام" : "Fine" };
  return { value: "continue" };
}

async function addEngineCopy(lines, hashApi, locale) {
  const [{ start, answer }, { createDemoWorkspace }, { nowFor }, { nextScheduledCall }] = await Promise.all([
    VITE.ssrLoadModule("/src/domain/conversation/engine.ts"),
    VITE.ssrLoadModule("/src/domain/seed.ts"),
    VITE.ssrLoadModule("/src/domain/clock.ts"),
    VITE.ssrLoadModule("/src/domain/schedule.ts"),
  ]);
  const scenarios = ["report_call", "worker_inbound", "worker_callback", "worker_outbound", "owner_inquiry", "emergency", "owner_notification"];
  // Match the workspace a visitor sees after opening the sample ranch and jumping to its next call.
  // Basic seeds itself two minutes before its next weekly slot; Ultimate is advanced by the Lab's
  // "jump to call time" action from the visitor's current demo clock.
  const realNow = new Date("2026-12-07T10:00:00+03:00");
  for (const plan of ["basic", "ultimate"]) {
    const seeded = createDemoWorkspace(locale, plan, realNow);
    const scheduledAt = nextScheduledCall(nowFor(seeded, realNow.getTime()), plan, seeded.settings.callSchedule);
    if (!scheduledAt) throw new Error(`Sample ${plan} workspace has no scheduled report call`);

    for (const scenario of scenarios) {
      // The Lab starts every selected scenario at the current demo time; the report slot is due.
      const startAt = scheduledAt;
      const initialWorkspace = structuredClone(seeded);
      const initial = start(initialWorkspace, startAt, scenario, scenario === "owner_notification" ? { reportId: initialWorkspace.reports.at(-1)?.id } : {});
      // LabSimulator commits start() before showing the first transcript turn (notably the opened
      // report-call run); subsequent answers must receive that same workspace.
      const startedWorkspace = initial.commit ? initial.commit(initialWorkspace) : initialWorkspace;
      const queue = [{ workspace: startedWorkspace, session: initial.session, now: startAt, depth: 0 }];
      const seen = new Set();
      let visited = 0;
      while (queue.length && visited < 400) {
        const node = queue.shift();
        visited += 1;
        const { workspace, session, now, depth } = node;
        for (const turn of session.turns) {
          if (turn.speaker === "agent") recordLine(lines, hashApi, "naqah", locale, turn.text[locale]);
          else if (turn.speaker === "worker" || turn.speaker === "owner") recordLine(lines, hashApi, "ahmed", locale, turn.text[locale]);
        }

        if (session.done || depth >= 32) continue;

        // Every fixed choice is explored; free-text fields use one representative answer per breadth-first state.
        // LabPhoneStage keeps fixed replies visible beside a text/number/time field, so explore
        // every reply and one representative typed answer whenever both are available.
        const inputs = [
          ...session.replies.map((reply) => ({ value: reply.value, reply })),
          ...(["text", "number", "time"].includes(session.inputMode) ? [{ ...sampleAnswer(session, locale), reply: null }] : []),
          ...(!session.replies.length && !["text", "number", "time"].includes(session.inputMode)
            ? [{ ...sampleAnswer(session, locale), reply: null }]
            : []),
        ];
        for (const item of inputs) {
          const answerInput = item.reply ? { value: item.reply.value } : { value: item.value, text: item.text };
          const result = answer(session, workspace, now, answerInput);
          const nextWorkspace = result.commit ? result.commit(workspace) : workspace;
          const nextSession = result.session;
          // In the Lab, Skip 20 minutes advances its demo clock before the next answer.
          const clockDelta = nextWorkspace.clockOffsetMs - workspace.clockOffsetMs;
          const nextNow = new Date(now.getTime() + clockDelta);
          // Traverse each distinct prompt state once. Including the last worker answer here makes
          // the breadth-first search enumerate every combination and produces hundreds of nearly
          // identical read-backs. A read-back is intentionally represented by one complete sample
          // report; fixed choices at every distinct prompt are still explored below.
          const prompt = nextSession.step === "report_summary"
            ? "sample-readback"
            : [...nextSession.turns].reverse().find((turn) => turn.speaker === "agent")?.text[locale] ?? "";
          const replies = nextSession.replies.map((reply) => reply.value).join(",");
          const key = `${nextSession.scenario}|${nextSession.step}|${nextSession.data.reportIndex ?? ""}|${nextSession.data.currentQuestionId ?? ""}|${nextSession.data.tempCamelId ?? ""}|${nextSession.data.pendingIndex ?? ""}|${nextSession.data.callbackTaskIndex ?? ""}|${nextSession.data.inquiryTopics?.join(",") ?? ""}|${nextSession.done}|${replies}|${prompt}`;
          if (!seen.has(key)) {
            seen.add(key);
            queue.push({ workspace: nextWorkspace, session: nextSession, now: nextNow, depth: depth + 1 });
          }
        }
      }
    }
  }
}

function estimatedCost(lines) {
  let seconds = 0;
  let characters = 0;
  for (const line of lines) {
    characters += [...line.text].length;
    seconds += [...line.text].length / (line.locale === "ar" ? 13 : 15);
  }
  return { characters, seconds, usd: (seconds / 60) * RATE_PER_MINUTE };
}

function readManifest() {
  if (!existsSync(manifestFile)) return {};
  try { return JSON.parse(readFileSync(manifestFile, "utf8")); }
  catch { throw new Error(`Invalid manifest JSON: ${manifestFile}`); }
}

function printSummary(lines) {
  const cost = estimatedCost(lines);
  const counts = {};
  for (const line of lines) counts[`${line.locale}/${line.role}`] = (counts[`${line.locale}/${line.role}`] ?? 0) + 1;
  console.log(`Candidates: ${lines.length} clips; ${cost.characters} Unicode characters; ${cost.seconds.toFixed(1)} estimated speech seconds`);
  console.log(`Estimated TTS spend at $${RATE_PER_MINUTE.toFixed(3)}/minute: $${cost.usd.toFixed(4)}`);
  console.log(`By locale/role: ${Object.entries(counts).map(([key, count]) => `${key} ${count}`).join(", ")}`);
  return cost;
}

function loadAudioKey() {
  const key = readEnvLocal();
  if (!key) throw new Error("OPENAI_API_KEY is missing; set it in .env.local or the process environment");
  return key;
}

async function generate(lines, currentManifest, apiKey) {
  if (!existsSync("/usr/bin/afconvert")) throw new Error("/usr/bin/afconvert is required to encode compact AAC clips");
  mkdirSync(audioDir, { recursive: true });
  const tempDir = await mkdtemp(join(tmpdir(), "naqah-call-audio-"));
  const manifest = { ...currentManifest };
  let cumulativeEstimate = 0;
  let generated = 0;
  let skipped = 0;
  try {
    for (const line of lines) {
      const target = join(audioDir, `${line.hash}.m4a`);
      const entry = { role: line.role, locale: line.locale, text: line.text, src: `/audio/call/${line.hash}.m4a` };
      if (existsSync(target)) {
        manifest[line.hash] = entry;
        skipped += 1;
        continue;
      }
      const estimated = ([...line.text].length / (line.locale === "ar" ? 13 : 15) / 60) * RATE_PER_MINUTE;
      if (cumulativeEstimate + estimated > HARD_CAP_USD) throw new Error("Stopped before the next request: estimated run spend would exceed the $1.00 hard cap");
      if (cumulativeEstimate + estimated > MAX_PREFLIGHT_USD) throw new Error("Stopped before the next request: cumulative estimate crossed the $0.80 preflight ceiling");
      const response = await fetch("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: MODEL, voice: line.role === "naqah" ? "marin" : "cedar", input: line.text, instructions: line.role === "naqah" ? modelDelivery(bridgeSource, line.locale) : DELIVERY.ahmed[line.locale], response_format: "mp3" }),
      });
      if (!response.ok) throw new Error(`Speech API returned HTTP ${response.status}; stopped after ${generated} generated clips`);
      const mp3File = join(tempDir, `${line.hash}.mp3`);
      const m4aFile = join(tempDir, `${line.hash}.m4a`);
      writeFileSync(mp3File, Buffer.from(await response.arrayBuffer()));
      const converted = spawnSync("/usr/bin/afconvert", ["-f", "m4af", "-d", "aac", "-b", "24000", "-c", "1", mp3File, m4aFile], { encoding: "utf8" });
      if (converted.status !== 0 || !existsSync(m4aFile)) throw new Error(`afconvert failed for clip ${line.hash}: ${converted.stderr || converted.error?.message || "unknown error"}`);
      const existingSize = readdirSync(audioDir).filter((name) => name.endsWith(".m4a")).reduce((sum, name) => sum + statSync(join(audioDir, name)).size, 0);
      if (existingSize + statSync(m4aFile).size > CAP_BYTES) throw new Error("Stopped before storing the next clip because the audio directory would exceed 4 MiB");
      copyFileSync(m4aFile, target);
      manifest[line.hash] = entry;
      generated += 1;
      cumulativeEstimate += estimated;
      console.log(`Generated ${line.locale}/${line.role} (${generated} new clips, estimated $${cumulativeEstimate.toFixed(4)} so far)`);
    }
    writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
  const totalBytes = readdirSync(audioDir).filter((name) => name.endsWith(".m4a")).reduce((sum, name) => sum + statSync(join(audioDir, name)).size, 0);
  console.log(`Finished: ${generated} generated, ${skipped} existing clips skipped; estimated spend $${cumulativeEstimate.toFixed(4)}; audio ${totalBytes} bytes (${(totalBytes / 1024 / 1024).toFixed(2)} MiB).`);
}

const options = parseArgs();
let VITE;
let bridgeSource;
try {
  VITE = await createServer({
    configFile: false,
    root,
    appType: "custom",
    server: { middlewareMode: true },
    resolve: { alias: { "@": join(root, "src") } },
    logLevel: "error",
  });
  const [hashApi, landingModule] = await Promise.all([
    hashModule(VITE),
    VITE.ssrLoadModule("/src/i18n/messages/landing.ts"),
  ]);
  bridgeSource = readFileSync(join(root, "services/voice-bridge/server.mjs"), "utf8");
  const lines = new Map();
  addLandingCopy(lines, landingModule.landing, hashApi);
  for (const locale of ["ar", "en"]) await addEngineCopy(lines, hashApi, locale);
  // Keep the core report path easy to generate under the demo's small audio asset budget.
  for (const line of REPORT_CALL_KEY_LINES) recordLine(lines, hashApi, line.role, line.locale, line.text);
  const priority = new Map(REPORT_CALL_KEY_LINES.map((line, index) => [hashApi.callAudioHash(line.role, line.locale, line.text), index]));
  const prioritized = [...lines.values()].filter((line) => priority.has(line.hash)).sort((a, b) => priority.get(a.hash) - priority.get(b.hash));
  const buckets = new Map(["ar/naqah", "ar/ahmed", "en/naqah", "en/ahmed"].map((key) => [key, []]));
  for (const line of lines.values()) {
    if (priority.has(line.hash)) continue;
    buckets.get(`${line.locale}/${line.role}`).push(line);
  }
  for (const bucket of buckets.values()) bucket.sort((a, b) => a.hash.localeCompare(b.hash));
  const remainder = [];
  for (let index = 0; ; index += 1) {
    let added = false;
    for (const bucket of buckets.values()) {
      const line = bucket[index];
      if (line) { remainder.push(line); added = true; }
    }
    if (!added) break;
  }
  const all = [...prioritized, ...remainder];
  const selected = all.slice(0, options.limit);
  printSummary(selected);
  if (options.limit !== Infinity) console.log(`--limit ${options.limit} selected ${selected.length} of ${all.length} unique candidates.`);
  const manifest = readManifest();
  const missing = selected.filter((line) => !existsSync(join(audioDir, `${line.hash}.m4a`)));
  const pending = estimatedCost(missing);
  console.log(`Missing clips: ${missing.length}; estimated new spend: $${pending.usd.toFixed(4)}.`);
  if (options.dryRun) process.exitCode = 0;
  else {
    if (pending.usd > MAX_PREFLIGHT_USD) throw new Error(`Preflight estimate $${pending.usd.toFixed(4)} exceeds $${MAX_PREFLIGHT_USD.toFixed(2)}; no API calls made`);
    const apiKey = loadAudioKey();
    await generate(selected, manifest, apiKey);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await VITE?.close();
}
