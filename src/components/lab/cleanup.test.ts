import { describe, expect, it } from "vitest";
import { answer, start } from "@/domain/conversation/engine";
import { reportCallRuns } from "@/domain/reportCalls";
import { createDemoWorkspace } from "@/domain/seed";
import { cleanLabVisit } from "./cleanup";

describe("Call Lab exit cleanup", () => {
  it("ends an answered simulation as incomplete and restores its automatic clock jump", () => {
    const now = new Date("2026-11-20T12:00:00.000Z");
    let workspace = createDemoWorkspace("en", "ultimate", now);
    const started = start(workspace, now, "report_call");
    expect(started.commit).toBeDefined();
    workspace = started.commit!(workspace);
    const pickedUp = answer(started.session, workspace, now, { value: "answer" });
    expect(pickedUp.commit).toBeDefined();
    workspace = { ...pickedUp.commit!(workspace), clockOffsetMs: 60 * 60 * 1000 };

    const clean = cleanLabVisit(workspace, pickedUp.session, { from: 0, to: 60 * 60 * 1000 });

    expect(clean.clockOffsetMs).toBe(0);
    expect(reportCallRuns(clean).every((run) => run.state !== "answered")).toBe(true);
    expect(clean.reports).toEqual(workspace.reports);
  });

  it("keeps a clock value that changed after the automatic jump", () => {
    const workspace = { ...createDemoWorkspace("en", "ultimate"), clockOffsetMs: 90 * 60 * 1000 };
    const clean = cleanLabVisit(workspace, null, { from: 0, to: 60 * 60 * 1000 });
    expect(clean.clockOffsetMs).toBe(90 * 60 * 1000);
  });
});
