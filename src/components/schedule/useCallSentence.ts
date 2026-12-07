"use client";

import { WEEKDAY_LABELS } from "@/domain/catalog";
import { upcomingReportCall } from "@/domain/schedule";
import type { Workspace } from "@/domain/types";
import { useI18n } from "@/i18n/client";
import { useNow } from "@/store/workspace";

/** The next report call in the same sentence used by setup and the owner's overview. */
export function useCallSentence(ws: Workspace | null): { sentence: string; next: Date; worker: string; when: string } | null {
  const { m, t, fmt, locale } = useI18n();
  const now = useNow();
  if (!ws) return null;
  const { plan, worker, callSchedule } = ws.settings;
  const next = upcomingReportCall(ws, now);
  if (!next || !callSchedule) return null;
  const name = worker.name.trim() || m.setup.call.workerFallback;
  const time = fmt.time(next);
  const sentence = plan === "basic" && callSchedule.day !== null
    ? m.setup.call.sentenceWeekly(name, t(WEEKDAY_LABELS[callSchedule.day]), time)
    : m.setup.call.sentenceDaily(name, time);
  return { sentence, next, worker: name, when: `${fmt.date(next)}${locale === "ar" ? "، " : ", "}${fmt.relative(next, now)}` };
}
