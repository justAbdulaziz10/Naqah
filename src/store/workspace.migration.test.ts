import { describe, expect, it } from "vitest";
import { createDemoWorkspace, createEmptyWorkspace } from "@/domain/seed";
import { migratePersistedWorkspace, shouldRefreshSample } from "./workspace";

const now = new Date("2026-11-22T09:00:00.000Z");

describe("sample workspace upgrades", () => {
  it("replaces a stale English sample on hydration, even with old edits", async () => {
    const old = createDemoWorkspace("en", "ultimate", now);
    old.settings.owner.name = "Mohammed Bin Shamlan";
    old.settings.herdCount = null;
    old.demoVersion = 0;
    const migrated = await migratePersistedWorkspace({ workspace: old }, 3);
    expect(migrated.workspace).toMatchObject({ demoVersion: 1, setupComplete: true });
    expect(migrated.workspace?.demoLocale).toBe("en");
    expect(migrated.workspace?.settings).toMatchObject({ herdCount: 42, owner: { name: "Abdullah Al-Dosari" } });
    expect(migrated.workspace?.reports).toHaveLength(23);
    expect(migrated.workspace?.taskTickets.length).toBeGreaterThanOrEqual(8);
    expect(shouldRefreshSample(migrated.workspace!, "ar")).toBe(true);
  });

  it("compares sample content locale independently from the worker's call language", () => {
    const english = createDemoWorkspace("en", "ultimate", now);
    english.settings.worker.language = "ar";
    expect(shouldRefreshSample(english, "en")).toBe(false);
    expect(shouldRefreshSample(english, "ar")).toBe(true);
  });

  it("keeps an incomplete legacy sample intact until its setup edits are copied to the draft", async () => {
    const old = createDemoWorkspace("en", "ultimate", now);
    delete old.demoVersion;
    delete old.demoLocale;
    old.setupComplete = false;
    old.settings.owner.name = "Aisha";
    const migrated = await migratePersistedWorkspace({ workspace: old }, 3);
    expect(migrated.workspace).toBe(old);
    expect(shouldRefreshSample(migrated.workspace!, "en")).toBe(true);
  });

  it("preserves a distinct worker language when a stale English sample is rebuilt", async () => {
    const old = createDemoWorkspace("en", "ultimate", now);
    old.demoVersion = 0;
    old.settings.worker.language = "ar";
    const migrated = await migratePersistedWorkspace({ workspace: old }, 3);
    expect(migrated.workspace?.demoLocale).toBe("en");
    expect(migrated.workspace?.settings.worker.language).toBe("ar");
    expect(shouldRefreshSample(migrated.workspace!, "en")).toBe(false);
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
