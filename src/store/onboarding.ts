"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createEmptyWorkspace, type Locale, type Plan, type Workspace } from "@/domain";

interface OnboardingState {
  draft: Workspace | null;
  setDraft: (draft: Workspace) => void;
  start: (locale: Locale, plan?: Plan) => void;
  update: (fn: (workspace: Workspace) => Workspace) => void;
  clear: () => void;
}

export const ONBOARDING_STORAGE_KEY = "naqah-onboarding-v1";

const onboardingStorage = createJSONStorage<{ draft: Workspace | null }>(() => ({
  getItem: (name) => {
    try { return typeof localStorage === "undefined" ? null : localStorage.getItem(name); }
    catch { return null; }
  },
  setItem: (name, value) => {
    try { if (typeof localStorage !== "undefined") localStorage.setItem(name, value); }
    catch { /* A blocked storage area must not stop the wizard. */ }
  },
  removeItem: (name) => {
    try { if (typeof localStorage !== "undefined") localStorage.removeItem(name); }
    catch { /* A blocked storage area must not stop the wizard. */ }
  },
}));

/** Setup has its own saved document so a half-finished wizard never replaces the sample ranch. */
export const useOnboardingStore = create<OnboardingState>()(persist(
  (set, get) => ({
    draft: null,
    setDraft: (draft) => set({ draft }),
    // A new ranch starts empty: the owner's own setup never inherits the sample's people or numbers.
    start: (_locale, plan = "basic") => {
      if (!get().draft) set({ draft: createEmptyWorkspace(plan) });
    },
    update: (fn) => {
      const draft = get().draft;
      if (draft) set({ draft: fn(draft) });
    },
    clear: () => set({ draft: null }),
  }),
  {
    name: ONBOARDING_STORAGE_KEY,
    storage: onboardingStorage,
    partialize: ({ draft }) => ({ draft }),
  },
));

/** Preserve a partial workspace from older versions before the demo workspace is restored. */
export function preserveLegacyOnboardingDraft(workspace: Workspace) {
  if (!workspace.setupComplete && !useOnboardingStore.getState().draft) {
    useOnboardingStore.getState().setDraft(workspace);
  }
}
