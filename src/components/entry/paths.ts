import type { Locale } from "@/domain/types";

/** Account data needs both build-time opt-ins; a stale data flag alone keeps the site demo-only. */
export const ACCOUNT_DATA = process.env.NEXT_PUBLIC_NAQAH_ACCOUNT_DATA === "1"
  && process.env.NEXT_PUBLIC_NAQAH_ACCOUNTS_OPEN === "1";

/** Where "Get started" leads: an owner account when accounts are on, otherwise browser setup. */
export function getStartedPath(locale: Locale): string {
  const start = `/${locale}/start`;
  return ACCOUNT_DATA ? `/${locale}/signup?next=${encodeURIComponent(start)}` : start;
}
