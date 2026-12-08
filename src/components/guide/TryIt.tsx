"use client";

import { PlayCircle } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import "./guide.css";

/**
 * What a section is, in one or two quiet lines, and the one action that shows it working.
 * Sits under the page title; never a card or a banner.
 */
export function SectionIntro({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mt-1.5 flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-0.5", className)}>
      <p className="text-[0.9375rem] leading-relaxed text-muted">{children}</p>
      {action}
    </div>
  );
}

/** The section's «جرّبها» action: a real button that does the thing (opens, plays, moves). */
export function TryIt({ label, onTry, tone = "paper", disabled, className }: {
  label: string;
  onTry: () => void;
  tone?: "paper" | "dusk";
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onTry}
      disabled={disabled}
      data-try-button
      className={cn(
        // Clear of the phone's sticky top bar and tab bar whenever focus or a scroll brings it into view.
        "naqah-press -mx-1 inline-flex scroll-mt-20 scroll-mb-24 min-h-11 items-center gap-2 rounded-lg px-1 text-[0.9375rem] font-semibold underline decoration-1 underline-offset-[5px] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60",
        tone === "dusk"
          ? "text-[#e9c48c] decoration-[#e9c48c]/40 hover:decoration-[#e9c48c] focus-visible:outline-[#e9c48c]"
          : "text-brown decoration-sand hover:decoration-brown focus-visible:outline-brown",
        className,
      )}
    >
      <PlayCircle size={20} weight="fill" className="shrink-0" aria-hidden />
      {label}
    </button>
  );
}
