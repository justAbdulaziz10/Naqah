/**
 * Workspace factories: an empty workspace for onboarding, and a realistic
 * sample farm for the investor demo ("Explore the demo").
 */
import { RESOURCE_KINDS } from "./catalog";
import { atRiyadhTime, DAY, HOUR, MINUTE } from "./clock";
import { nextScheduledCall } from "./schedule";
import { uid } from "./id";
import { CURRENT_DEMO_VERSION } from "./sampleVersion";
import type { Camel, Criterion, EmergencyCategory, Locale, Plan, Resource, Workspace } from "./types";

/** Made up for the sample farm. It may belong to a real person, so nothing may contact it. */
export const SAMPLE_WORKER_PHONE = "+966 50 000 0190";
/** Made up for the sample farm, like the worker's number. */
export const SAMPLE_OWNER_PHONE = "+966 55 000 0344";
const SAMPLE_FARM_NAMES = new Set(["عزبة الصفراء", "Al Safra Ranch"]);
const SAMPLE_CAMEL_TAGS = ["SA-0141", "SA-0142", "SA-0157", "SA-0163", "SA-0178", "SA-0180", "SA-0102", "SA-0191"];


/**
 * Sample ranches saved in a browser before the sample numbers changed still hold the old ones, which may
 * belong to real people. Give the sample ranch today's made-up numbers; any other ranch is left as it is.
 */
export function withCurrentSampleContacts(ws: Workspace): Workspace {
  if (!hasSampleIdentifiers(ws)) return ws;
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

/** Strong identifiers for the disposable demo, including its legacy owner identity. */
export function hasSampleIdentifiers(ws: Workspace): boolean {
  if (ws.ownerSetupCompleted) return false;
  // A marker is written only by the demo factory. The owner setup flow starts from an empty
  // workspace, so a real completed ranch cannot inherit it just by using familiar contact details.
  if (typeof ws.demoVersion === "number") return true;

  // Older samples had no marker. Require the farm, the sample worker number, and the complete
  // seeded camel tag set together; people can reuse a phone number or name independently.
  const tags = ws.camels.map((camel) => camel.tag).sort();
  return SAMPLE_FARM_NAMES.has(ws.settings.farm.name)
    && ws.settings.worker.phone === SAMPLE_WORKER_PHONE
    && tags.length === SAMPLE_CAMEL_TAGS.length
    && SAMPLE_CAMEL_TAGS.every((tag) => tags.includes(tag));
}

/** Locale of the generated sample data; legacy samples can be identified by their ranch name. */
export function sampleContentLocale(ws: Workspace): Locale | null {
  if (ws.demoLocale === "ar" || ws.demoLocale === "en") return ws.demoLocale;
  if (ws.settings.farm.name === "عزبة الصفراء") return "ar";
  if (ws.settings.farm.name === "Al Safra Ranch") return "en";
  return null;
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
  /** Adds weeks of history on top of the sample (see demoHistory.ts); kept out of this module so pages that only need the store stay light. */
  options: { history?: (ws: Workspace, locale: Locale, realNow: Date) => Workspace } = {},
): Workspace {
  const ws = createEmptyWorkspace(plan);
  const ar = locale === "ar";
  const yesterday = atRiyadhTime(realNow, 17, 40, -1);
  const y = yesterday.toISOString();
  // The owner hears the report at their own call time (19:00 below), not straight after it is saved.
  const ownerCall = yesterday.getTime() + 80 * MINUTE;

  ws.setupComplete = true;
  ws.demoVersion = CURRENT_DEMO_VERSION;
  ws.demoLocale = locale;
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

  if (options.history) return options.history(ws, locale, realNow);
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
