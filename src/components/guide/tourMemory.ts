/**
 * Whether the quick tour has been offered, kept in this browser only. Every read and write is
 * guarded: private windows and blocked storage simply offer the tour again, nothing breaks.
 */
export const TOUR_KEY = "naqah-tour-v1";

export type TourMemory = "new" | "dismissed" | "done";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function storage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readTourMemory(store: StorageLike | null = storage()): TourMemory {
  try {
    const raw = store?.getItem(TOUR_KEY);
    if (!raw) return "new";
    const state = (JSON.parse(raw) as { state?: unknown }).state;
    return state === "dismissed" || state === "done" ? state : "new";
  } catch {
    return "new";
  }
}

export function writeTourMemory(state: TourMemory, store: StorageLike | null = storage()): void {
  try {
    store?.setItem(TOUR_KEY, JSON.stringify({ state }));
  } catch {
    // Storage is a convenience: without it the tour is offered again next visit.
  }
}

/** The tour is offered once, to someone who has neither taken it nor said "not now". */
export const shouldOfferTour = (memory: TourMemory) => memory === "new";
