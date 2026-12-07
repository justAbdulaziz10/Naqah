import { createServer } from "vite";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, copyFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdtemp } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { WebSocket } from "ws";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const audioDir = join(root, "public/audio/call");
const manifestFile = join(root, "src/lib/callAudio/manifest.json");
const RATE_PER_MINUTE = 0.015;
const MAX_PREFLIGHT_USD = 0.8;
const HARD_CAP_USD = 1;
const CAP_BYTES = 6 * 1024 * 1024;
const MODEL = "gpt-4o-mini-tts";
const REALTIME_MODEL = "gpt-realtime-2.1";
const REALTIME_AUDIO_OUTPUT_USD_PER_MILLION = 64;
const REALTIME_TEXT_INPUT_USD_PER_MILLION = 4;
// One verified probe used about 24 audio tokens/sec in response.usage; keep the estimate tied to observed billing.
const REALTIME_AUDIO_TOKENS_PER_SECOND = 24;
const REALTIME_PREFLIGHT_USD = 0.35;
const REALTIME_RETRIES = 2;
const REALTIME_EXPECTED_ATTEMPTS = 1.1;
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
  const result = { dryRun: false, limit: Infinity, engine: "tts", scope: "all", spentUsd: 0 };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--dry-run") result.dryRun = true;
    else if (args[i] === "--engine") {
      result.engine = args[++i];
      if (!["tts", "realtime"].includes(result.engine)) throw new Error("--engine must be tts or realtime");
    } else if (args[i] === "--scope") {
      result.scope = args[++i];
      if (!["all", "landing"].includes(result.scope)) throw new Error("--scope must be all or landing");
    } else if (args[i] === "--spent-usd") {
      result.spentUsd = Number(args[++i]);
      if (!Number.isFinite(result.spentUsd) || result.spentUsd < 0) throw new Error("--spent-usd must be a non-negative number");
    }
    else if (args[i] === "--limit") {
      const limit = Number(args[++i]);
      if (!Number.isInteger(limit) || limit < 1) throw new Error("--limit must be a positive integer");
      result.limit = limit;
    } else throw new Error(`Unknown argument: ${args[i]}`);
  }
  if (result.engine === "realtime" && result.scope !== "landing") throw new Error("--engine realtime currently requires --scope landing");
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
    recordLine(lines, hashApi, "naqah", locale, call.readback.done);
    recordLine(lines, hashApi, "naqah", locale, call.owner.summary);
  }
}

const PREVIOUS_LANDING_LINES = [
  { locale: "en", role: "naqah", text: "Good evening, Ahmed. This is NAQAH, an automated call from Al Safra Ranch. How is the water today?" },
  { locale: "en", role: "ahmed", text: "Fine." },
  { locale: "en", role: "naqah", text: "How much feed is left?" },
  { locale: "en", role: "ahmed", text: "Not sure exactly. Roughly enough for three days." },
  { locale: "en", role: "naqah", text: "Three days, approximately. And Wadha, how does she look today?" },
  { locale: "en", role: "ahmed", text: "She isn’t eating well." },
  { locale: "en", role: "naqah", text: "Wadha, not eating well. I’ll read everything back before anything is kept." },
  { locale: "en", role: "naqah", text: "Is that right?" },
  { locale: "en", role: "ahmed", text: "Yes, that’s right" },
  { locale: "en", role: "naqah", text: "Wadha isn’t eating well, and feed lasts about three days. The water is fine." },
  { locale: "ar", role: "naqah", text: "مساء الخير يا أحمد، معك ناقة، مكالمة آلية من عزبة الصفراء. كيف الماء اليوم؟" },
  { locale: "ar", role: "ahmed", text: "تمام." },
  { locale: "ar", role: "naqah", text: "كم باقي عندكم من العلف؟" },
  { locale: "ar", role: "ahmed", text: "ما أدري بالضبط، تقريبًا يكفي ثلاث أيام." },
  { locale: "ar", role: "naqah", text: "ثلاث أيام تقريبًا. ووضحة، كيف شكلها اليوم؟" },
  { locale: "ar", role: "ahmed", text: "ما تأكل زين." },
  { locale: "ar", role: "naqah", text: "وضحة ما تأكل زين. بأعيد عليك كل شيء قبل ما يُحفظ." },
  { locale: "ar", role: "naqah", text: "صحيح؟" },
  { locale: "ar", role: "ahmed", text: "نعم، صحيح" },
  { locale: "ar", role: "naqah", text: "وضحة ما تأكل زين، والعلف يكفي ثلاث أيام تقريبًا. الماء بخير." },
  { locale: "en", role: "naqah", text: "If no verified report came in, NAQAH says so plainly." },
  { locale: "ar", role: "naqah", text: "ولو ما وصل تقرير مؤكد، ناقة تقول لك ذلك بصراحة." },
];

function landingLines(landing, hashApi) {
  const lines = new Map();
  addLandingCopy(lines, landing, hashApi);
  return [...lines.values()];
}

function realtimeInstructions(line, bridgeSource) {
  const target = JSON.stringify(line.text);
  if (line.role === "naqah") {
    return `${modelDelivery(bridgeSource, line.locale)} Speak exactly the following text verbatim, with no additions, no greetings, and no paraphrase. Deliver it as one natural phone-call turn: ${target}`;
  }
  const delivery = line.locale === "ar"
    ? "Speak as a relaxed Saudi camel-ranch worker in casual, natural Najdi Arabic, as a male voice. Keep the delivery unhurried and conversational."
    : "Speak as a calm, natural male worker replying on a phone call, relaxed and conversational.";
  return `${delivery} Speak exactly the following text verbatim, with no additions, no greetings, and no paraphrase. Deliver it as one natural phone-call turn: ${target}`;
}

function normalizeTranscript(text) {
  return text.normalize("NFKC")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/gu, "")
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/gu, " ").trim();
}

function estimateRealtimeCost(lines) {
  const attempts = REALTIME_EXPECTED_ATTEMPTS;
  let audioSeconds = 0;
  let inputTextTokens = 0;
  for (const line of lines) {
    const seconds = [...line.text].length / (line.locale === "ar" ? 13 : 15);
    audioSeconds += seconds * attempts;
    const prompt = realtimeInstructions(line, bridgeSource);
    inputTextTokens += Math.ceil([...prompt].length / 2) * attempts;
  }
  const audioCost = audioSeconds * REALTIME_AUDIO_TOKENS_PER_SECOND * REALTIME_AUDIO_OUTPUT_USD_PER_MILLION / 1_000_000;
  const textCost = inputTextTokens * REALTIME_TEXT_INPUT_USD_PER_MILLION / 1_000_000;
  return { attempts, audioSeconds, inputTextTokens, audioCost, textCost, usd: audioCost + textCost };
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

function isVerifiedRealtime(line, manifest) {
  const voice = line.role === "naqah" ? "marin" : "cedar";
  return manifest[line.hash]?.engine === REALTIME_MODEL && manifest[line.hash]?.voice === voice
    && existsSync(join(audioDir, `${line.hash}.m4a`));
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
      if (existingSize + statSync(m4aFile).size > CAP_BYTES) throw new Error("Stopped before storing the next clip because the audio directory would exceed 6 MiB");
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

function writePcmWav(file, audio) {
  let start = 0;
  let end = audio.length - (audio.length % 2);
  const samples = new Int16Array(audio.buffer, audio.byteOffset, Math.floor(audio.byteLength / 2));
  const threshold = 260;
  const padding = 24000 * 2 * 0.12;
  let first = -1;
  let last = -1;
  for (let i = 0; i < samples.length; i += 1) {
    if (Math.abs(samples[i]) > threshold) {
      if (first < 0) first = i;
      last = i;
    }
  }
  if (first >= 0) {
    start = Math.max(0, (first - padding) * 2);
    end = Math.min(end, (last + padding + 1) * 2);
  }
  const pcm = audio.subarray(start, end);
  const wav = Buffer.alloc(44 + pcm.length);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + pcm.length, 4); wav.write("WAVE", 8);
  wav.write("fmt ", 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22); wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36);
  wav.writeUInt32LE(pcm.length, 40); pcm.copy(wav, 44);
  writeFileSync(file, wav);
  return pcm.length / 48000;
}

function realtimeAttempt(line, apiKey, bridgeSource, maxOutputTokens) {
  return new Promise((resolveAttempt, rejectAttempt) => {
    const socket = new WebSocket(`wss://api.openai.com/v1/realtime?model=${REALTIME_MODEL}`, {
      headers: { Authorization: `Bearer ${apiKey}` }, perMessageDeflate: false,
      handshakeTimeout: 30_000, maxPayload: 8 * 1024 * 1024,
    });
    const audio = [];
    const transcripts = [];
    let sessionReady = false;
    let finished = false;
    const timeout = setTimeout(() => finishError(new Error("Realtime response timed out")), 60_000);
    const finishError = (error) => {
      if (finished) return;
      finished = true; clearTimeout(timeout); socket.close(); rejectAttempt(error);
    };
    socket.on("error", finishError);
    socket.on("close", (code, reason) => {
      if (!finished) finishError(new Error(`Realtime socket closed (${code}): ${reason.toString().slice(0, 160)}`));
    });
    socket.on("open", () => socket.send(JSON.stringify({
      type: "session.update",
      session: {
        type: "realtime", model: REALTIME_MODEL, output_modalities: ["audio"],
        instructions: realtimeInstructions(line, bridgeSource),
        reasoning: { effort: "minimal" },
        audio: { output: { format: { type: "audio/pcm", rate: 24000 }, voice: line.role === "naqah" ? "marin" : "cedar" } },
      },
    })));
    socket.on("message", (raw) => {
      let event;
      try { event = JSON.parse(raw.toString()); } catch { finishError(new Error("Realtime sent invalid JSON")); return; }
      if (event.type === "error") {
        finishError(new Error(`Realtime error: ${event.error?.message ?? "unknown provider error"}`));
      } else if (event.type === "session.updated" && !sessionReady) {
        sessionReady = true;
        socket.send(JSON.stringify({ type: "response.create", response: { output_modalities: ["audio"], instructions: realtimeInstructions(line, bridgeSource), max_output_tokens: maxOutputTokens } }));
      } else if (event.type === "response.output_audio.delta") {
        audio.push(Buffer.from(event.delta, "base64"));
      } else if (event.type === "response.output_audio_transcript.done") {
        if (typeof event.transcript === "string") transcripts.push(event.transcript);
      } else if (event.type === "response.done") {
        const response = event.response ?? {};
        if (response.status && response.status !== "completed") {
          const error = new Error(`Realtime response ended with status ${response.status}${response.status_details ? ` (${JSON.stringify(response.status_details)})` : ""}`);
          error.usage = response.usage ?? null;
          finishError(error);
          return;
        }
        if (finished) return;
        finished = true; clearTimeout(timeout); socket.close();
        resolveAttempt({ audio: Buffer.concat(audio), transcript: transcripts.join(" "), usage: response.usage ?? null });
      }
    });
  });
}

function measuredRealtimeCost(usage) {
  if (!usage) return null;
  const inputText = usage.input_token_details?.text_tokens ?? usage.input_tokens ?? 0;
  const inputAudio = usage.input_token_details?.audio_tokens ?? 0;
  const outputText = usage.output_token_details?.text_tokens ?? 0;
  const outputAudio = usage.output_token_details?.audio_tokens ?? 0;
  return (inputText * REALTIME_TEXT_INPUT_USD_PER_MILLION + outputText * 24
    + inputAudio * 32 + outputAudio * REALTIME_AUDIO_OUTPUT_USD_PER_MILLION) / 1_000_000;
}

async function generateRealtime(lines, currentManifest, apiKey, engineHashes, hashApi, budgetSpent) {
  if (!existsSync("/usr/bin/afconvert")) throw new Error("/usr/bin/afconvert is required to encode compact AAC clips");
  mkdirSync(audioDir, { recursive: true });
  const tempDir = await mkdtemp(join(tmpdir(), "naqah-realtime-audio-"));
  const manifest = { ...currentManifest };
  const lineResults = [];
  let measuredSpend = budgetSpent;
  let generated = 0;
  let failed = 0;
  try {
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex];
      const target = join(audioDir, `${line.hash}.m4a`);
      if (isVerifiedRealtime(line, manifest)) {
        lineResults.push({ line, attempts: 0, ok: true, transcript: "Previously verified Realtime clip", duration: null, bytes: statSync(target).size });
        continue;
      }
      let attemptNumber = 0;
      let verified = false;
      let accepted;
      let lastTranscript = "";
      while (attemptNumber <= REALTIME_RETRIES && !verified) {
        attemptNumber += 1;
        const expectedSeconds = [...line.text].length / (line.locale === "ar" ? 13 : 15);
        const outputTokenCap = Math.max(512, Math.ceil(expectedSeconds * REALTIME_AUDIO_TOKENS_PER_SECOND * 2 + 64));
        const promptTokensEstimate = Math.ceil([...realtimeInstructions(line, bridgeSource)].length / 2);
        const nextRequestCeiling = outputTokenCap * REALTIME_AUDIO_OUTPUT_USD_PER_MILLION / 1_000_000
          + promptTokensEstimate * REALTIME_TEXT_INPUT_USD_PER_MILLION / 1_000_000;
        const futureExpectedSpend = lines.slice(lineIndex + 1).filter((futureLine) => !isVerifiedRealtime(futureLine, manifest)).reduce((sum, futureLine) => {
          const seconds = [...futureLine.text].length / (futureLine.locale === "ar" ? 13 : 15);
          const promptTokens = Math.ceil([...realtimeInstructions(futureLine, bridgeSource)].length / 2);
          return sum + REALTIME_EXPECTED_ATTEMPTS * (seconds * REALTIME_AUDIO_TOKENS_PER_SECOND * REALTIME_AUDIO_OUTPUT_USD_PER_MILLION / 1_000_000
            + promptTokens * REALTIME_TEXT_INPUT_USD_PER_MILLION / 1_000_000);
        }, 0);
        if (measuredSpend + nextRequestCeiling + futureExpectedSpend > REALTIME_PREFLIGHT_USD) {
          lineResults.push({ line, attempts: attemptNumber - 1, ok: false, transcript: "Stopped before request: remaining $0.35 cap is insufficient" });
          failed += 1;
          break;
        }
        let result;
        try { result = await realtimeAttempt(line, apiKey, bridgeSource, outputTokenCap); }
        catch (error) {
          const cost = measuredRealtimeCost(error.usage);
          measuredSpend += cost ?? promptTokensEstimate * REALTIME_TEXT_INPUT_USD_PER_MILLION / 1_000_000;
          lastTranscript = `ERROR: ${error.message}`;
          if (attemptNumber > REALTIME_RETRIES) {
            lineResults.push({ line, attempts: attemptNumber, ok: false, transcript: lastTranscript });
            failed += 1;
          }
          continue;
        }
        const cost = measuredRealtimeCost(result.usage);
        if (cost !== null) measuredSpend += cost;
        lastTranscript = result.transcript;
        if (normalizeTranscript(result.transcript) === normalizeTranscript(line.text) && result.audio.length > 0) {
          verified = true; accepted = result;
        }
      }
      if (!verified) {
        if (!lineResults.some((entry) => entry.line.hash === line.hash)) {
          lineResults.push({ line, attempts: attemptNumber, ok: false, transcript: lastTranscript || "No transcript/audio" });
          failed += 1;
        }
        continue;
      }
      const wavFile = join(tempDir, `${line.hash}.wav`);
      const m4aFile = join(tempDir, `${line.hash}.m4a`);
      const duration = writePcmWav(wavFile, accepted.audio);
      const converted = spawnSync("/usr/bin/afconvert", ["-f", "m4af", "-d", "aac", "-b", "36000", "-c", "1", wavFile, m4aFile], { encoding: "utf8" });
      if (converted.status !== 0 || !existsSync(m4aFile)) throw new Error(`afconvert failed for ${line.hash}: ${converted.stderr || converted.error?.message || "unknown error"}`);
      copyFileSync(m4aFile, target);
      manifest[line.hash] = { role: line.role, locale: line.locale, text: line.text, src: `/audio/call/${line.hash}.m4a`, engine: REALTIME_MODEL, voice: line.role === "naqah" ? "marin" : "cedar" };
      writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
      generated += 1;
      lineResults.push({ line, attempts: attemptNumber, ok: true, transcript: accepted.transcript, duration, bytes: statSync(target).size });
      console.log(`Verified ${line.locale}/${line.role} ${line.hash} on attempt ${attemptNumber} (${duration.toFixed(1)}s)`);
    }
    if (failed === 0) {
      const currentLandingHashes = new Set(lines.map((line) => line.hash));
      let removed = 0;
      for (const old of PREVIOUS_LANDING_LINES) {
        const hash = hashApi.callAudioHash(old.role, old.locale, old.text);
        if (currentLandingHashes.has(hash) || engineHashes.has(hash) || !manifest[hash]) continue;
        delete manifest[hash];
        const file = join(audioDir, `${hash}.m4a`);
        if (existsSync(file)) unlinkSync(file);
        removed += 1;
      }
      writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
      console.log(`Removed ${removed} obsolete landing clips; Call Lab hashes were preserved.`);
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
  console.log(`Landing result: ${generated} generated, ${failed} failed; measured spend for this invocation $${(measuredSpend - budgetSpent).toFixed(5)}, cumulative budget meter $${measuredSpend.toFixed(5)}.`);
  for (const result of lineResults) console.log(`${result.ok ? "PASS" : "FAIL"} ${result.line.locale}/${result.line.role} ${result.line.hash} attempts=${result.attempts} transcript=${JSON.stringify(result.transcript)}${result.ok && result.duration !== null ? ` duration=${result.duration.toFixed(1)}s bytes=${result.bytes}` : result.ok ? ` bytes=${result.bytes}` : ""}`);
  const totalBytes = readdirSync(audioDir).filter((name) => name.endsWith(".m4a")).reduce((sum, name) => sum + statSync(join(audioDir, name)).size, 0);
  console.log(`Audio directory: ${totalBytes} bytes (${(totalBytes / 1024 / 1024).toFixed(2)} MiB); landing API spend measured from reported token usage where available.`);
  if (failed) process.exitCode = 2;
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
  const manifest = readManifest();
  if (options.scope === "landing") {
    const selected = landingLines(landingModule.landing, hashApi).slice(0, options.limit);
    if (options.engine === "realtime") {
      const pending = selected.filter((line) => !isVerifiedRealtime(line, manifest));
      const estimate = estimateRealtimeCost(pending);
      console.log(`Realtime ${REALTIME_MODEL}: ${selected.length} landing clips; ${pending.length} need generation; ${estimate.audioSeconds.toFixed(1)} expected output seconds across ${estimate.attempts.toFixed(2)} attempts per line.`);
      console.log(`Estimate: audio $${estimate.audioCost.toFixed(4)} + prompt text $${estimate.textCost.toFixed(4)} = $${estimate.usd.toFixed(4)} (audio ${REALTIME_AUDIO_TOKENS_PER_SECOND} tokens/sec at $64/M; text $4/M; ${REALTIME_EXPECTED_ATTEMPTS.toFixed(2)} expected attempts per line). Prior spend supplied: $${options.spentUsd.toFixed(4)}.`);
      if (options.limit !== Infinity) console.log(`--limit ${options.limit} selected ${selected.length} landing lines.`);
      if (estimate.usd + options.spentUsd > REALTIME_PREFLIGHT_USD) throw new Error(`Estimate plus prior spend $${(estimate.usd + options.spentUsd).toFixed(4)} exceeds $${REALTIME_PREFLIGHT_USD.toFixed(2)}; no API calls made`);
      if (options.dryRun) process.exitCode = 0;
      else {
        const engineCopy = new Map();
        for (const locale of ["ar", "en"]) await addEngineCopy(engineCopy, hashApi, locale);
        const apiKey = loadAudioKey();
        await generateRealtime(selected, manifest, apiKey, new Set(engineCopy.keys()), hashApi, options.spentUsd);
      }
    } else {
      const missing = selected.filter((line) => !existsSync(join(audioDir, `${line.hash}.m4a`)));
      const pending = estimatedCost(missing);
      printSummary(selected);
      console.log(`Missing clips: ${missing.length}; estimated new spend: $${pending.usd.toFixed(4)}.`);
      if (options.dryRun) process.exitCode = 0;
      else {
        if (pending.usd > MAX_PREFLIGHT_USD) throw new Error(`Preflight estimate $${pending.usd.toFixed(4)} exceeds $${MAX_PREFLIGHT_USD.toFixed(2)}; no API calls made`);
        await generate(selected, manifest, loadAudioKey());
      }
    }
  } else {
    const lines = new Map();
    addLandingCopy(lines, landingModule.landing, hashApi);
    for (const locale of ["ar", "en"]) await addEngineCopy(lines, hashApi, locale);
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
    const missing = selected.filter((line) => !existsSync(join(audioDir, `${line.hash}.m4a`)));
    const pending = estimatedCost(missing);
    console.log(`Missing clips: ${missing.length}; estimated new spend: $${pending.usd.toFixed(4)}.`);
    if (options.dryRun) process.exitCode = 0;
    else {
      if (pending.usd > MAX_PREFLIGHT_USD) throw new Error(`Preflight estimate $${pending.usd.toFixed(4)} exceeds $${MAX_PREFLIGHT_USD.toFixed(2)}; no API calls made`);
      await generate(selected, manifest, loadAudioKey());
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await VITE?.close();
}
