import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import "./phone-frame.css";

/**
 * A modern handset around a screen: metal band, black bezel, island cutout, status bar, side keys and
 * home indicator. The frame is decoration only (aria-hidden); the children are the screen's content and
 * keep their own roles. The wrapper's width sets the size: pass it in `className`.
 */
export function PhoneFrame({
  time,
  children,
  className,
  screenClassName,
}: {
  /** Status-bar clock, digits only (for example "5:40"). */
  time: string;
  children: ReactNode;
  className?: string;
  screenClassName?: string;
}) {
  return (
    <div data-phone-frame className={cn("pf", className)}>
      <div className="pf-body">
        <div className={cn("pf-screen", screenClassName)}>
          <div aria-hidden className="pf-status">
            <span className="pf-time ltr-nums">{time}</span>
            <span className="pf-island" />
            <span className="pf-icons">
              <svg viewBox="0 0 64 12" fill="currentColor">
                <rect x="0" y="7.5" width="3" height="4" rx="0.8" />
                <rect x="4.5" y="5.5" width="3" height="6" rx="0.8" />
                <rect x="9" y="3" width="3" height="8.5" rx="0.8" />
                <rect x="13.5" y="0.5" width="3" height="11" rx="0.8" />
                <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <path d="M21.2 4.6a8.6 8.6 0 0 1 11.6 0" />
                  <path d="M23.6 7.3a5 5 0 0 1 6.8 0" />
                </g>
                <circle cx="27" cy="10.2" r="1.4" />
                <rect x="38.5" y="1" width="22" height="10.5" rx="3" fill="none" stroke="currentColor" strokeOpacity="0.45" />
                <rect x="40.5" y="3" width="15" height="6.5" rx="1.6" />
                <rect x="61.6" y="4.3" width="1.6" height="4" rx="0.8" fillOpacity="0.45" />
              </svg>
            </span>
          </div>
          {children}
          <span aria-hidden className="pf-home" />
        </div>
      </div>
    </div>
  );
}

/** "5:40 PM" or "5:40 م" → "5:40": the status bar shows the clock without a period, as phones do. */
export function statusClock(text: string): string {
  return text.match(/\d{1,2}:\d{2}/)?.[0] ?? text;
}
