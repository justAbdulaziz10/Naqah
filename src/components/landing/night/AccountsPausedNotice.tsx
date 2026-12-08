"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/**
 * Shown after an account page sent the visitor home. The server passes the words so the browser never
 * loads the dictionary. The note stays for this visit only: the query leaves the address once it shows.
 */
export function AccountsPausedNotice({ text, demo, demoHref }: { text: string; demo: string; demoHref: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("notice") !== "accounts-paused") return;
    setShown(true); // eslint-disable-line react-hooks/set-state-in-effect -- read once from the address on arrival
    url.searchParams.delete("notice");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);
  // The status region is on the page from the start, so the note is announced when it appears.
  return (
    <div role="status" className={shown ? "night-frame pt-20" : undefined}>
      {shown ? (
        <p className="rounded-xl border border-white/10 bg-black/25 px-4 py-3 text-sm text-[var(--text)]">
          {text}{" "}
          <Link href={demoHref} prefetch={false} className="inline-flex min-h-11 items-center font-semibold text-[var(--gold-bright)] underline underline-offset-4 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-bright)]">
            {demo}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
