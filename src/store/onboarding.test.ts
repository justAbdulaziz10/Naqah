import { afterEach, describe, expect, it } from "vitest";
import { createDemoWorkspace, createEmptyWorkspace } from "@/domain/seed";
import { useWorkspaceStore } from "./workspace";
import { ONBOARDING_STORAGE_KEY, preserveLegacyOnboardingDraft, useOnboardingStore } from "./onboarding";

afterEach(() => {
  useOnboardingStore.getState().clear();
  useWorkspaceStore.setState({ workspace: null });
});

describe("separate onboarding draft", () => {
  it("keeps the sample workspace while a new setup draft is edited", () => {
    const sample = createDemoWorkspace("en", "ultimate");
    useWorkspaceStore.getState().setWorkspace(sample);
    useOnboardingStore.getState().start("ar", "basic");

    const draft = useOnboardingStore.getState().draft!;
    useOnboardingStore.getState().update((current) => ({
      ...current,
      settings: { ...current.settings, farm: { ...current.settings.farm, name: "عزبة جديدة" } },
    }));

    expect(useOnboardingStore.getState().draft?.settings.farm.name).toBe("عزبة جديدة");
    expect(useWorkspaceStore.getState().workspace).toBe(sample);
    expect(draft.setupComplete).toBe(false);
    expect(ONBOARDING_STORAGE_KEY).not.toBe("naqah-workspace-v1");
  });

  it("moves an old partial workspace into the draft store without replacing an existing draft", () => {
    const partial = createEmptyWorkspace("basic");
    partial.settings.farm.name = "My ranch";
    preserveLegacyOnboardingDraft(partial);
    expect(useOnboardingStore.getState().draft).toEqual(partial);

    const nextPartial = { ...partial, settings: { ...partial.settings, farm: { ...partial.settings.farm, name: "Second ranch" } } };
    preserveLegacyOnboardingDraft(nextPartial);
    expect(useOnboardingStore.getState().draft).toEqual(partial);
  });
});
