"use client";

import { useSearchParams } from "next/navigation";
import type { Locale } from "@/domain/types";
import { getMessages } from "@/i18n/messages";

export function AccountsPausedNotice({ locale }: { locale: Locale }) {
  const searchParams = useSearchParams();
  if (searchParams.get("notice") !== "accounts-paused") return null;
  return (
    <div className="night-frame pt-20">
      <p role="status" className="rounded-xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-[var(--text)]">
        {getMessages(locale).common.demo.accountsPaused}
      </p>
    </div>
  );
}
