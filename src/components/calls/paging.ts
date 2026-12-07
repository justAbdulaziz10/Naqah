import { dayKey } from "@/domain";
import type { CallEntry, CallGroup, ReportStory } from "@/components/dashboard/callStories";

/** About a week and a half per page; quiet days inside it fold, so the page stays short. */
export const CALL_HISTORY_PAGE_DAYS = 10;

/** `entries` are newest first, as returned by `callEntries`. Only buckets in the visible window are built. */
export function pageCallEntries(
  entries: CallEntry[],
  filter: "all" | CallGroup,
  visibleDayCount: number,
): { days: [string, CallEntry[]][]; hasEarlier: boolean } {
  const filtered = filter === "all" ? entries : entries.filter((entry) => entry.group === filter);
  const visibleKeys: string[] = [];
  const visibleSet = new Set<string>();
  let hasEarlier = false;

  for (const entry of filtered) {
    const key = dayKey(new Date(entry.at));
    if (visibleSet.has(key)) continue;
    if (visibleKeys.length === visibleDayCount) {
      hasEarlier = true;
      break;
    }
    visibleKeys.push(key);
    visibleSet.add(key);
  }

  const oldestVisibleDay = visibleKeys.at(-1);
  if (!oldestVisibleDay) return { days: [], hasEarlier: false };

  const groups = new Map<string, CallEntry[]>();
  for (const entry of filtered) {
    const key = dayKey(new Date(entry.at));
    if (key < oldestVisibleDay) break;
    if (!visibleSet.has(key)) continue;
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }

  const days: [string, CallEntry[]][] = [];
  for (const key of visibleKeys) {
    const group = groups.get(key);
    if (group) days.push([key, group]);
  }
  return { days, hasEarlier };
}

/**
 * A report that needs no second look: it was saved on the first call, flagged nothing, the owner's
 * update (if any) went through and nothing was carried back to the worker.
 */
export function isQuietEntry(entry: CallEntry): entry is ReportStory {
  if (entry.type !== "report" || !entry.report) return false;
  if (entry.call.outcome !== "completed" || entry.report.findings.length || entry.deliveries.length) return false;
  return entry.briefings.length === 0 || entry.briefings.some((call) => call.outcome === "completed");
}

export type CallDayBlock =
  | { type: "day"; key: string; entries: CallEntry[] }
  | { type: "quiet"; key: string; days: [string, ReportStory[]][] };

/**
 * Folds consecutive quiet days into one block. The newest visible day always stays a full day: it is
 * the latest news. Days with anything else (a finding, a retry, a missed run, a follow-up) stay full.
 */
export function foldQuietDays(days: [string, CallEntry[]][]): CallDayBlock[] {
  const blocks: CallDayBlock[] = [];
  days.forEach(([key, entries], index) => {
    const quiet = index > 0 && entries.every(isQuietEntry);
    if (!quiet) {
      blocks.push({ type: "day", key, entries });
      return;
    }
    const last = blocks.at(-1);
    const day: [string, ReportStory[]] = [key, entries as ReportStory[]];
    if (last?.type === "quiet") last.days.push(day);
    else blocks.push({ type: "quiet", key, days: [day] });
  });
  return blocks;
}
