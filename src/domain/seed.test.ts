import { describe, expect, it } from "vitest";
import { sameDay, riyadhParts } from "./clock";
import { createDemoWorkspace, createEmptyWorkspace, hasSampleIdentifiers, SAMPLE_OWNER_PHONE, SAMPLE_WORKER_PHONE, withCurrentSampleContacts } from "./seed";
import { createLivedInDemoWorkspace } from "./demoHistory";
import { undeliveredCalls } from "./alerts";
import { callEntries } from "@/components/dashboard/callStories";
import { estateMatters } from "@/components/dashboard/matters";
import { camelNews } from "@/components/dashboard/camelNews";
import { reportResources } from "@/components/dashboard/reportCoverageFacts";

// Stands in for a number an older sample ranch saved; the real old numbers stay out of the repository.
const OLDER = "+966 50 000 0999";

describe("withCurrentSampleContacts", () => {
  it.each(["ar", "en"] as const)("gives a saved %s sample ranch today's made-up numbers", (locale) => {
    const demo = createDemoWorkspace(locale, "ultimate", new Date("2026-11-22T09:00:00Z"));
    const saved = { ...demo, settings: { ...demo.settings, owner: { ...demo.settings.owner, phone: OLDER }, worker: { ...demo.settings.worker, phone: OLDER } } };
    const next = withCurrentSampleContacts(saved);
    expect(next.settings.worker.phone).toBe(SAMPLE_WORKER_PHONE);
    expect(next.settings.owner.phone).toBe(SAMPLE_OWNER_PHONE);
    expect(next.settings.worker.name).toBe(demo.settings.worker.name);
  });

  it("leaves a current sample ranch and an owner's own ranch untouched", () => {
    const demo = createDemoWorkspace("ar", "ultimate", new Date("2026-11-22T09:00:00Z"));
    expect(withCurrentSampleContacts(demo)).toBe(demo);
    const own = createEmptyWorkspace("basic");
    own.settings.farm.name = "عزبة النخيل";
    own.settings.worker.phone = OLDER;
    expect(withCurrentSampleContacts(own)).toBe(own);
  });
});

describe("sample identity", () => {
  it("does not identify an owner's ranch by a reused sample phone or sample names", () => {
    const own = createEmptyWorkspace("basic");
    own.settings.owner.name = "Abdullah Al-Dosari";
    own.settings.worker.name = "Ahmed";
    own.settings.worker.phone = SAMPLE_WORKER_PHONE;
    expect(hasSampleIdentifiers(own)).toBe(false);

    own.settings.farm.name = "Al Safra Ranch";
    own.settings.owner.phone = SAMPLE_OWNER_PHONE;
    own.setupComplete = true;
    own.ownerSetupCompleted = true;
    expect(hasSampleIdentifiers(own)).toBe(false);
    expect(withCurrentSampleContacts(own)).toBe(own);
  });

  it("recognizes an unmarked legacy sample by its farm, worker number, and full seeded camel set", () => {
    const legacy = createDemoWorkspace("en", "ultimate");
    delete legacy.demoVersion;
    delete legacy.demoLocale;
    legacy.settings.owner.name = "Owner changed in the earlier setup flow";
    legacy.setupComplete = false;
    expect(hasSampleIdentifiers(legacy)).toBe(true);
  });

  it("trusts the explicit marker on current samples", () => {
    const demo = createDemoWorkspace("ar", "ultimate");
    demo.settings.owner.name = "Edited owner";
    demo.settings.worker.name = "Edited worker";
    demo.settings.owner.phone = "changed";
    demo.settings.worker.phone = "changed";
    expect(hasSampleIdentifiers(demo)).toBe(true);
  });
});

describe("lived-in demo history", () => {
  const now = new Date("2026-11-22T09:00:00Z");

  it.each(["ultimate", "basic"] as const)("keeps %s history inside its schedule and domain rules", (plan) => {
    const ws = createLivedInDemoWorkspace("ar", plan, now);
    const runs = ws.reportCalls ?? [];
    const missed = runs.find((run) => run.state === "missed");
    const retried = runs.find((run) => run.attempts.length === 2 && run.state === "completed");
    const cadence = plan === "ultimate" ? 1 : 7;

    expect(ws.reports.length).toBe(plan === "ultimate" ? 23 : 3);
    expect(ws.settings.herdCount).toBe(42);
    expect(runs).toHaveLength(plan === "ultimate" ? 24 : 4);
    expect(missed?.attempts).toHaveLength(3);
    expect(missed?.attempts.map((attempt) => attempt.result)).toEqual(["no_answer", "no_answer", "no_answer"]);
    expect(retried?.attempts.map((attempt) => attempt.result)).toEqual(["no_answer", "answered"]);
    expect(runs.every((run) => run.trigger === "schedule")).toBe(true);
    expect(runs.slice(1).every((run, index) => Date.parse(run.occurrence) - Date.parse(runs[index].occurrence) === cadence * 24 * 60 * 60 * 1000)).toBe(true);
    expect(runs.every((run) => {
      const time = riyadhParts(new Date(run.occurrence));
      return time.hours === 17 && time.minutes === 0 && (plan === "ultimate" || time.weekday === 4);
    })).toBe(true);

    expect(Date.parse(ws.createdAt)).toBeLessThanOrEqual(now.getTime());
    for (const report of ws.reports) {
      const run = runs.find((item) => item.reportId === report.id);
      const call = ws.calls.find((item) => item.id === report.callId);
      expect(run?.state).toBe("completed"); // Only a confirmed save reaches completeWorkerReport in the real report flow.
      expect(run?.attempts.at(-1)?.result).toBe("answered");
      expect(call).toMatchObject({ kind: "worker_report", outcome: "completed", reportId: report.id });
      expect(Date.parse(report.at)).toBeLessThan(now.getTime());
      expect(report.answers.length).toBeGreaterThan(0);
      expect(report.answers.every((answer) => answer.certainty)).toBe(true);
      expect(report.answers.every((answer) => answer.question.ar && answer.question.en && answer.answerText?.ar && answer.answerText.en)).toBe(true);
    }
    expect(runs.every((run) => Date.parse(run.occurrence) < now.getTime())).toBe(true);
    expect(runs.every((run) => run.attempts.every((attempt) => Date.parse(attempt.at) < now.getTime()))).toBe(true);
    expect(ws.events.every((event) => Date.parse(event.at) < now.getTime())).toBe(true);
    expect(ws.calls.every((call) => Date.parse(call.at) < now.getTime())).toBe(true);
    expect(ws.taskTickets.every((ticket) => Date.parse(ticket.createdAt) < now.getTime() && (!ticket.closedAt || Date.parse(ticket.closedAt) < now.getTime()))).toBe(true);
    expect(ws.settings.customQuestions.every((question) => Date.parse(question.createdAt) < now.getTime())).toBe(true);
    expect(ws.resources.filter((resource) => resource.updatedAt).every((resource) => Date.parse(resource.updatedAt!) < now.getTime())).toBe(true);
    expect(ws.camels.filter((camel) => camel.updatedAt).every((camel) => Date.parse(camel.updatedAt!) < now.getTime())).toBe(true);
    expect(ws.calls.filter((call) => call.kind === "owner_notification").every((call) => Date.parse(call.at) < now.getTime())).toBe(true);
    expect(ws.events.filter((event) => event.text.en.includes(`${ws.settings.owner.name} didn't answer — NAQAH will try again in 20 minutes`))).toHaveLength(1);
    const demoNow = now.getTime() + ws.clockOffsetMs;
    expect(demoNow).toBeGreaterThan(Math.max(...ws.reports.map((report) => Date.parse(report.at)), ...ws.calls.map((call) => Date.parse(call.at))));

    const ownerCalls = ws.calls.filter((call) => call.kind === "owner_notification");
    expect(ownerCalls).toHaveLength(plan === "ultimate" ? 24 : 4);
    expect(ownerCalls.every((call) => call.outcome === "completed")).toBe(true);

    const missingOwnerSummary = ws.calls.find((call) => call.kind === "owner_notification" && call.reportId === null && call.outcome === "completed");
    expect(missingOwnerSummary).toBeDefined();
    expect(sameDay(missingOwnerSummary!.at, missed!.occurrence)).toBe(true);
    expect(riyadhParts(new Date(missed!.occurrence)).hours).toBe(17);
    expect(ws.settings.callSchedule?.time).toBe("17:00");
    expect(ws.settings.ownerCallSchedule?.time).toBe("19:00");

    const latest = ws.reports.at(-1)!;
    expect(ws.reports.some((report) => report.answers.some((answer) => answer.certainty === "unknown"))).toBe(true);
    expect(latest.at).toBe(ws.lastUpdateAt);
    expect(latest.findings.some((finding) => finding.text.ar.includes("وضحة"))).toBe(true);
    expect(ws.camels[0]).toMatchObject({ health: "watch", healthNote: "تعبانة وما أكلت من أمس" });
    expect(ws.camels[2].health).toBe("healthy");
    expect(ws.camels.filter((camel) => camel.health === "watch").map((camel) => camel.id)).toContain(ws.camels[1].id);
    expect(camelNews(ws, ws.camels[1])[0]?.reportId).toBe(latest.id);
    expect(ws.camels[2].healthNote).toContain("تتعافى");
    expect(ws.camels[3]).toMatchObject({ health: "unknown", certainty: "unknown", updatedAt: null });
    expect(ws.camels[7]).toMatchObject({ ageYears: 0, healthNote: "مولودة الأسبوع الماضي" });
    expect(latest.findings).toHaveLength(3);
    expect(ws.settings.otherWorkers).toHaveLength(2);
    expect(ws.demoVersion).toBe(1);
    expect(ws.reports.some((report) => report.answers.some((answer) => answer.questionId === "herd_health" && answer.answer.includes("مزنة خاملة")))).toBe(true);
    expect(ws.reports.some((report) => report.answers.some((answer) => answer.questionId === "herd_health" && answer.answer.includes("مزنة رجعت")))).toBe(true);
    expect(ws.reports.some((report) => report.answers.some((answer) => answer.questionId === "feed_level" && answer.answer.includes("وصل علف جديد")))).toBe(true);
    expect(ws.reports.some((report) => report.answers.some((answer) => answer.questionId === "feed_level" && answer.answer.includes("تصحيح:")))).toBe(true);
    const entries = callEntries(ws);
    expect(entries.filter((entry) => entry.type === "report").map((entry) => entry.report?.id).sort()).toEqual(ws.reports.map((report) => report.id).sort());
    expect(entries.some((entry) => entry.type === "report" && entry.report?.id === latest.id)).toBe(true);
    expect(reportResources(ws, latest).some((resource) => resource.kind === "feed")).toBe(true);
    expect(estateMatters(ws, latest).some((matter) => matter.camel?.name === "وضحة")).toBe(true);
  });

  it("closes sample task tickets only with worker confirmation and leaves current checks open", () => {
    const ws = createLivedInDemoWorkspace("ar", "ultimate", now);
    const closed = ws.taskTickets.filter((ticket) => ticket.status === "closed");
    const open = ws.taskTickets.filter((ticket) => ticket.status === "open");
    expect(closed.length).toBeGreaterThanOrEqual(4);
    expect(closed.every((ticket) => ticket.closedAt && ticket.scheduledFor && ticket.closedVia === "worker_task_verification" && Date.parse(ticket.closedAt) > Date.parse(ticket.scheduledFor) && Date.parse(ticket.closedAt) >= Date.parse(ticket.createdAt))).toBe(true);
    expect(closed.every((ticket) => ws.events.some((event) => event.text.ar.includes(`أكد العامل إنجاز المهمة`) && event.text.ar.includes(ticket.instruction)))).toBe(true);
    expect(ws.calls.some((call) => call.kind === "worker_task_verification" && call.outcome === "completed")).toBe(true);
    expect(open.some((ticket) => ticket.instruction === "انقل وضحة للحظيرة المظللة وراقب أكلها" && ticket.scheduledFor === null)).toBe(true);
    expect(open.some((ticket) => ticket.scheduledFor && Date.parse(ticket.scheduledFor) > now.getTime())).toBe(true);
    const demoNow = now.getTime() + ws.clockOffsetMs;
    const tomorrowTask = open.find((ticket) => ticket.instruction === "تفقد السقاية بكرة");
    expect(tomorrowTask?.scheduledFor).toBeTruthy();
    expect(Date.parse(tomorrowTask!.scheduledFor!)).toBeGreaterThan(demoNow);
    expect(Date.parse(tomorrowTask!.scheduledFor!)).toBeGreaterThan(Date.parse(tomorrowTask!.createdAt));
    expect(ws.calls.some((call) => call.kind === "worker_instruction" && call.outcome === "completed")).toBe(true);
    expect(open).toHaveLength(3);
    expect(closed).toHaveLength(5);
    // The undelivered batch was retried by the owner the next morning: same call, delivered, nothing left undelivered.
    const retried = ws.pendingWorkerCalls.find((call) => call.purpose === "instruction" && call.attempts.length === 4);
    expect(retried?.attempts.map((attempt) => attempt.answered)).toEqual([false, false, false, true]);
    expect(retried).toMatchObject({ state: "delivered", retryBase: 3 });
    expect(undeliveredCalls(ws)).toHaveLength(0);
    expect(ws.settings.otherWorkers?.every((other) => other.phone.startsWith("+966 50 000 019"))).toBe(true);
    expect(ws.calls.some((call) => call.kind === "worker_callback" && call.direction === "inbound" && call.reportId === null)).toBe(true);
    expect(ws.relays.some((relay) => relay.delivered)).toBe(true);
    expect(ws.calls.some((call) => call.kind === "owner_notification" && call.summary.en.includes("added instructions"))).toBe(true);
  });
});
