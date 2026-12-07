"use client";

import { Flask } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { CamelMark } from "@/components/brand/CamelMark";
import { PhoneFrame, statusClock } from "@/components/visuals/PhoneFrame";
import type { Workspace } from "@/domain";
import { nowFor } from "@/domain/clock";
import { useI18n } from "@/i18n/client";
import { scenarioMessageKey, type PickerScenario } from "./labStore";

export function LabCallPreview({ selected, ws, m, availability, onStart, onJump }: {
  selected: PickerScenario;
  ws: Workspace;
  m: ReturnType<typeof useI18n>["m"];
  availability: { text: string; enabled: boolean; time?: string };
  onStart: () => void;
  /** Moves the demo clock to the next scheduled call, when the call is not due yet. */
  onJump?: () => void;
}) {
  const caller = selected === "worker_inbound"
    ? { name: ws.settings.worker.name, subtitle: ws.settings.worker.phone, naqah: false }
    : selected === "owner_inquiry"
      ? { name: ws.settings.owner.name, subtitle: ws.settings.owner.phone, naqah: false }
      : { name: m.lab.phone.agentName, subtitle: selected === "report_call" ? m.lab.phone.simulation + " · " + m.lab.phone.callingWorker(ws.settings.worker.name) : m.lab.phone.assistant, naqah: true };
  const title = m.lab.scenarios[scenarioMessageKey(selected)].title;

  const { fmt } = useI18n();

  // The same phone as the call itself, waiting: who will call, what this call is, and the one action.
  return (
    <PhoneFrame time={statusClock(fmt.time(nowFor(ws)))} className="mx-auto w-[min(calc(100%-0.5rem),23rem)]" screenClassName="naqah-dusk naqah-dusk-ui">
      <div className="flex flex-1 flex-col items-center px-5 pb-[9cqw] text-center">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted">
          <Flask size={14} className="text-gold" aria-hidden />
          {m.lab.phone.simulation}
        </p>
        <div className="mt-[12cqw] flex size-24 items-center justify-center rounded-full bg-[rgba(216,173,108,0.16)]">
          {caller.naqah ? <CamelMark className="relative h-11 w-auto" /> : <span className="text-3xl font-semibold">{caller.name.slice(0, 1)}</span>}
        </div>
        <p className="sr-only">{m.lab.phone.caller}</p>
        <p className="naqah-name mt-4 text-2xl font-semibold leading-tight">{caller.name}</p>
        <p className={caller.naqah ? "naqah-name mt-1 text-sm text-muted" : "naqah-name mt-1 text-sm text-muted ltr-nums"}>{caller.subtitle}</p>
        <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted">
          <span className="size-1.5 rounded-full bg-gold" aria-hidden />
          {m.lab.phone.callReady}
        </p>

        <div className="mt-auto w-full">
          <h2 className="font-semibold text-espresso">{title}</h2>
          <p className="mx-auto mt-1 max-w-sm text-pretty text-sm leading-relaxed text-muted">
            {availability.text}
            {availability.time ? <> <span className="ltr-nums inline-block font-semibold text-espresso">{availability.time}</span></> : null}
          </p>
          <Button onClick={onStart} size="lg" className="mt-4 w-full whitespace-normal" disabled={!availability.enabled} data-lab-start>
            {selected === "report_call" ? m.lab.phone.startReportCall + " · " + m.lab.phone.simulation : m.lab.phone.start}
          </Button>
          {onJump ? (
            <button
              type="button"
              onClick={onJump}
              className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-brown underline decoration-stone underline-offset-4 hover:decoration-brown focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"
            >
              {m.lab.availability.jumpToCall}
            </button>
          ) : null}
        </div>
      </div>
    </PhoneFrame>
  );
}
