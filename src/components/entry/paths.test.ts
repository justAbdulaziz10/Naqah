import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

it.each([
  [undefined, undefined, false],
  ["1", undefined, false],
  ["1", "0", false],
  ["0", "1", false],
  ["1", "1", true],
])("requires both exact build flags (%s, %s)", async (accountData, accountsOpen, enabled) => {
  vi.stubEnv("NEXT_PUBLIC_NAQAH_ACCOUNT_DATA", accountData);
  vi.stubEnv("NEXT_PUBLIC_NAQAH_ACCOUNTS_OPEN", accountsOpen);
  vi.resetModules();
  const { ACCOUNT_DATA, getStartedPath } = await import("./paths");
  expect(ACCOUNT_DATA).toBe(enabled);
  expect(getStartedPath("ar")).toBe(enabled ? "/ar/signup?next=%2Far%2Fstart" : "/ar/start");
});
