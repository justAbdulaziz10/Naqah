"use client";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const timers = new WeakMap<HTMLElement, number>();

/** The first element with this `data-tour` / `data-try` mark that is actually on screen (lists can render twice). */
export function findMarked(attribute: "data-tour" | "data-try", value: string): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`[${attribute}="${value}"]`)].find((element) => element.getClientRects().length > 0) ?? null;
}

/**
 * Brings an element into view and rings it, so the visitor sees where the result is. The ring fades
 * in once on arrival (none under reduced motion). `hold` keeps it until `clearSpotlight`.
 */
export function spotlight(element: HTMLElement, { focus = true, hold = false }: { focus?: boolean; hold?: boolean } = {}) {
  // A tall target starts at the top of the screen, so its beginning (its title) is what shows.
  const tall = element.getBoundingClientRect().height > window.innerHeight * 0.55;
  element.scrollIntoView({ block: tall ? "start" : "center", behavior: reducedMotion() ? "auto" : "smooth" });
  if (focus) {
    if (!element.hasAttribute("tabindex")) element.setAttribute("tabindex", "-1");
    element.focus({ preventScroll: true });
  }
  element.classList.remove("naqah-spot");
  void element.offsetWidth; // Restart the arrival fade when the same element is lit twice.
  element.classList.add("naqah-spot");
  window.clearTimeout(timers.get(element));
  if (!hold) timers.set(element, window.setTimeout(() => element.classList.remove("naqah-spot"), 3600));
}

export function clearSpotlight() {
  document.querySelectorAll(".naqah-spot").forEach((element) => element.classList.remove("naqah-spot"));
}

/** Waits (up to ~3 s) for a marked element to render, e.g. after a route change or a list expanding. */
export function whenMarked(attribute: "data-tour" | "data-try", values: string[], run: (element: HTMLElement | null) => void) {
  let frame = 0;
  let tries = 0;
  let cancelled = false;
  const look = () => {
    if (cancelled) return;
    const found = values.map((value) => findMarked(attribute, value)).find(Boolean) ?? null;
    if (found || !values.length || tries++ > 180) run(found);
    else frame = requestAnimationFrame(look);
  };
  frame = requestAnimationFrame(look);
  return () => {
    cancelled = true;
    cancelAnimationFrame(frame);
  };
}
