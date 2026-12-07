import { describe, expect, it } from "vitest";
import { CALL_HISTORY_PAGE_DAYS, foldQuietDays, pageCallEntries } from "./paging";
import type { CallEntry, ReportStory } from "@/components/dashboard/callStories";
import type { CallLog, FarmReport } from "@/domain";

function entry(day: number, id: string, group: "reports" | "followUps" | "yours"): CallEntry {
  return {
    type: "chain",
    id,
    at: new Date(Date.UTC(2026, 0, day, 12)).toISOString(),
    group,
    calls: [],
  };
}

describe("calls history paging", () => {
  it("shows the newest page of days first and marks when earlier days remain", () => {
    const entries = Array.from({ length: 20 }, (_, index) => entry(20 - index, `call-${index}`, "yours"));
    const page = pageCallEntries(entries, "all", CALL_HISTORY_PAGE_DAYS);

    expect(page.days).toHaveLength(CALL_HISTORY_PAGE_DAYS);
    expect(page.days[0][0]).toBe("2026-01-20");
    expect(page.days.at(-1)?.[0]).toBe("2026-01-11");
    expect(page.hasEarlier).toBe(true);
  });

  it("applies the active filter before paging by day", () => {
    const entries = Array.from({ length: 20 }, (_, index) =>
      entry(20 - index, `call-${index}`, index % 2 === 0 ? "reports" : "yours"),
    );
    const page = pageCallEntries(entries, "reports", CALL_HISTORY_PAGE_DAYS);

    expect(page.days.every(([, dayEntries]) => dayEntries.every((item) => item.group === "reports"))).toBe(true);
    expect(page.days).toHaveLength(10);
    expect(page.hasEarlier).toBe(false);
  });

  it("groups only entries in the visible date window", () => {
    const newestDayEntries = [entry(20, "first", "reports"), entry(20, "second", "yours")];
    const olderEntries = Array.from({ length: 19 }, (_, index) => entry(19 - index, `older-${index}`, "followUps"));
    const page = pageCallEntries([...newestDayEntries, ...olderEntries], "all", 1);

    expect(page.days).toEqual([["2026-01-20", newestDayEntries]]);
    expect(page.hasEarlier).toBe(true);
  });

  it("folds consecutive quiet days and keeps the newest and notable days whole", () => {
    const report = (day: number, findings = 0, outcome: CallLog["outcome"] = "completed"): ReportStory => {
      const at = new Date(Date.UTC(2026, 0, day, 14)).toISOString();
      return {
        type: "report",
        id: `r-${day}`,
        at,
        group: "reports",
        call: { id: `c-${day}`, at, outcome } as CallLog,
        report: { id: `rep-${day}`, findings: Array.from({ length: findings }, () => ({})) } as unknown as FarmReport,
        briefings: [{ id: `b-${day}`, at, outcome: "completed" } as CallLog],
        deliveries: [],
      };
    };
    const day = (n: number, entries: CallEntry[]): [string, CallEntry[]] => [`2026-01-${String(n).padStart(2, "0")}`, entries];
    const blocks = foldQuietDays([
      day(20, [report(20)]),
      day(19, [report(19)]),
      day(18, [report(18)]),
      day(17, [report(17, 1)]),
      day(16, [report(16)]),
      day(15, [entry(15, "missed", "reports")]),
    ]);

    expect(blocks.map((block) => block.type)).toEqual(["day", "quiet", "day", "quiet", "day"]);
    expect(blocks[1].type === "quiet" && blocks[1].days.map(([key]) => key)).toEqual(["2026-01-19", "2026-01-18"]);
  });
});
