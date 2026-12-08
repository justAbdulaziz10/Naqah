/**
 * The demo's lived-in history: weeks of reports, calls, retries and tasks built through the same
 * transitions the app uses. Loaded only when a visitor starts the demo, so it never weighs on other pages.
 */
import { claimDueWorkerCall, completeWorkerCallback, completeWorkerReport, confirmTask, resolveWorkerCallAttempt, retryUndeliveredCall, startTaskVerification, submitOwnerInstructionBatch } from "./actions";
import { atRiyadhTime, DAY, HOUR, MINUTE, RETRY_DELAY_MS } from "./clock";
import { claimDueOwnerCall, markOwnerCallAnswered, resolveOwnerCallAttempt } from "./ownerCalls";
import { placeReportCallAttempt, resolveReportCallAttempt, startReportCall } from "./reportCalls";
import { nextScheduledCall } from "./schedule";
import { createDemoWorkspace } from "./seed";
import { CURRENT_DEMO_VERSION } from "./sampleVersion";
import type { Locale, Plan, Workspace } from "./types";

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
  // The newborn's own report, so the herd can quote it (weekly Basic history is too short for it).
  const birthIndex = ultimate ? count - 7 : -1;
  const wadha = ws.camels[0];
  const mozna = ws.camels[2];
  const nextDemoCall = nextScheduledCall(realNow, ws.settings.plan, ws.settings.callSchedule);
  const latestRecordedAt = Math.max(...ws.reports.map((report) => Date.parse(report.at)), ...ws.calls.map((call) => Date.parse(call.at)), realNow.getTime());
  const demoNow = new Date(Math.max(nextDemoCall ? nextDemoCall.getTime() - 2 * MINUTE : realNow.getTime(), latestRecordedAt + 10 * MINUTE));

  ws.reports = [];
  ws.calls = [];
  ws.reportCalls = [];
  ws.taskTickets = [];
  ws.pendingWorkerCalls = [];
  ws.events = [];
  ws.ownerCallRun = null;
  ws.resources = ws.resources.map((resource) => ({ ...resource, level: "unknown", quantity: null, note: null, certainty: "unknown", updatedAt: null }));
  ws.camels = ws.camels.map((camel) => ({ ...camel, health: "healthy", healthNote: null, certainty: "reported", updatedAt: null }));
  ws.camels[1] = { ...ws.camels[1], health: "watch", healthNote: ar ? "تحت المتابعة بعد انخفاض شهيتها" : "Being watched after eating less", certainty: "reported", updatedAt: iso(slots.at(-1)!) };
  ws.camels[2] = { ...ws.camels[2], healthNote: ar ? "تتعافى بعد الوعكة الأخيرة" : "Recovering after her recent illness", certainty: "reported", updatedAt: iso(slots.at(-1)!) };
  ws.camels[3] = { ...ws.camels[3], health: "unknown", healthNote: null, certainty: "unknown", updatedAt: null };
  // Reuse the existing young camel so the Call Lab gains no new spoken name.
  ws.camels[7] = { ...ws.camels[7], ageYears: 0, healthNote: ar ? "مولودة الأسبوع الماضي" : "Born last week", certainty: "reported", updatedAt: iso(slots.at(-1)!) };
  ws.settings.otherWorkers = [
    ...(ws.settings.otherWorkers ?? []),
    { id: "demo-worker-nasser", name: ar ? "ناصر" : "Nasser", phone: "+966 50 000 0192", language: locale },
  ].map((other) => (other.phone ? other : { ...other, phone: "+966 50 000 0191" }));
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

      const feedQty = index === slots.length - 1 ? 3 : index >= restockIndex ? 18 - (index - restockIndex) : Math.max(4, 25 - index);
      const restocked = index === restockIndex;
      const feedLevel = index === restockIndex - 1 || index === slots.length - 1 ? "low" as const : "medium" as const;
      const healthUpdate = index === sickIndex
        ? [{ camelId: mozna.id, health: "sick" as const, note: ar ? "خاملة وحرارتها مرتفعة بحسب إفادة العامل" : "Lethargic with a high temperature, as reported by the worker", certainty: "reported" as const }]
        : index === recoveredIndex
          ? [{ camelId: mozna.id, health: "healthy" as const, note: ar ? "عادت لأكلها المعتاد" : "Back to her usual eating", certainty: "reported" as const }]
          : index === slots.length - 1
            ? [
                { camelId: wadha.id, health: "watch" as const, note: ar ? "تعبانة وما أكلت من أمس" : "Tired and hasn't eaten since yesterday", certainty: "reported" as const },
                // The latest report mentions Mozna too, so her record is dated with it, not with the day she recovered.
                { camelId: mozna.id, health: "healthy" as const, note: ar ? "تتعافى بعد الوعكة الأخيرة" : "Recovering after her recent illness", certainty: "reported" as const },
              ]
            : [];
      const feedNote = restocked
        ? (ar ? "وصلت حمولة جديدة من العلف" : "A new feed delivery arrived")
        : index === slots.length - 1
          ? (ar ? "يكفي قرابة يومين" : "About two days remain")
          : null;
      const reportDay = atRiyadhTime(slot, 17, 8);
      const healthAnswer = index === slots.length - 1
        ? { ar: "وضحة تعبانة وما أكلت من أمس، وشعلة تحت المتابعة، ومزنة تتعافى بعد الوعكة", en: "Wadha is tired and hasn't eaten since yesterday; Shaala is under watch; Mozna is recovering after her illness" }
        : index === sickIndex
          ? { ar: "مزنة خاملة وتحتاج متابعة", en: "Mozna is lethargic and needs watching" }
          : index === recoveredIndex
            ? { ar: "مزنة رجعت لأكلها المعتاد", en: "Mozna is back to eating normally" }
            : index === birthIndex
              ? { ar: `${ws.camels[7].name} انولدت اليوم، وأمها بخير`, en: `${ws.camels[7].name} was born today; her mother is well` }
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
          { kind: "feed", level: restocked ? "good" : feedLevel, quantity: index === slots.length - 1 ? (ar ? "قرابة 3 أكياس" : "about 3 bags") : ar ? `قرابة ${feedQty} كيس` : `about ${feedQty} bags`, note: feedNote, certainty: "approximate" },
          { kind: "water", level: "good", quantity: ar ? "الخزان ممتلئ" : "tank full", note: null, certainty: "reported" },
          { kind: "fences", level: "good", quantity: null, note: null, certainty: "reported" },
          { kind: "medicine", level: index === restockIndex - 1 ? "low" : restocked ? "good" : "medium", quantity: restocked ? (ar ? "وصلت مستلزمات بيطرية" : "vet supplies restocked") : null, note: null, certainty: "reported" },
        ],
        herdAccountedFor: true,
        taskConfirmations: [],
        ...(index === slots.length - 1 ? { extraFindings: [{ id: "demo-mozna-recovery", criterionId: ws.settings.criteria[0].id, text: { ar: "مزنة تتعافى بعد الوعكة الأخيرة", en: "Mozna is recovering after her recent illness" } }] } : {}),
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
    const olderTaskAt = new Date(slots[3].getTime() + 3 * HOUR);
    const olderBatch = submitOwnerInstructionBatch(ws, olderTaskAt, [
      { message: ar ? "رتب مخزن العلف" : "Tidy the feed store", actionable: true, scheduledFor: iso(new Date(olderTaskAt.getTime() + DAY)) },
      { message: ar ? "افحص شبك الحظيرة الغربية" : "Check the west pen fence", actionable: true, scheduledFor: iso(new Date(olderTaskAt.getTime() + DAY)) },
    ], "demo-history-older-tasks");
    ws = olderBatch.ws;
    const olderClaim = claimDueWorkerCall(ws, new Date(olderTaskAt.getTime() + 2 * MINUTE));
    ws = olderClaim.ws;
    if (olderClaim.pendingCallId) ws = resolveWorkerCallAttempt(ws, new Date(olderTaskAt.getTime() + 4 * MINUTE), olderClaim.pendingCallId, "delivered").ws;
    const olderScheduled = ws.taskTickets.filter((ticket) => ticket.createdAt === iso(olderTaskAt));
    const olderVerifyAt = new Date(Date.parse(olderScheduled[0].scheduledFor!) + MINUTE);
    const olderVerifyStart = startTaskVerification(ws, olderVerifyAt, olderScheduled[0].id);
    ws = olderVerifyStart.ws;
    const olderVerifyClaim = claimDueWorkerCall(ws, new Date(olderVerifyAt.getTime() + MINUTE));
    ws = olderVerifyClaim.ws;
    if (olderVerifyClaim.pendingCallId) {
      ws = resolveWorkerCallAttempt(ws, new Date(olderVerifyAt.getTime() + 3 * MINUTE), olderVerifyClaim.pendingCallId, "delivered").ws;
      for (const task of olderScheduled) ws = confirmTask(ws, new Date(olderVerifyAt.getTime() + 4 * MINUTE), task.id, true, "worker_task_verification");
    }

    const firstTaskAt = new Date(slots[8].getTime() + 3 * HOUR);
    const taskBatch = submitOwnerInstructionBatch(ws, firstTaskAt, [
      { message: ar ? "اطلب 30 كيس علف من المورد" : "Order 30 bags of feed from the supplier", actionable: true, scheduledFor: iso(new Date(firstTaskAt.getTime() + DAY)) },
      { message: ar ? "تفقد قفل البوابة الشرقية" : "Check the east gate latch", actionable: true, scheduledFor: iso(new Date(firstTaskAt.getTime() + DAY)) },
    ], "demo-history-closed-tasks");
    ws = taskBatch.ws;
    const instructionClaim = claimDueWorkerCall(ws, new Date(firstTaskAt.getTime() + 2 * MINUTE));
    ws = instructionClaim.ws;
    if (instructionClaim.pendingCallId) ws = resolveWorkerCallAttempt(ws, new Date(firstTaskAt.getTime() + 4 * MINUTE), instructionClaim.pendingCallId, "delivered").ws;

    const scheduledTasks = ws.taskTickets.filter((ticket) => ticket.createdAt === iso(firstTaskAt));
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

    // A few evenings ago Ahmed missed all three instruction calls. The owner pressed "Try again" the next
    // morning: the same call was requeued (nothing duplicated), delivered, and later confirmed.
    const failedSlot = slots[count - 4];
    const failedBatchAt = new Date(atRiyadhTime(failedSlot, 19, 0).getTime() + RETRY_DELAY_MS + 5 * MINUTE);
    const retriedMorning = atRiyadhTime(failedSlot, 8, 30, 1);
    const failedBatch = submitOwnerInstructionBatch(ws, failedBatchAt, [
      { message: ar ? "ثبت لوحة رقم الحظيرة" : "Secure the pen number board", actionable: true, scheduledFor: iso(atRiyadhTime(failedSlot, 16, 0, 1)) },
    ], "demo-retried-task");
    ws = failedBatch.ws;
    let failedAt = new Date(failedBatchAt.getTime() + 2 * MINUTE);
    let failedCallId: string | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const claim = claimDueWorkerCall(ws, failedAt);
      ws = claim.ws;
      if (!claim.pendingCallId) break;
      failedCallId = claim.pendingCallId;
      ws = resolveWorkerCallAttempt(ws, failedAt, claim.pendingCallId, "unanswered").ws;
      failedAt = new Date(failedAt.getTime() + RETRY_DELAY_MS);
    }
    if (failedCallId) {
      ws = retryUndeliveredCall(ws, retriedMorning, failedCallId);
      const retryClaim = claimDueWorkerCall(ws, new Date(retriedMorning.getTime() + MINUTE));
      ws = retryClaim.ws;
      if (retryClaim.pendingCallId) ws = resolveWorkerCallAttempt(ws, new Date(retriedMorning.getTime() + 3 * MINUTE), retryClaim.pendingCallId, "delivered").ws;
    }
    const retriedTask = ws.taskTickets.find((ticket) => ticket.createdAt === iso(failedBatchAt));
    if (retriedTask?.scheduledFor) {
      const retriedVerifyAt = new Date(Date.parse(retriedTask.scheduledFor) + MINUTE);
      ws = startTaskVerification(ws, retriedVerifyAt, retriedTask.id).ws;
      const retriedVerifyClaim = claimDueWorkerCall(ws, new Date(retriedVerifyAt.getTime() + MINUTE));
      ws = retriedVerifyClaim.ws;
      if (retriedVerifyClaim.pendingCallId) {
        ws = resolveWorkerCallAttempt(ws, new Date(retriedVerifyAt.getTime() + 3 * MINUTE), retriedVerifyClaim.pendingCallId, "delivered").ws;
        ws = confirmTask(ws, new Date(retriedVerifyAt.getTime() + 4 * MINUTE), retriedTask.id, true, "worker_task_verification");
      }
    }

    // Keep the existing Call Lab task exactly as authored; its wording is a recorded voice line.
    const latestOwnerCall = new Date(atRiyadhTime(slots.at(-1)!, 19, 0).getTime() + 3 * MINUTE);
    const dueLaterToday = new Date(demoNow.getTime() + HOUR);
    const openBatch = submitOwnerInstructionBatch(ws, latestOwnerCall, [
      { message: ar ? "انقل وضحة للحظيرة المظللة وراقب أكلها" : "Move Wadha to the shaded pen and watch her eating", actionable: true, scheduledFor: null },
      { message: ar ? "تفقد السقاية بكرة" : "Check the water trough tomorrow", actionable: true, scheduledFor: iso(atRiyadhTime(demoNow, 17, 0, 1)) },
      { message: ar ? "افحص تثبيت المظلة بعد العصر" : "Check the shade structure anchors this evening", actionable: true, scheduledFor: iso(dueLaterToday) },
      { message: ar ? "السقاية الاحتياطية ممتلئة عند المستودع" : "The spare water tank is full by the store", actionable: false, scheduledFor: null },
    ], "demo-open-tasks");
    ws = openBatch.ws;
    const openClaim = claimDueWorkerCall(ws, new Date(latestOwnerCall.getTime() + 2 * MINUTE));
    ws = openClaim.ws;
    if (openClaim.pendingCallId) ws = resolveWorkerCallAttempt(ws, new Date(latestOwnerCall.getTime() + 3 * MINUTE), openClaim.pendingCallId, "delivered").ws;

    // A legacy missed message plus the real callback transition demonstrates delivery without a report.
    ws.noAnswerTickets.push({
      id: "demo-missed-message",
      createdAt: iso(slots[missedIndex]),
      purpose: "instruction",
      message: ar ? "رسالة من المالك: افحص البوابة بعد المغرب" : "Owner's message: check the gate after sunset",
      taskTicketId: null,
      status: "open",
      closedAt: null,
    });
    ws = completeWorkerCallback(ws, new Date(slots[missedIndex].getTime() + 2 * HOUR));

    const latestOwnerLog = [...ws.calls].reverse().find((call) => call.kind === "owner_notification");
    if (latestOwnerLog) latestOwnerLog.summary = {
      ar: "أُبلغ المالك بالتحديث وأضاف تعليمات للعامل",
      en: "Owner heard the update and added instructions for the worker",
    };
  }

  ws.lastUpdateAt = ws.reports.at(-1)?.at ?? null;
  ws.camels[2].healthNote = ar ? "تتعافى بعد الوعكة الأخيرة" : "Recovering after her recent illness";
  ws.demoVersion = CURRENT_DEMO_VERSION;
  ws.demoLocale = locale;
  ws.clockOffsetMs = demoNow.getTime() - realNow.getTime();
  return ws;
}

/** The sample ranch as a visitor sees it: the base sample plus its weeks of history. */
export function createLivedInDemoWorkspace(locale: Locale, plan: Plan = "ultimate", realNow = new Date()): Workspace {
  return createDemoWorkspace(locale, plan, realNow, { history: addDemoHistory });
}
