import type { Plan } from "@/domain/types";

export type TourStopKey = "answer" | "week" | "herd" | "tasks" | "calls" | "lab" | "end";

export interface TourStop {
  key: TourStopKey;
  /** The app page the stop lives on. */
  path: string;
  /** `data-tour` targets to light up, in order of preference; the first one on screen wins. */
  targets: string[];
}

const STOPS: TourStop[] = [
  { key: "answer", path: "/app", targets: ["answer"] },
  { key: "week", path: "/app", targets: ["week", "answer"] },
  { key: "herd", path: "/app/herd", targets: ["herd"] },
  { key: "tasks", path: "/app/tickets", targets: ["tasks"] },
  { key: "calls", path: "/app/calls", targets: ["calls"] },
  { key: "lab", path: "/app/lab", targets: ["lab"] },
  { key: "end", path: "/app/lab", targets: [] },
];

/** Tasks belong to Ultimate, so a Basic ranch's tour skips that page. */
export function tourStops(plan: Plan): TourStop[] {
  return plan === "ultimate" ? STOPS : STOPS.filter((stop) => stop.key !== "tasks");
}

/** The next step index, or null when the tour ends. */
export function stepAfter(index: number, total: number, delta: 1 | -1): number | null {
  const next = index + delta;
  if (next < 0) return 0;
  return next >= total ? null : next;
}
