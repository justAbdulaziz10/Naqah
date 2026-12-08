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

  it("starts a new ranch empty, never with the sample's workers or numbers", () => {
    useWorkspaceStore.getState().setWorkspace(createDemoWorkspace("en", "ultimate"));
    useOnboardingStore.getState().start("en", "basic");

    const draft = useOnboardingStore.getState().draft!;
    const empty = createEmptyWorkspace("basic");
    expect([draft.settings.worker.name, draft.settings.worker.phone]).toEqual([empty.settings.worker.name, empty.settings.worker.phone]);
    expect(draft.settings.farm.name).toBe(empty.settings.farm.name);
    expect(draft.settings.herdCount ?? null).toBe(empty.settings.herdCount ?? null);
    expect(draft.camels).toEqual([]);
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

  it("keeps owner edits from an unfinished legacy sample in the onboarding draft", () => {
    const legacy = createDemoWorkspace("en", "ultimate");
    legacy.setupComplete = false;
    legacy.settings.owner.name = "Aisha";
    legacy.settings.herdCount = 37;
    preserveLegacyOnboardingDraft(legacy);
    expect(useOnboardingStore.getState().draft).toMatchObject({
      setupComplete: false,
      settings: { owner: { name: "Aisha" }, herdCount: 37 },
    });
  });
});
