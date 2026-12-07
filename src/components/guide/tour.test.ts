import { describe, expect, it } from "vitest";
import { readTourMemory, shouldOfferTour, TOUR_KEY, writeTourMemory } from "./tourMemory";
import { stepAfter, tourStops } from "./tourSteps";

function memoryStore() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), data };
}

describe("tour memory", () => {
  it("offers the tour once, then remembers not now or done", () => {
    const store = memoryStore();
    expect(readTourMemory(store)).toBe("new");
    expect(shouldOfferTour(readTourMemory(store))).toBe(true);
    writeTourMemory("dismissed", store);
    expect(shouldOfferTour(readTourMemory(store))).toBe(false);
    writeTourMemory("done", store);
    expect(readTourMemory(store)).toBe("done");
  });

  it("a restart does not reset the memory, so the offer never comes back", () => {
    const store = memoryStore();
    writeTourMemory("done", store);
    // Restarting is an explicit request; finishing it again writes done again.
    writeTourMemory("done", store);
    expect(shouldOfferTour(readTourMemory(store))).toBe(false);
  });

  it("survives broken or blocked storage", () => {
    const store = memoryStore();
    store.data.set(TOUR_KEY, "{not json");
    expect(readTourMemory(store)).toBe("new");
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readTourMemory(blocked)).toBe("new");
    expect(() => writeTourMemory("done", blocked)).not.toThrow();
    expect(readTourMemory(null)).toBe("new");
  });
});

describe("tour steps", () => {
  it("skips tasks on Basic and ends on the set-up stop", () => {
    expect(tourStops("ultimate").map((stop) => stop.key)).toEqual(["answer", "week", "herd", "tasks", "calls", "lab", "end"]);
    expect(tourStops("basic").some((stop) => stop.key === "tasks")).toBe(false);
    expect(tourStops("basic").at(-1)?.key).toBe("end");
  });

  it("moves within bounds and ends after the last stop", () => {
    expect(stepAfter(0, 7, -1)).toBe(0);
    expect(stepAfter(2, 7, 1)).toBe(3);
    expect(stepAfter(6, 7, 1)).toBeNull();
  });
});
