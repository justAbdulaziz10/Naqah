import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "plain" | "small" | "end" | "accept" | "on";

/**
 * One key of a phone call screen: a round disc and its label. Without `onClick` it is a picture of a
 * key (aria-hidden, dimmed when `dim`); with it, a real button whose name is the visible label.
 * Styles live in phone-frame.css (loaded by PhoneFrame).
 */
export function CallKey({
  icon,
  label,
  tone = "plain",
  dim,
  className,
  ...button
}: { icon: ReactNode; label: ReactNode; tone?: Tone; dim?: boolean } & Omit<ComponentProps<"button">, "children">) {
  const inner = (
    <>
      <span aria-hidden className="pf-key-disc" data-tone={tone}>
        {icon}
      </span>
      <span>{label}</span>
    </>
  );
  if (!button.onClick) {
    return (
      <span aria-hidden className={cn("pf-key", dim && "pf-key-dim", className)}>
        {inner}
      </span>
    );
  }
  return (
    <button type="button" className={cn("pf-key", className)} {...button}>
      {inner}
    </button>
  );
}
