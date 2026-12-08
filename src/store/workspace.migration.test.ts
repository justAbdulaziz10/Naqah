import { describe, expect, it } from "vitest";
import { createDemoWorkspace, createEmptyWorkspace } from "@/domain/seed";
import { migratePersistedWorkspace, shouldRefreshSample } from "./workspace";

const now = new Date("2026-11-22T09:00:00.000Z");

describe("sample workspace upgrades", () => {
  it("replaces a stale English sample on hydration, even with old edits", async () => {
    const old = createDemoWorkspace("en", "ultimate", now);
    old.settings.owner.name = "Mohammed Bin Shamlan";
    old.settings.herdCount = null;
    old.setupComplete = false;
    const migrated = await migratePersistedWorkspace({ workspace: old }, 3);
    expect(migrated.workspace).toMatchObject({ demoVersion: 1, setupComplete: true });
    expect(migrated.workspace?.reports).toHaveLength(23);
    expect(migrated.workspace?.taskTickets.length).toBeGreaterThanOrEqual(8);
    expect(shouldRefreshSample(migrated.workspace!, "ar")).toBe(true);
  });

  it("refreshes a current sample in the active UI locale", () => {
    const english = createDemoWorkspace("en", "ultimate", now);
    english.demoVersion = 1;
    expect(shouldRefreshSample(english, "ar")).toBe(true);
  });

  it("does not replace an owner's partial workspace", async () => {
    const own = createEmptyWorkspace("basic");
    own.settings.owner.name = "Aisha Al-Otaibi";
    own.settings.farm.name = "Palm Valley";
    own.settings.worker.name = "Sara";
    const migrated = await migratePersistedWorkspace({ workspace: own }, 3);
    expect(migrated.workspace).toBe(own);
    expect(shouldRefreshSample(own, "ar")).toBe(false);
  });
});
