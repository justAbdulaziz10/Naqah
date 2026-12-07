/**
 * Workspace factories: an empty workspace for onboarding, and a realistic
 * sample farm for the investor demo ("Explore the demo").
 */
import { RESOURCE_KINDS } from "./catalog";
import { claimDueWorkerCall, completeWorkerReport, confirmTask, resolveWorkerCallAttempt, startTaskVerification, submitOwnerInstructionBatch } from "./actions";
import { atRiyadhTime, DAY, HOUR, MINUTE, RETRY_DELAY_MS } from "./clock";
import { claimDueOwnerCall, markOwnerCallAnswered, resolveOwnerCallAttempt } from "./ownerCalls";
import { placeReportCallAttempt, resolveReportCallAttempt, startReportCall } from "./reportCalls";
import { nextScheduledCall } from "./schedule";
import { uid } from "./id";
import type { Camel, Criterion, EmergencyCategory, Locale, Plan, Resource, Workspace } from "./types";

/** Made up for the sample farm. It may belong to a real person, so nothing may contact it. */
export const SAMPLE_WORKER_PHONE = "+966 50 000 0190";
/** Made up for the sample farm, like the worker's number. */
export const SAMPLE_OWNER_PHONE = "+966 55 000 0344";
const SAMPLE_FARM_NAMES = new Set(["عزبة الصفراء", "Al Safra Ranch"]);

const iso = (at: Date) => at.toISOString();

/** Build the sample's visible history through the same transitions used by the app. */
function addDemoHistory(ws: Workspace, locale: Locale, realNow: Date): Workspace {
  const ar = locale === "ar";
  const ultimate = ws.settings.plan === "ultimate";
  const nextWeekly = ultimate ? null : nextScheduledCall(realNow, "basic", ws.settings.callSchedule);
  const count = ultimate ? 24 : 4;
  const slots = Array.from({ length: count }, (_, index) => {
    if (nextWeekly) return new Date(nextWeekly.getTime() - (count - index) * 7 * DAY);
    return atRiyadhTime(realNow, 17, 0, -(count - index));
  });
  const missedIndex = ultimate ? 13 : 2;
  // Put the one attempt-2 report first so the existing call-chain selector cannot mistake it
  // for a retry of an earlier report (call logs themselves keep no shared run id).
  const retriedIndex = 0;
  const unknownIndex = ultimate ? 5 : 0;
  const correctionIndex = ultimate ? 8 : 3;
  const restockIndex = ultimate ? count - 6 : 1;
  const sickIndex = ultimate ? count - 9 : 0;
  const recoveredIndex = sickIndex + 1;
  const wadha = ws.camels[0];
  const mozna = ws.camels[2];

  ws.reports = [];
  ws.calls = [];
  ws.reportCalls = [];
  ws.taskTickets = [];
  ws.pendingWorkerCalls = [];
  ws.events = [];
  ws.ownerCallRun = null;
  ws.resources = ws.resources.map((resource) => ({ ...resource, level: "unknown", quantity: null, note: null, certainty: "unknown", updatedAt: null }));
  ws.camels = ws.camels.map((camel) => ({ ...camel, health: "healthy", healthNote: null, certainty: "reported", updatedAt: null }));
  ws.createdAt = iso(realNow);
  for (const question of ws.settings.customQuestions) question.createdAt = iso(slots[0]);

  const customAnswer = (index: number, slotIndex: number) => {
    const question = ws.settings.customQuestions[index];
    if (!question) return [];
    const questionText = index === 0
      ? { ar: "هل حلبت النوق اليوم؟ وكم تقريباً؟", en: "Were the camels milked today? Roughly how much?" }
      : { ar: "هل زار العزبة أحد غريب؟", en: "Did any visitors come to the ranch?" };
    let answerAr = index === 0 ? "إيه، حلبنا قرابة 38 لتر" : "ما جا أحد للعزبة";
    let answerEn = index === 0 ? "Yes, about 38 litres" : "No visitors came to the ranch";
    let certainty: "reported" | "approximate" | "unknown" = index === 0 ? "approximate" : "reported";
    if (slotIndex === unknownIndex && index === 0) {
      answerAr = "ما أدري، ما حسبت الكمية";
      answerEn = "I don't know; I didn't measure the amount";
      certainty = "unknown";
    }
    const answerText = { ar: answerAr, en: answerEn };
    return [{ questionId: question.id, question: questionText, answer: answerText[locale], answerText, certainty, followUp: false as const }];
  };

  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index];
    if (index === missedIndex) {
      const begun = startReportCall(ws, slot, "schedule", slot);
      ws = begun.ws;
      const runId = begun.run!.id;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const attemptAt = new Date(slot.getTime() + attempt * RETRY_DELAY_MS);
        ws = placeReportCallAttempt(ws, attemptAt, runId).ws;
        ws = resolveReportCallAttempt(ws, attemptAt, runId, false).ws;
      }
    } else {
      const begun = startReportCall(ws, slot, "schedule", slot);
      ws = begun.ws;
      const runId = begun.run!.id;
      const attempt = index === retriedIndex ? 2 : 1;
      if (attempt === 2) {
        ws = placeReportCallAttempt(ws, slot, runId).ws;
        ws = resolveReportCallAttempt(ws, slot, runId, false).ws;
        const retryAt = new Date(slot.getTime() + RETRY_DELAY_MS);
        ws = placeReportCallAttempt(ws, retryAt, runId).ws;
        ws = resolveReportCallAttempt(ws, retryAt, runId, true).ws;
      } else {
        ws = placeReportCallAttempt(ws, slot, runId).ws;
        ws = resolveReportCallAttempt(ws, slot, runId, true).ws;
      }

      const feedQty = index >= restockIndex ? 18 - (index - restockIndex) : Math.max(4, 25 - index);
      const restocked = index === restockIndex;
      const feedLevel = index === restockIndex - 1 ? "low" as const : "medium" as const;
      const healthUpdate = index === sickIndex
        ? [{ camelId: mozna.id, health: "sick" as const, note: ar ? "خاملة وحرارتها مرتفعة بحسب إفادة العامل" : "Lethargic with a high temperature, as reported by the worker", certainty: "reported" as const }]
        : index === recoveredIndex
          ? [{ camelId: mozna.id, health: "healthy" as const, note: ar ? "عادت لأكلها المعتاد" : "Back to her usual eating", certainty: "reported" as const }]
          : index === slots.length - 1
            ? [{ camelId: wadha.id, health: "watch" as const, note: ar ? "تعبانة وما أكلت من أمس" : "Tired and hasn't eaten since yesterday", certainty: "reported" as const }]
            : [];
      const feedNote = restocked
        ? (ar ? "وصلت حمولة جديدة من العلف" : "A new feed delivery arrived")
        : index === slots.length - 1
          ? (ar ? "يكفي قرابة يومين" : "About two days remain")
          : null;
      const reportDay = atRiyadhTime(slot, 17, 8);
      const healthAnswer = index === slots.length - 1
        ? { ar: "وضحة تعبانة وما أكلت من أمس", en: "Wadha is tired and hasn't eaten since yesterday" }
        : index === sickIndex
          ? { ar: "مزنة خاملة وتحتاج متابعة", en: "Mozna is lethargic and needs watching" }
          : index === recoveredIndex
            ? { ar: "مزنة رجعت لأكلها المعتاد", en: "Mozna is back to eating normally" }
            : { ar: "الحلال على المعتاد", en: "The herd is as usual" };
      const feedAnswer = restocked
        ? { ar: "وصل علف جديد، قرابة 18 كيس", en: "New feed arrived, about 18 bags" }
        : index === correctionIndex
          ? { ar: `تصحيح: قلت ${feedQty + 1} كيس، والصحيح قرابة ${feedQty} كيس`, en: `Correction: I said ${feedQty + 1} bags; it's about ${feedQty}` }
          : { ar: `قرابة ${feedQty} كيس${feedNote ? ` — ${feedNote}` : ""}`, en: `About ${feedQty} bags${feedNote ? ` — ${feedNote}` : ""}` };
      const waterAnswer = { ar: "الخزان ممتلئ", en: "The tank is full" };
      const answers = [
        { questionId: "herd_health", question: { ar: "كيف الحلال اليوم؟", en: "How are the camels today?" }, answer: healthAnswer[locale], answerText: healthAnswer, certainty: index === slots.length - 1 || index === sickIndex ? "reported" as const : "verified" as const, followUp: false },
        { questionId: "feed_level", question: { ar: "كم باقي من العلف عندكم؟", en: "How much feed is left?" }, answer: feedAnswer[locale], answerText: feedAnswer, certainty: "approximate" as const, followUp: false },
        { questionId: "water_level", question: { ar: "كيف الماء؟", en: "How is the water?" }, answer: waterAnswer[locale], answerText: waterAnswer, certainty: "reported" as const, followUp: false },
        ...customAnswer(0, index),
        ...customAnswer(1, index),
      ];
      const { ws: saved } = completeWorkerReport(ws, reportDay, {
        mode: "guided",
        answers,
        camelUpdates: healthUpdate,
        resourceUpdates: [
          { kind: "feed", level: restocked ? "good" : feedLevel, quantity: ar ? `قرابة ${feedQty} كيس` : `about ${feedQty} bags`, note: feedNote, certainty: "approximate" },
          { kind: "water", level: "good", quantity: ar ? "الخزان ممتلئ" : "tank full", note: null, certainty: "reported" },
          { kind: "fences", level: "good", quantity: null, note: null, certainty: "reported" },
          { kind: "medicine", level: index === restockIndex - 1 ? "low" : restocked ? "good" : "medium", quantity: restocked ? (ar ? "وصلت مستلزمات بيطرية" : "vet supplies restocked") : null, note: null, certainty: "reported" },
        ],
        herdAccountedFor: true,
        taskConfirmations: [],
      }, runId);
      ws = saved;
    }

    // Every scheduled owner summary happens after the worker run, including the night with no report.
    const ownerSlot = atRiyadhTime(slot, 19, 0);
    const ownerStart = claimDueOwnerCall(ws, ownerSlot);
    ws = ownerStart.ws;
    if (ownerStart.claim) {
      const claim = ownerStart.claim;
      const retry = index === slots.length - 4;
      if (retry) {
        ws = resolveOwnerCallAttempt(ws, ownerSlot, claim.runId, claim.attempt, "unanswered");
        const retryAt = new Date(ownerSlot.getTime() + RETRY_DELAY_MS);
        const next = claimDueOwnerCall(ws, retryAt);
        ws = next.ws;
        if (next.claim) {
          ws = markOwnerCallAnswered(ws, retryAt, next.claim.runId, next.claim.attempt);
          ws = resolveOwnerCallAttempt(ws, retryAt, next.claim.runId, next.claim.attempt, "completed");
        }
      } else {
        ws = markOwnerCallAnswered(ws, ownerSlot, claim.runId, claim.attempt);
        ws = resolveOwnerCallAttempt(ws, ownerSlot, claim.runId, claim.attempt, "completed");
      }
    }
  }

  if (ws.settings.plan === "ultimate") {
    // Older tickets are delivered, checked, and closed only after the worker explicitly confirms.
    const firstTaskAt = new Date(slots[8].getTime() + 3 * HOUR);
    const taskBatch = submitOwnerInstructionBatch(ws, firstTaskAt, [
      { message: ar ? "اطلب 30 كيس علف من المورد" : "Order 30 bags of feed from the supplier", actionable: true, scheduledFor: iso(new Date(firstTaskAt.getTime() + DAY)) },
      { message: ar ? "تفقد قفل البوابة الشرقية" : "Check the east gate latch", actionable: true, scheduledFor: iso(new Date(firstTaskAt.getTime() + DAY)) },
    ], "demo-history-closed-tasks");
    ws = taskBatch.ws;
    const instructionClaim = claimDueWorkerCall(ws, new Date(firstTaskAt.getTime() + 2 * MINUTE));
    ws = instructionClaim.ws;
    if (instructionClaim.pendingCallId) ws = resolveWorkerCallAttempt(ws, new Date(firstTaskAt.getTime() + 4 * MINUTE), instructionClaim.pendingCallId, "delivered").ws;

    const scheduledTasks = ws.taskTickets.filter((ticket) => ticket.scheduledFor !== null);
    const scheduledTask = scheduledTasks[0];
    const verifyAt = new Date(Date.parse(scheduledTask.scheduledFor!) + MINUTE);
    const verifyStart = startTaskVerification(ws, verifyAt, scheduledTask.id);
    ws = verifyStart.ws;
    const verificationClaim = claimDueWorkerCall(ws, new Date(verifyAt.getTime() + MINUTE));
    ws = verificationClaim.ws;
    if (verificationClaim.pendingCallId) {
      ws = resolveWorkerCallAttempt(ws, new Date(verifyAt.getTime() + 3 * MINUTE), verificationClaim.pendingCallId, "delivered").ws;
      for (const task of scheduledTasks) ws = confirmTask(ws, new Date(verifyAt.getTime() + 4 * MINUTE), task.id, true, "worker_task_verification");
    }

    // Keep the existing Call Lab task exactly as authored; its wording is a recorded voice line.
    const latestOwnerCall = new Date(atRiyadhTime(slots.at(-1)!, 19, 0).getTime() + 3 * MINUTE);
    const openBatch = submitOwnerInstructionBatch(ws, latestOwnerCall, [
      { message: ar ? "انقل وضحة للحظيرة المظللة وراقب أكلها" : "Move Wadha to the shaded pen and watch her eating", actionable: true, scheduledFor: null },
      { message: ar ? "تفقد السقاية بكرة" : "Check the water trough tomorrow", actionable: true, scheduledFor: iso(atRiyadhTime(realNow, 17, 0, 1)) },
    ], "demo-open-tasks");
    ws = openBatch.ws;
    const openClaim = claimDueWorkerCall(ws, new Date(latestOwnerCall.getTime() + 2 * MINUTE));
    ws = openClaim.ws;
    if (openClaim.pendingCallId) ws = resolveWorkerCallAttempt(ws, new Date(latestOwnerCall.getTime() + 3 * MINUTE), openClaim.pendingCallId, "delivered").ws;
  }

  ws.lastUpdateAt = ws.reports.at(-1)?.at ?? null;
  if (nextWeekly) ws.clockOffsetMs = nextWeekly.getTime() - 2 * MINUTE - realNow.getTime();
  return ws;
}

/**
 * Sample ranches saved in a browser before the sample numbers changed still hold the old ones, which may
 * belong to real people. Give the sample ranch today's made-up numbers; any other ranch is left as it is.
 */
export function withCurrentSampleContacts(ws: Workspace): Workspace {
  if (!SAMPLE_FARM_NAMES.has(ws.settings.farm.name)) return ws;
  if (ws.settings.worker.phone === SAMPLE_WORKER_PHONE && ws.settings.owner.phone === SAMPLE_OWNER_PHONE) return ws;
  return {
    ...ws,
    settings: {
      ...ws.settings,
      owner: { ...ws.settings.owner, phone: SAMPLE_OWNER_PHONE },
      worker: { ...ws.settings.worker, phone: SAMPLE_WORKER_PHONE },
    },
  };
}

export function defaultCriteria(): Criterion[] {
  return (["sick_camel", "missing_camel", "low_feed", "low_water", "fence_damage", "medicine_low"] as const).map((kind) => ({
    id: uid("crt"),
    kind,
    label: null,
    enabled: kind !== "medicine_low",
  }));
}

export function defaultEmergencies(): EmergencyCategory[] {
  return (["injury", "missing_camel", "fire", "death"] as const).map((kind) => ({ id: uid("emg"), kind, label: null }));
}

function emptyResources(present: boolean): Resource[] {
  return RESOURCE_KINDS.map((kind) => ({
    kind,
    present: present && kind !== "shelter",
    level: "unknown",
    quantity: null,
    note: null,
    certainty: "unknown",
    updatedAt: null,
  }));
}

/** New owners start on Basic. Ultimate is granted manually to approved test accounts (no billing). */
export function createEmptyWorkspace(plan: Plan = "basic"): Workspace {
  return {
    version: 1,
    setupComplete: false,
    createdAt: new Date().toISOString(),
    settings: {
      plan,
      owner: { name: "", phone: "" },
      farm: { name: "", location: "" },
      worker: { id: uid("wkr"), name: "", phone: "", language: "ar" },
      otherWorkers: [],
      herdCount: null,
      herdCountReviewedAt: null,
      customQuestions: [],
      reportMode: "guided",
      questionPlan: [],
      criteria: defaultCriteria(),
      emergencies: defaultEmergencies(),
      window: null,
      callSchedule: null,
    },
    camels: [],
    resources: emptyResources(true),
    lastUpdateAt: null,
    reports: [],
    calls: [],
    taskTickets: [],
    noAnswerTickets: [],
    pendingWorkerCalls: [],
    reportCalls: [],
    relays: [],
    events: [],
    clockOffsetMs: 0,
    ownerAllowanceUsedAt: null,
    missedNotificationAt: null,
  };
}

const CAMELS: Record<Locale, [string, string, Camel["sex"], number][]> = {
  ar: [
    ["وضحة", "SA-0141", "female", 7],
    ["شعلة", "SA-0142", "female", 5],
    ["مزنة", "SA-0157", "female", 9],
    ["الحمرا", "SA-0163", "female", 4],
    ["غيمة", "SA-0178", "female", 6],
    ["ريم", "SA-0180", "female", 3],
    ["هدّاج", "SA-0102", "male", 11],
    ["فاتنة", "SA-0191", "female", 2],
  ],
  en: [
    ["Wadha", "SA-0141", "female", 7],
    ["Shaala", "SA-0142", "female", 5],
    ["Mozna", "SA-0157", "female", 9],
    ["Hamra", "SA-0163", "female", 4],
    ["Ghaima", "SA-0178", "female", 6],
    ["Reem", "SA-0180", "female", 3],
    ["Haddaj", "SA-0102", "male", 11],
    ["Fatinah", "SA-0191", "female", 2],
  ],
};

/**
 * Sample farm with one prior report (yesterday, end of workday), so every
 * screen has real-looking content before the investor runs a call.
 */
export function createDemoWorkspace(
  locale: Locale,
  plan: Plan = "ultimate",
  realNow = new Date(),
  options: { livedIn?: boolean } = {},
): Workspace {
  const ws = createEmptyWorkspace(plan);
  const ar = locale === "ar";
  const yesterday = atRiyadhTime(realNow, 17, 40, -1);
  const y = yesterday.toISOString();
  // The owner hears the report at their own call time (19:00 below), not straight after it is saved.
  const ownerCall = yesterday.getTime() + 80 * MINUTE;

  ws.setupComplete = true;
  ws.settings.owner = { name: ar ? "عبدالله الدوسري" : "Abdullah Al-Dosari", phone: SAMPLE_OWNER_PHONE };
  ws.settings.farm = {
    name: ar ? "عزبة الصفراء" : "Al Safra Ranch",
    location: ar ? "الخرج، منطقة الرياض" : "Al-Kharj, Riyadh Region",
    coords: { lat: 24.155, lon: 47.334 },
  };
  ws.settings.worker = { id: uid("wkr"), name: ar ? "أحمد" : "Ahmed", phone: SAMPLE_WORKER_PHONE, language: ar ? "ar" : "en" };
  ws.settings.otherWorkers = [{ id: uid("wkr"), name: ar ? "سالم" : "Salem", phone: "", language: ar ? "ar" : "en" }];
  ws.settings.customQuestions = [
    {
      id: uid("cq"),
      text: ar ? "هل حلبت النوق اليوم؟ وكم تقريباً؟" : "Were the camels milked today? Roughly how much?",
      createdAt: y,
    },
    {
      id: uid("cq"),
      text: ar ? "هل زار العزبة أحد غريب؟" : "Did any visitors come to the ranch?",
      createdAt: y,
    },
  ];
  // NAQAH calls the worker at the end of the workday: Basic every Thursday, Ultimate every day.
  ws.settings.callSchedule = { day: plan === "basic" ? 4 : null, time: "17:00" };
  ws.settings.ownerCallSchedule = { day: plan === "basic" ? 4 : null, time: "19:00" };

  ws.settings.herdCount = 42;
  ws.camels = CAMELS[locale].map(([name, tag, sex, age]) => ({
    id: uid("cml"),
    name,
    tag,
    sex,
    ageYears: age,
    health: "healthy",
    healthNote: null,
    certainty: "reported",
    updatedAt: y,
  }));
  const wadha = ws.camels[0];
  wadha.health = "watch";
  wadha.healthNote = ar ? "تأكل أقل من المعتاد منذ يومين" : "Eating less than usual for two days";

  ws.resources = ws.resources.map((r) => {
    const base = { ...r, present: r.kind !== "shelter", certainty: "reported" as const, updatedAt: y };
    switch (r.kind) {
      case "feed":
        return { ...base, level: "medium" as const, quantity: ar ? "قرابة 20 كيس" : "about 20 bags", certainty: "approximate" as const };
      case "water":
        return { ...base, level: "good" as const };
      case "fences":
        return { ...base, level: "good" as const };
      case "medicine":
        return { ...base, level: "medium" as const };
      default:
        return { ...base, present: false, updatedAt: null, certainty: "unknown" as const };
    }
  });

  const callId = uid("call");
  const reportId = uid("rep");
  ws.reports.push({
    id: reportId,
    at: y,
    callId,
    answers: ws.settings.customQuestions.map((q, i) => ({
      questionId: q.id,
      question: { ar: q.text, en: q.text },
      answer: i === 0 ? (ar ? "إيه، قرابة 40 لتر" : "Yes, about 40 litres") : ar ? "لا، ما جا أحد" : "No visitors",
      certainty: i === 0 ? ("approximate" as const) : ("reported" as const),
      followUp: false,
    })),
    findings: [
      {
        id: uid("fnd"),
        criterionId: ws.settings.criteria[0].id,
        text: {
          ar: "وضحة تحت الملاحظة — تأكل أقل من المعتاد منذ يومين",
          en: "Wadha is under watch — eating less than usual for two days",
        },
      },
    ],
  });
  ws.lastUpdateAt = y;
  ws.calls.push(
    {
      id: callId,
      kind: "worker_report",
      direction: "outbound",
      party: "worker",
      at: y,
      outcome: "completed",
      attempt: null,
      summary: { ar: "تحديث مكتمل — 1 ملاحظة مهمة", en: "Update completed — 1 important finding" },
      ticketId: null,
      reportId,
    },
    {
      id: uid("call"),
      kind: "owner_notification",
      direction: "outbound",
      party: "owner",
      at: new Date(ownerCall).toISOString(),
      outcome: "completed",
      attempt: null,
      summary: { ar: "أُبلغ المالك بالتحديث", en: "Owner briefed on the update" },
      ticketId: null,
      reportId,
    },
  );

  if (plan === "ultimate") {
    const t1 = uid("tsk");
    ws.taskTickets.push(
      {
        id: t1,
        instruction: ar ? "انقل وضحة للحظيرة المظللة وراقب أكلها" : "Move Wadha to the shaded pen and watch her eating",
        createdAt: new Date(ownerCall + 3 * MINUTE).toISOString(),
        scheduledFor: null,
        status: "open",
        closedAt: null,
        closedVia: null,
      },
      {
        id: uid("tsk"),
        instruction: ar ? "اطلب 30 كيس علف من المورد" : "Order 30 bags of feed from the supplier",
        createdAt: new Date(yesterday.getTime() - 26 * HOUR).toISOString(),
        scheduledFor: new Date(yesterday.getTime() - 20 * HOUR).toISOString(),
        status: "closed",
        closedAt: new Date(yesterday.getTime() - 19 * HOUR).toISOString(),
        closedVia: "worker_task_verification",
      },
    );
    ws.calls.push({
      id: uid("call"),
      kind: "worker_instruction",
      direction: "outbound",
      party: "worker",
      at: new Date(ownerCall + 6 * MINUTE).toISOString(),
      outcome: "completed",
      attempt: 1,
      summary: ar
        ? { ar: "وصلت التعليمات للعامل: «انقل وضحة للحظيرة المظللة وراقب أكلها»", en: "Instruction delivered: “انقل وضحة للحظيرة المظللة وراقب أكلها”" }
        : { ar: "وصلت التعليمات للعامل: «Move Wadha to the shaded pen and watch her eating»", en: "Instruction delivered: “Move Wadha to the shaded pen and watch her eating”" },
      ticketId: t1,
      reportId: null,
    });
  }

  ws.events.push(
    {
      id: uid("evt"),
      at: y,
      tone: "success",
      text: { ar: `حُفظ تحديث العزبة من ${ws.settings.worker.name}`, en: `Farm update saved from ${ws.settings.worker.name}` },
    },
    {
      id: uid("evt"),
      at: new Date(ownerCall).toISOString(),
      tone: "success",
      text: { ar: "اتصلت ناقة بالمالك وأبلغته بالتحديث", en: "NAQAH called the owner with the update" },
    },
  );

  if (options.livedIn) return addDemoHistory(ws, locale, realNow);
  // Small domain fixture used by call simulations and tests; keep its one-report rhythm.
  const nextCall = plan === "basic" ? nextScheduledCall(realNow, plan, ws.settings.callSchedule) : null;
  if (nextCall) {
    ws.clockOffsetMs = nextCall.getTime() - 2 * MINUTE - realNow.getTime();
    const shift = nextCall.getTime() - 7 * DAY + 12 * MINUTE - yesterday.getTime();
    const move = (value: string) => new Date(Date.parse(value) + shift).toISOString();
    ws.reports[0].at = move(ws.reports[0].at);
    ws.lastUpdateAt = ws.reports[0].at;
    for (const call of ws.calls) call.at = move(call.at);
    for (const event of ws.events) event.at = move(event.at);
    for (const camel of ws.camels) if (camel.updatedAt) camel.updatedAt = move(camel.updatedAt);
    for (const resource of ws.resources) if (resource.updatedAt) resource.updatedAt = move(resource.updatedAt);
    for (const question of ws.settings.customQuestions) question.createdAt = move(question.createdAt);
  }
  return ws;
}
