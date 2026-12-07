"use client";

import { useSearchParams } from "next/navigation";
/** Shown after an account page sent the visitor home; the server passes the sentence so the browser never loads the dictionary. */
export function AccountsPausedNotice({ text }: { text: string }) {
  const searchParams = useSearchParams();
  if (searchParams.get("notice") !== "accounts-paused") return null;
  return (
    <div className="night-frame pt-20">
      <p role="status" className="rounded-xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-[var(--text)]">
        {text}
      </p>
    </div>
  );
}
