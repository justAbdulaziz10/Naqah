import { createServer } from "vite";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { WebSocket } from "ws";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const TAKE_DIR = "/private/tmp/claude-501/-Users-moha-TuwaiqProjects-NAQAH/68c5ea83-79fd-4b6b-933b-ee637865d066/scratchpad/voice-takes";
const BUDGET_FILE = join(TAKE_DIR, "budget.json");
const MODEL = "gpt-realtime-2.1";
const OUTPUT_RATE = 24;
const AUDIO_USD_PER_MILLION = 64;
const TEXT_USD_PER_MILLION = 4;
export const DRY_RUN_LIMIT_USD = 0.85;
const HARD_CAP_USD = 1.0;
const RETRIES = 2;
const EXPECTED_ATTEMPTS = 1.1;

const NAQAH_AR = "تكلّمي بصوت امرأة سعودية مؤدبة من الرياض، تتكلم بلهجة نجدية يومية طبيعية في مكالمة جوال عادية. خليك هادية وعلى طبيعتك، بسرعة كلام مريحة. لا تتكلمي بالفصحى، ولا بلهجة مصرية أو شامية. اقرئي النص المعطى حرفيًا كلمة كلمة، بدون أي إضافة أو تحية أو إعادة صياغة.";
const NAQAH_NAAGA_AR = `${NAQAH_AR} انطقي كلمة «ناقة» في هذا السطر بالنطق النجدي اليومي «ناگة» بصوت g واضح، وانطقي القاف قافًا نجدية مثل g في الكلمات اليومية.`;
const AHMED_AR = "تكلّم بصوت عامل عزبة إبل سعودي مسترخي، يرد بلهجة نجدية يومية عفوية. خلي ردودك قصيرة وطبيعية وبإيقاع هادي مثل مكالمة جوال. لا تستخدم الفصحى ولا اللهجة المصرية أو الشامية. اقرأ النص المعطى حرفيًا كلمة كلمة، بدون أي إضافة أو إعادة صياغة.";
const ENGLISH_NAQAH = "Speak as a polite Saudi woman from Riyadh on an ordinary phone call. Use a relaxed, natural pace and calm tone. Read the supplied English text exactly word for word, with no additions, greeting, or paraphrase.";
const ENGLISH_AHMED = "Speak as a relaxed Saudi camel-ranch worker replying on an ordinary phone call. Use a calm, natural pace. Read the supplied English text exactly word for word, with no additions or paraphrase.";

function readArgs(args) {
  const flags = new Set(args);
  for (const flag of flags) if (flag !== "--dry-run") throw new Error(`Unknown argument: ${flag}`);
  return { dryRun: flags.has("--dry-run") };
}

function readApiKey() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  const envPath = join(root, ".env.local");
  if (!existsSync(envPath)) return "";
  const match = readFileSync(envPath, "utf8").match(/^\s*OPENAI_API_KEY\s*=\s*(?:['"]([^'"\n]*)['"]|([^\s#]+))/m);
  return match?.[1] ?? match?.[2] ?? "";
}

export function normalizeTranscript(value) {
  return value.normalize("NFKC")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/gu, "")
    .replace(/[أإآٱء]/gu, "ا").replace(/ؤ/gu, "و").replace(/ئ/gu, "ي")
    .replace(/[قگ]/gu, "گ")
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}]/gu, " ").replace(/\s+/gu, " ").trim();
}

function selectTakes(line) {
  if (line.locale === "en") return [{ id: "take-1", voice: line.role === "naqah" ? "marin" : "cedar", variant: "standard" }];
  if (line.role === "naqah") return [
    { id: "take-1", voice: "marin", variant: "standard" },
    { id: "take-2", voice: "marin", variant: "naaga" },
    { id: "take-3", voice: "coral", variant: "standard" },
  ];
  return [
    { id: "take-1", voice: "cedar", variant: "standard" },
    { id: "take-2", voice: "ash", variant: "standard" },
    { id: "take-3", voice: "echo", variant: "standard" },
  ];
}

function takeInstructions(line, take) {
  if (line.locale === "en") return line.role === "naqah" ? ENGLISH_NAQAH : ENGLISH_AHMED;
  if (line.role === "naqah") return take.variant === "naaga" ? NAQAH_NAAGA_AR : NAQAH_AR;
  return AHMED_AR;
}

export function collectLandingLines(landing, hashApi) {
  const lines = [];
  for (const locale of ["ar", "en"]) {
    const call = landing[locale].night.call;
    const source = [
      ...call.transcript.map((turn) => ({ role: turn.who === "ahmed" ? "ahmed" : "naqah", text: turn.text, label: "transcript" })),
      { role: "naqah", text: call.readback.ask, label: "readback.ask" },
      { role: "ahmed", text: call.readback.yes, label: "readback.yes" },
      { role: "naqah", text: call.readback.done, label: "readback.done" },
      { role: "naqah", text: call.owner.summary, label: "owner.summary" },
    ];
    for (const [index, line] of source.entries()) {
      const lineKey = hashApi.callAudioHash(line.role, locale, line.text);
      if (lines.some((item) => item.lineKey === lineKey)) continue;
      lines.push({ ...line, locale, order: index, lineKey, takes: selectTakes({ ...line, locale }) });
    }
  }
  return lines;
}

function requestCostEstimate(line, take) {
  const seconds = [...line.text].length / (line.locale === "ar" ? 13 : 15);
  const prompt = takeInstructions(line, take);
  const inputTokens = Math.ceil(([...prompt, ...line.text].length) / 2 * 1.5);
  const audioTokens = seconds * OUTPUT_RATE;
  return { seconds, audioTokens, inputTokens, usd: (audioTokens * AUDIO_USD_PER_MILLION + inputTokens * TEXT_USD_PER_MILLION) / 1_000_000 };
}

function requestCostCeiling(line, take) {
  const expectedSeconds = [...line.text].length / (line.locale === "ar" ? 13 : 15);
  const outputCap = Math.max(192, Math.ceil(expectedSeconds * OUTPUT_RATE * 1.5 + 64));
  const promptTokens = Math.ceil(([...takeInstructions(line, take), ...line.text].length) / 2 * 1.5);
  return outputCap * AUDIO_USD_PER_MILLION / 1_000_000 + promptTokens * TEXT_USD_PER_MILLION / 1_000_000;
}

export function estimateTakes(lines) {
  let seconds = 0;
  let audioTokens = 0;
  let inputTokens = 0;
  let count = 0;
  for (const line of lines) for (const take of line.takes) {
    const estimate = requestCostEstimate(line, take);
    seconds += estimate.seconds * EXPECTED_ATTEMPTS;
    audioTokens += estimate.audioTokens * EXPECTED_ATTEMPTS;
    inputTokens += estimate.inputTokens * EXPECTED_ATTEMPTS;
    count += 1;
  }
  return { count, seconds, audioTokens, inputTokens, usd: (audioTokens * AUDIO_USD_PER_MILLION + inputTokens * TEXT_USD_PER_MILLION) / 1_000_000 };
}

function measuredCost(usage) {
  if (!usage) return null;
  const inputText = usage.input_token_details?.text_tokens ?? usage.input_tokens ?? 0;
  const inputAudio = usage.input_token_details?.audio_tokens ?? 0;
  const outputText = usage.output_token_details?.text_tokens ?? 0;
  const outputAudio = usage.output_token_details?.audio_tokens ?? 0;
  return (inputText * TEXT_USD_PER_MILLION + outputText * 24 + inputAudio * 32 + outputAudio * AUDIO_USD_PER_MILLION) / 1_000_000;
}

function attempt(line, take, apiKey, maxOutputTokens) {
  const prompt = takeInstructions(line, take);
  const fullInstructions = `${prompt} النص المطلوب نطقه حرفيًا: ${JSON.stringify(line.text)}`;
  return new Promise((resolveAttempt, rejectAttempt) => {
    const socket = new WebSocket(`wss://api.openai.com/v1/realtime?model=${MODEL}`, {
      headers: { Authorization: `Bearer ${apiKey}` }, perMessageDeflate: false, handshakeTimeout: 30_000, maxPayload: 8 * 1024 * 1024,
    });
    const audio = [];
    const transcripts = [];
    let ready = false;
    let finished = false;
    const timeout = setTimeout(() => finishError(new Error("Realtime response timed out")), 60_000);
    const finishError = (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      socket.close();
      rejectAttempt(error);
    };
    socket.on("error", finishError);
    socket.on("close", (code, reason) => { if (!finished) finishError(new Error(`Realtime socket closed (${code}): ${reason.toString().slice(0, 120)}`)); });
    socket.on("open", () => socket.send(JSON.stringify({
      type: "session.update", session: {
        type: "realtime", model: MODEL, output_modalities: ["audio"], instructions: fullInstructions,
        reasoning: { effort: "minimal" }, audio: { output: { format: { type: "audio/pcm", rate: 24000 }, voice: take.voice },
        } },
    })));
    socket.on("message", (raw) => {
      let event;
      try { event = JSON.parse(raw.toString()); } catch { finishError(new Error("Realtime sent invalid JSON")); return; }
      if (event.type === "error") finishError(new Error(`Realtime error: ${event.error?.message ?? "unknown provider error"}`));
      else if (event.type === "session.updated" && !ready) {
        ready = true;
        socket.send(JSON.stringify({ type: "response.create", response: { output_modalities: ["audio"], instructions: fullInstructions, max_output_tokens: maxOutputTokens } }));
      } else if (event.type === "response.output_audio.delta") audio.push(Buffer.from(event.delta, "base64"));
      else if (event.type === "response.output_audio_transcript.done" && typeof event.transcript === "string") transcripts.push(event.transcript);
      else if (event.type === "response.done") {
        const response = event.response ?? {};
        if (response.status && response.status !== "completed") {
          const error = new Error(`Realtime response ended with status ${response.status}`);
          error.usage = response.usage ?? null;
          finishError(error);
          return;
        }
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        socket.close();
        resolveAttempt({ audio: Buffer.concat(audio), transcript: transcripts.join(" "), usage: response.usage ?? null });
      }
    });
  });
}

function writeWav(path, audio) {
  let start = 0;
  let end = audio.length - audio.length % 2;
  const samples = new Int16Array(audio.buffer, audio.byteOffset, Math.floor(audio.byteLength / 2));
  let first = -1;
  let last = -1;
  for (let index = 0; index < samples.length; index += 1) if (Math.abs(samples[index]) > 260) { if (first < 0) first = index; last = index; }
  if (first >= 0) { start = Math.max(0, (first - 5760) * 2); end = Math.min(end, (last + 5761) * 2); }
  const pcm = audio.subarray(start, end);
  const wav = Buffer.alloc(44 + pcm.length);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + pcm.length, 4); wav.write("WAVE", 8);
  wav.write("fmt ", 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(pcm.length, 40); pcm.copy(wav, 44);
  writeFileSync(path, wav);
  return pcm.length / 48000;
}

function fileName(line, take) { return `${line.lineKey}-${take.id}.m4a`; }

function readBudgetSpend() {
  if (!existsSync(BUDGET_FILE)) return 0;
  const budget = JSON.parse(readFileSync(BUDGET_FILE, "utf8"));
  const spent = Number(budget.spentUsd);
  if (!Number.isFinite(spent) || spent < 0) throw new Error("Invalid measured spend in the take budget file");
  return spent;
}

function saveBudgetSpend(spentUsd) {
  writeFileSync(BUDGET_FILE, `${JSON.stringify({ spentUsd: Number(spentUsd.toFixed(8)) }, null, 2)}\n`);
}

export function pageHtml(lines) {
  const embedded = JSON.stringify(lines).replace(/</gu, "\\u003c");
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>اختيار أصوات ناقة</title>
<style>
:root{color-scheme:dark;--bg:#111310;--panel:#1a1e19;--ink:#f1eee5;--muted:#b9bcaf;--line:#383e34;--gold:#e0bd79;--green:#a3c79c}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 90% 0,#292a1e 0,transparent 42%),var(--bg);color:var(--ink);font:16px/1.65 system-ui,-apple-system,"Segoe UI",sans-serif}.wrap{max-width:1100px;margin:0 auto;padding:36px 22px 80px}h1{font-size:clamp(2rem,5vw,3.2rem);line-height:1.2;margin:0 0 8px;letter-spacing:-.03em}header p{color:var(--muted);margin:0 0 22px}.toolbar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:13px 0;background:#111310eF;backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}button{font:inherit;color:var(--ink);background:#242a22;border:1px solid #59604f;border-radius:10px;padding:10px 15px;min-height:44px;cursor:pointer}button:hover{border-color:var(--gold)}button.primary{background:var(--gold);border-color:var(--gold);color:#1b1b15;font-weight:700}.locale{margin-inline-start:auto;display:flex;gap:8px}.locale button[aria-pressed=true]{border-color:var(--gold);color:var(--gold)}.hint{font-size:.88rem;color:var(--muted);flex-basis:100%}.rows{display:grid;gap:14px;padding-top:18px}.row{background:linear-gradient(125deg,#1b201a,#171a16);border:1px solid var(--line);border-radius:14px;padding:17px 19px}.row-head{display:flex;gap:12px;align-items:baseline;color:var(--muted);font-size:.9rem}.number{color:var(--gold);font-variant-numeric:tabular-nums}.speaker{font-weight:650;color:var(--ink)}.text{font-size:1.2rem;line-height:1.8;margin:10px 0 15px;overflow-wrap:anywhere}.takes{display:grid;grid-template-columns:repeat(auto-fit,minmax(205px,1fr));gap:9px}.take{display:flex;align-items:center;gap:9px;border:1px solid #3b4338;border-radius:10px;padding:9px 10px;color:var(--ink);background:#151813;min-height:52px}.take input{width:18px;height:18px;accent-color:var(--gold);margin:0}.take span{flex:1;font-size:.92rem}.take button{min-height:36px;padding:5px 10px;font-size:.85rem}.empty{color:var(--muted);padding:28px 0}body[dir=ltr] .wrap{text-align:left}body[dir=ltr] .locale{margin-left:auto;margin-right:0}@media(max-width:600px){.wrap{padding:25px 14px 50px}.toolbar{position:static}.locale{margin-inline-start:0}.row{padding:14px}.text{font-size:1.1rem}.takes{grid-template-columns:1fr}}
</style><main class="wrap"><header><h1>أصوات مكالمة ناقة</h1><p>استمع لكل أداء واختر الأنسب. النصوص كما هي في العرض؛ تشغيل المكالمة الكاملة يستخدم اختيارات اللغة المحددة.</p></header><div class="toolbar"><button class="primary" id="playAll">اسمع المكالمة كاملة باختياراتي</button><button id="stop">إيقاف</button><button id="export">Export picks</button><div class="locale"><button data-locale="ar" aria-pressed="true">العربية</button><button data-locale="en" aria-pressed="false">English</button></div><div class="hint" id="status" aria-live="polite">اختياراتك محفوظة في هذه الصفحة، وملف JSON ينزّل عند الضغط على Export picks.</div></div><section class="rows" id="rows"></section></main>
<script>
const lines=${embedded};const rows=document.getElementById('rows');let state={};try{state=JSON.parse(localStorage.getItem('naqah-voice-picks')||'{}')}catch{}let locale='ar';let active=null;
const label=(take,line)=>{if(line.locale==='en')return line.role==='naqah'?'Voice 1 (Marin)':'Voice 1 (Cedar)';if(line.role==='naqah')return take.id==='take-1'?'صوت 1 (ماري)':take.id==='take-2'?'صوت 2 (ماري، ناگة)':'صوت 3 (كورال)';return take.id==='take-1'?'صوت 1 (سيدار)':take.id==='take-2'?'صوت 2 (آش)':'صوت 3 (إيكو)'};
function save(){try{localStorage.setItem('naqah-voice-picks',JSON.stringify(state))}catch{}}
function render(){rows.innerHTML='';const shown=lines.filter(x=>x.locale===locale);for(const [index,line]of shown.entries()){const row=document.createElement('article');row.className='row';row.innerHTML='<div class="row-head"><span class="number">'+String(index+1).padStart(2,'0')+'</span><span class="speaker">'+(line.role==='naqah'?'ناقة / NAQAH':'أحمد / Ahmed')+'</span><span>'+line.label+'</span></div><div class="text" dir="'+(locale==='ar'?'rtl':'ltr')+'"></div><div class="takes"></div>';row.querySelector('.text').textContent=line.text;const takeBox=row.querySelector('.takes');for(const take of line.takes.filter(x=>x.ok)){const choice=document.createElement('div');choice.className='take';const radio=document.createElement('input');radio.type='radio';radio.id=line.lineKey+'-'+take.id;radio.name=line.lineKey;radio.checked=(state[line.lineKey]||line.takes.find(x=>x.ok)?.id)===take.id;radio.setAttribute('aria-label','اختيار '+label(take,line));radio.addEventListener('change',()=>{state[line.lineKey]=take.id;save()});const name=document.createElement('label');name.htmlFor=radio.id;name.textContent=label(take,line);const play=document.createElement('button');play.type='button';play.textContent='استمع';play.setAttribute('aria-label','استمع إلى '+label(take,line));play.addEventListener('click',()=>playTake(line,take));choice.append(radio,name,play);takeBox.append(choice)}rows.append(row)} }
async function playTake(line,take){if(active){active.pause();active=null}const audio=new Audio('./'+line.lineKey+'-'+take.id+'.m4a');active=audio;try{await audio.play();await new Promise(resolve=>{audio.onended=resolve;audio.onerror=resolve;audio.onpause=resolve})}catch{document.getElementById('status').textContent='تعذّر تشغيل الملف. افتح index.html مباشرة من مجلد الصوت.'}if(active===audio)active=null}
document.getElementById('playAll').addEventListener('click',async()=>{document.getElementById('status').dataset.stop='0';for(const line of lines.filter(x=>x.locale===locale)){if(document.getElementById('status').dataset.stop==='1')break;const selected=state[line.lineKey];const take=line.takes.find(x=>x.id===selected&&x.ok)||line.takes.find(x=>x.ok);if(take)await playTake(line,take);if(document.getElementById('status').dataset.stop==='1')break}});
document.getElementById('stop').addEventListener('click',()=>{document.getElementById('status').dataset.stop='1';if(active){active.pause();active.currentTime=0;active=null}});
document.getElementById('export').addEventListener('click',()=>{for(const line of lines){const valid=line.takes.find(x=>x.id===state[line.lineKey]&&x.ok)||line.takes.find(x=>x.ok);if(valid)state[line.lineKey]=valid.id}save();const blob=new Blob([JSON.stringify(Object.fromEntries(lines.filter(x=>state[x.lineKey]).map(x=>[x.lineKey,state[x.lineKey]])),null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='picks.json';a.click();URL.revokeObjectURL(a.href)});
for(const button of document.querySelectorAll('[data-locale]'))button.addEventListener('click',()=>{locale=button.dataset.locale;document.documentElement.lang=locale;document.body.dir=locale==='ar'?'rtl':'ltr';for(const b of document.querySelectorAll('[data-locale]'))b.setAttribute('aria-pressed',String(b===button));render()});render();
</script></html>`;
}

async function run() {
  const { dryRun } = readArgs(process.argv.slice(2));
  let vite;
  try {
    vite = await createServer({ configFile: false, root, appType: "custom", server: { middlewareMode: true }, resolve: { alias: { "@": join(root, "src") } }, logLevel: "error" });
    const [landingModule, hashModule] = await Promise.all([vite.ssrLoadModule("/src/i18n/messages/landing.ts"), vite.ssrLoadModule("/src/lib/callAudio/hash.ts")]);
    const lines = collectLandingLines(landingModule.landing, hashModule);
    const priorSpend = readBudgetSpend();
    const priorCatalog = existsSync(join(TAKE_DIR, "catalog.json")) ? JSON.parse(readFileSync(join(TAKE_DIR, "catalog.json"), "utf8")) : [];
    const priorByKey = new Map(priorCatalog.map((line) => [line.lineKey, line]));
    const pendingLines = lines.map((line) => ({ ...line, takes: line.takes.filter((take) => {
      const old = priorByKey.get(line.lineKey)?.takes?.find((candidate) => candidate.id === take.id && candidate.ok);
      return !old || !old.file || !existsSync(join(TAKE_DIR, old.file));
    }) })).filter((line) => line.takes.length);
    const allTakes = pendingLines.flatMap((line) => line.takes.map((take) => ({ line, take })));
    const estimate = estimateTakes(pendingLines);
    console.log(`Take preflight: ${lines.length} display lines; ${estimate.count} takes need generation; ${estimate.seconds.toFixed(1)} expected seconds across ${EXPECTED_ATTEMPTS.toFixed(2)} attempts per take.`);
    console.log(`Estimate: audio ${(estimate.audioTokens * AUDIO_USD_PER_MILLION / 1_000_000).toFixed(4)} + prompt text ${(estimate.inputTokens * TEXT_USD_PER_MILLION / 1_000_000).toFixed(4)} = $${estimate.usd.toFixed(4)}; prior measured spend $${priorSpend.toFixed(5)}. Generation ceiling $${DRY_RUN_LIMIT_USD.toFixed(2)}; hard cap $${HARD_CAP_USD.toFixed(2)}.`);
    if (priorSpend + estimate.usd > DRY_RUN_LIMIT_USD) throw new Error("Dry-run estimate plus prior measured spend exceeds $0.85; no API calls made.");
    if (dryRun) return;
    const apiKey = readApiKey();
    if (!apiKey) throw new Error("OPENAI_API_KEY is missing; set it in .env.local or the process environment");
    if (!existsSync("/usr/bin/afconvert")) throw new Error("/usr/bin/afconvert is required to encode compact AAC clips");
    mkdirSync(TAKE_DIR, { recursive: true });
    const tempDir = await mkdtemp(join(tmpdir(), "naqah-voice-takes-"));
    const catalog = lines.map((line) => ({ ...line, takes: priorByKey.get(line.lineKey)?.takes ?? [] }));
    let measuredSpend = priorSpend;
    const invocationStart = measuredSpend;
    let takeCount = 0;
    let workIndex = 0;
    let failures = 0;
    try {
      for (const [lineIndex, line] of lines.entries()) {
        const takeEntries = catalog[lineIndex].takes.filter((entry) => entry.ok && existsSync(join(TAKE_DIR, entry.file)));
        for (const take of line.takes) {
          const previouslyVerified = takeEntries.find((candidate) => candidate.id === take.id && candidate.ok && candidate.file && existsSync(join(TAKE_DIR, candidate.file)));
          if (previouslyVerified) { takeCount += 1; continue; }
          let transcript = "";
          let accepted;
          let attempts = 0;
          let takeSpend = 0;
          const costEstimate = requestCostEstimate(line, take);
          const expectedSeconds = costEstimate.seconds;
          const outputCap = Math.max(192, Math.ceil(expectedSeconds * OUTPUT_RATE * 1.5 + 64));
          const promptTokens = Math.ceil(([...takeInstructions(line, take), ...line.text].length) / 2 * 1.5);
          while (attempts <= RETRIES && !accepted) {
            const currentCeiling = outputCap * AUDIO_USD_PER_MILLION / 1_000_000 + promptTokens * TEXT_USD_PER_MILLION / 1_000_000;
            const future = allTakes.slice(workIndex + 1).reduce((sum, futureTake) => sum + requestCostCeiling(futureTake.line, futureTake.take), 0);
            if (measuredSpend + currentCeiling + future >= HARD_CAP_USD) throw new Error("Stopped before request: projected measured usage could reach the $1.00 hard cap");
            attempts += 1;
            try {
              const result = await attempt(line, take, apiKey, outputCap);
              const actual = measuredCost(result.usage) ?? costEstimate.usd;
              measuredSpend += actual;
              takeSpend += actual;
              saveBudgetSpend(measuredSpend);
              transcript = result.transcript;
              if (result.audio.length && normalizeTranscript(transcript) === normalizeTranscript(line.text)) accepted = result;
            } catch (error) {
              const actual = measuredCost(error.usage) ?? currentCeiling;
              measuredSpend += actual;
              takeSpend += actual;
              saveBudgetSpend(measuredSpend);
              transcript = `ERROR: ${error.message}`;
            }
            console.log(`${accepted ? "PASS" : attempts <= RETRIES ? "RETRY" : "FAIL"} ${line.locale}/${line.role} ${line.lineKey} ${take.id} attempt ${attempts}; measured $${measuredSpend.toFixed(5)}`);
            if (measuredSpend >= HARD_CAP_USD) throw new Error("Stopped immediately at the $1.00 measured usage cap");
          }
          if (!accepted) {
            failures += 1;
            takeEntries.push({ ...take, ok: false, attempts, transcript, usageUsd: Number(takeSpend.toFixed(8)) });
            console.error(`Verification failed after ${attempts} attempts for ${line.locale}/${line.role} ${line.lineKey} ${take.id}: ${JSON.stringify(transcript)}`);
            catalog[lineIndex] = { ...line, takes: takeEntries };
            writeFileSync(join(TAKE_DIR, "catalog.json"), `${JSON.stringify(catalog, null, 2)}\n`);
            workIndex += 1;
            continue;
          }
          const wavPath = join(tempDir, `${line.lineKey}-${take.id}.wav`);
          const m4aPath = join(TAKE_DIR, fileName(line, take));
          const duration = writeWav(wavPath, accepted.audio);
          const encoded = spawnSync("/usr/bin/afconvert", ["-f", "m4af", "-d", "aac", "-b", "36000", "-c", "1", wavPath, m4aPath], { encoding: "utf8" });
          if (encoded.status !== 0 || !existsSync(m4aPath)) throw new Error(`afconvert failed: ${encoded.stderr || encoded.error?.message || "unknown error"}`);
          takeCount += 1;
          takeEntries.push({ ...take, ok: true, attempts, transcript, duration, usageUsd: Number(takeSpend.toFixed(8)), file: fileName(line, take) });
          workIndex += 1;
          catalog[lineIndex] = { ...line, takes: takeEntries };
          writeFileSync(join(TAKE_DIR, "catalog.json"), `${JSON.stringify(catalog, null, 2)}\n`);
        }
        catalog[lineIndex] = { ...line, takes: takeEntries };
      }
      writeFileSync(join(TAKE_DIR, "catalog.json"), `${JSON.stringify(catalog, null, 2)}\n`);
      writeFileSync(join(TAKE_DIR, "index.html"), pageHtml(catalog));
    } finally { await rm(tempDir, { recursive: true, force: true }); }
    console.log(`Finished ${takeCount}/${lines.reduce((sum, line) => sum + line.takes.length, 0)} verified takes; ${failures} verification failures; measured usage $${measuredSpend.toFixed(5)} total ($${(measuredSpend - invocationStart).toFixed(5)} this run); remaining under $1 cap $${Math.max(0, HARD_CAP_USD - measuredSpend).toFixed(5)}.`);
    console.log(`Listening page: ${join(TAKE_DIR, "index.html")}`);
    if (failures) process.exitCode = 2;
  } finally { await vite?.close(); }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) run().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
