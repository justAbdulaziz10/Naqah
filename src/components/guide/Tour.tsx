"use client";

import { X } from "@phosphor-icons/react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { getStartedPath } from "@/components/entry/paths";
import { Button, ButtonLink } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { useIsAccount, useWorkspace } from "@/store/workspace";
import { clearSpotlight, spotlight, whenMarked } from "./spotlight";
import { readTourMemory, shouldOfferTour, writeTourMemory, type TourMemory } from "./tourMemory";
import { stepAfter, tourStops } from "./tourSteps";
import "./guide.css";

interface TourState {
  /** The stop on screen, or null when the tour is not running. */
  step: number | null;
  offer: boolean;
  start: () => void;
  go: (step: number) => void;
  end: (memory: TourMemory) => void;
  setOffer: (offer: boolean) => void;
}

export const useTour = create<TourState>()((set) => ({
  step: null,
  offer: false,
  // Starting counts as taking it: the offer never returns, even if the visitor wanders off mid-tour.
  start: () => {
    writeTourMemory("done");
    set({ step: 0, offer: false });
  },
  go: (step) => set({ step }),
  end: (memory) => {
    writeTourMemory(memory);
    clearSpotlight();
    set({ step: null, offer: false });
  },
  setOffer: (offer) => set({ offer }),
}));

/** A quiet link that starts the tour again (Settings → demo). */
export function TourRestart({ className }: { className?: string }) {
  const { m } = useI18n();
  const start = useTour((state) => state.start);
  return (
    <button type="button" onClick={start} className={className ?? "inline-flex min-h-11 items-center text-sm font-semibold text-brown underline decoration-stone underline-offset-4 hover:decoration-brown focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"}>
      {m.app.guide.tour.restart}
    </button>
  );
}

const cardClass =
  "naqah-tour-card fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 rounded-[var(--radius-card)] border border-stone bg-cream p-5 text-espresso shadow-lift sm:inset-x-auto sm:end-6 sm:w-[23rem] lg:bottom-6 lg:end-8";

/**
 * The optional quick tour of the sample ranch: offered once, quietly, then a card that walks through
 * the sections and rings what each stop talks about. Demo only; remembered in this browser.
 */
export function Tour() {
  const { m, href, locale } = useI18n();
  const g = m.app.guide.tour;
  const ws = useWorkspace();
  const account = useIsAccount();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const { step, offer, start, go, end, setOffer } = useTour();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [landed, setLanded] = useState<number | null>(null);

  const plan = ws?.settings.plan ?? "ultimate";
  const stops = tourStops(plan);
  const stop = step === null ? null : stops[Math.min(step, stops.length - 1)];
  const enabled = Boolean(ws) && !account;

  // Offered once, a moment after the first page settles; never over a page the visitor is busy on.
  useEffect(() => {
    if (!enabled || !shouldOfferTour(readTourMemory())) return;
    const timer = window.setTimeout(() => {
      if (useTour.getState().step === null) setOffer(true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [enabled, setOffer]);

  // Each stop opens its page, then rings what it talks about once that has rendered.
  const target = stop ? href(stop.path) : null;
  useEffect(() => {
    if (!stop || !target) return;
    clearSpotlight();
    if (pathname !== target) {
      router.push(target);
      return;
    }
    const current = step;
    const cancel = whenMarked("data-tour", stop.targets, (element) => {
      if (element) spotlight(element, { focus: false, hold: true });
      setLanded(current);
    });
    return cancel;
  }, [stop, target, pathname, router, step]);

  // Keyboard users land on the card's title at each stop, so Next is one Tab away.
  useEffect(() => {
    if (landed !== null && landed === step) headingRef.current?.focus({ preventScroll: true });
  }, [landed, step]);

  useEffect(() => {
    if (step === null && !offer) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("[role='dialog'][aria-modal='true']")) return;
      end(step === null ? "dismissed" : "done");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [step, offer, end]);

  if (!enabled) return null;

  if (step === null) {
    if (!offer) return null;
    return (
      <section aria-labelledby="tour-offer" className={cardClass}>
        <h2 id="tour-offer" className="text-[1.0625rem] font-semibold">{g.offer}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted max-sm:sr-only">{g.offerBody}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-4">
          <Button size="sm" onClick={start}>{g.start}</Button>
          <Button size="sm" variant="ghost" onClick={() => end("dismissed")}>{g.later}</Button>
        </div>
      </section>
    );
  }

  if (!stop) return null;
  const index = Math.min(step, stops.length - 1);
  const copy = g.stops[stop.key];
  const worker = ws?.settings.worker.name.trim() || m.app.overview.unnamedWorker;
  const body = typeof copy.body === "function" ? copy.body(worker) : copy.body;
  const last = stop.key === "end";
  const next = () => {
    const after = stepAfter(index, stops.length, 1);
    if (after === null) end("done");
    else go(after);
  };

  return (
    <section role="dialog" aria-modal="false" aria-labelledby="tour-title" aria-describedby="tour-body" className={cardClass} key={stop.key}>
      <div className="flex items-start justify-between gap-3">
        <p className="ltr-nums pt-0.5 text-xs font-semibold tabular-nums text-muted">{g.progress(index + 1, stops.length)}</p>
        <button type="button" onClick={() => end("done")} aria-label={g.close} className="-me-2.5 -mt-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-espresso/5 hover:text-espresso focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown">
          <X size={18} aria-hidden />
        </button>
      </div>
      <h2 id="tour-title" ref={headingRef} tabIndex={-1} className="-mt-1 text-[1.0625rem] font-semibold focus:outline-none">{copy.title}</h2>
      <p id="tour-body" className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {last ? (
          <>
            <ButtonLink href={getStartedPath(locale)} prefetch={false} size="sm" onClick={() => end("done")}>{m.common.demo.setUp}</ButtonLink>
            <Button size="sm" variant="ghost" onClick={() => end("done")}>{g.finish}</Button>
          </>
        ) : (
          <>
            <Button size="sm" onClick={next}>{g.next}</Button>
            {index > 0 ? <Button size="sm" variant="ghost" onClick={() => go(index - 1)}>{g.back}</Button> : null}
          </>
        )}
      </div>
    </section>
  );
}
