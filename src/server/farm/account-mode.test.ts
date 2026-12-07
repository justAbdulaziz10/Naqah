import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { isAccountDataEnabled } from "./account-mode";

afterEach(() => vi.unstubAllEnvs());

it.each([
  [undefined, undefined, false],
  ["1", undefined, false],
  ["1", "0", false],
  ["0", "1", false],
  ["true", "1", false],
  ["1", "1", true],
])("requires both exact opt-ins (%s, %s)", (accountData, accountsOpen, expected) => {
  vi.stubEnv("NEXT_PUBLIC_NAQAH_ACCOUNT_DATA", accountData);
  vi.stubEnv("NEXT_PUBLIC_NAQAH_ACCOUNTS_OPEN", accountsOpen);
  expect(isAccountDataEnabled()).toBe(expected);
});
