import { describe, expect, it } from "vitest";
import { createDemoWorkspace } from "@/domain/seed";
import { restoreCallTimePreview } from "./tryItPreview";

describe("Settings try-it schedule preview", () => {
  it("restores the original time after leaving the preview", () => {
    const workspace = createDemoWorkspace("en", "ultimate");
    const preview = {
      ...workspace,
      settings: { ...workspace.settings, callSchedule: { day: null, time: "18:00" } },
    };

    const restored = restoreCallTimePreview(preview, { original: "17:00", preview: "18:00" });

    expect(restored.settings.callSchedule?.time).toBe("17:00");
    expect(restored.settings.callSchedule?.day).toBe(null);
    expect(workspace.settings.callSchedule?.time).toBe("17:00");
  });

  it("does not overwrite a later schedule edit", () => {
    const workspace = createDemoWorkspace("en", "ultimate");
    const edited = {
      ...workspace,
      settings: { ...workspace.settings, callSchedule: { day: null, time: "19:00" } },
    };
    expect(restoreCallTimePreview(edited, { original: "17:00", preview: "18:00" })).toBe(edited);
  });
});
