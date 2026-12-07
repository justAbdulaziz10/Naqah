"use client";

import { ArrowRight, CaretDown, Check } from "@phosphor-icons/react";
import type { ReportStory } from "@/components/dashboard/callStories";
import { Button, Card } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";

const SHORT_DATE: Intl.DateTimeFormatOptions = { weekday: undefined, hour: undefined, minute: undefined };
const DAY_DATE: Intl.DateTimeFormatOptions = { weekday: "long", hour: undefined, minute: undefined };

/** A quiet report's mark: a light tick, so the days that need a look keep the strong marks. */
function QuietMark() {
  return (
    <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-ok/45 text-ok max-sm:hidden">
      <Check size={14} weight="bold" />
    </span>
  );
}

function OpenReport({ onOpen }: { onOpen: () => void }) {
  const { m } = useI18n();
  return (
    <Button variant="tertiary" size="sm" className="naqah-nudge shrink-0" onClick={onOpen} aria-haspopup="dialog">
      {m.app.calls.viewReport}
      <ArrowRight size={14} className="naqah-nudge-icon rtl:-scale-x-100" aria-hidden />
    </Button>
  );
}

/**
 * Consecutive days whose reports flagged nothing, as one line. Each day is one tap away, and each
 * report still opens in full: the fold only saves the owner from reading the same story again.
 */
export function QuietDays({
  id,
  days,
  expanded,
  onToggle,
  onOpen,
}: {
  id: string;
  days: [string, ReportStory[]][];
  expanded: boolean;
  onToggle: () => void;
  onOpen: (reportId: string) => void;
}) {
  const { m, fmt } = useI18n();
  const c = m.app.calls;
  const stories = days.flatMap(([, entries]) => entries);
  const newest = stories[0];
  const oldest = stories[stories.length - 1];
  const title = c.quietRun(stories.length);
  const single = stories.length === 1;
  const listId = `calls-quiet-${id}`;

  return (
    <section aria-label={title}>
      <Card className="overflow-hidden">
        <div
          className="flex items-center gap-3 px-5 py-3.5 sm:gap-4 sm:px-7"
          data-hash-target={single && newest.report ? `report-${newest.report.id}` : undefined}
          tabIndex={single ? -1 : undefined}
        >
          <QuietMark />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-espresso">{title}</p>
            <p className="text-sm text-muted">
              {single ? (
                <>
                  {fmt.dateTime(newest.at, DAY_DATE)} · <time className="ltr-nums whitespace-nowrap" dateTime={newest.at}>{fmt.time(newest.at)}</time>
                </>
              ) : (
                c.quietRange(fmt.dateTime(oldest.at, SHORT_DATE), fmt.dateTime(newest.at, SHORT_DATE))
              )}
            </p>
          </div>
          {single ? (
            newest.report ? <OpenReport onOpen={() => newest.report && onOpen(newest.report.id)} /> : null
          ) : (
            <Button variant="tertiary" size="sm" className="shrink-0" aria-expanded={expanded} aria-controls={listId} onClick={onToggle}>
              {expanded ? c.hideDays : c.showDays}
              <CaretDown size={14} weight="bold" aria-hidden className={cn("transition-transform duration-200 motion-reduce:transition-none", expanded && "rotate-180")} />
            </Button>
          )}
        </div>
        {single ? null : (
          <ul id={listId} hidden={!expanded} className="divide-y divide-stone/70 border-t border-stone/70">
            {stories.map((story) => (
              <li
                key={story.id}
                data-hash-target={story.report ? `report-${story.report.id}` : undefined}
                tabIndex={-1}
                className="flex items-center justify-between gap-3 py-1 pe-5 ps-5 focus:outline-none sm:pe-7 sm:ps-[4.75rem]"
              >
                <p className="min-w-0 text-sm text-espresso">
                  {fmt.dateTime(story.at, DAY_DATE)} <span aria-hidden className="text-muted">·</span>{" "}
                  <time className="ltr-nums whitespace-nowrap text-muted" dateTime={story.at}>{fmt.time(story.at)}</time>
                </p>
                {story.report ? <OpenReport onOpen={() => story.report && onOpen(story.report.id)} /> : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
