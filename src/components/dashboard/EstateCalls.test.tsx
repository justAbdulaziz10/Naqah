import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createEmptyWorkspace } from "@/domain/seed";
import type { Locale } from "@/domain/types";
import { I18nProvider, preloadMessages } from "@/i18n/client";
import { NextCallsLine } from "./EstateCalls";

const ElementI18nProvider = I18nProvider as unknown as ComponentType<{
  locale: Locale;
  children?: ReactNode;
}>;

describe("folded next call line", () => {
  it.each(["ar", "en"] as const)("labels scheduled calls as inactive in %s", async (locale) => {
    await preloadMessages(locale);
    const ws = createEmptyWorkspace("basic");
    const html = renderToStaticMarkup(
      createElement(
        ElementI18nProvider,
        { locale },
        createElement(NextCallsLine, {
          ws,
          now: new Date("2026-11-10T14:30:00.000Z"),
          worker: "Ahmed",
          nextWorker: new Date("2026-11-12T14:00:00.000Z"),
          workerStatus: null,
          scheduledOff: true,
        }),
      ),
    );

    expect(html).toContain(locale === "ar" ? "موعد مكالمة التقرير" : "Planned report call");
    expect(html).toContain(locale === "ar" ? "المكالمات المجدولة ما تشغّلت لعزبتك للحين" : "Scheduled calls aren't switched on for your ranch yet");
  });
});
