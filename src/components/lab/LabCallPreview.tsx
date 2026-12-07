"use client";

import { Alarm, ChatCircleDots, Flask, Phone, PhoneDisconnect } from "@phosphor-icons/react";
import { CamelMark } from "@/components/brand/CamelMark";
import { CallKey } from "@/components/visuals/CallKey";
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

  // The incoming-call screen: who is calling, what this call is, and Accept to start it.
  return (
    <PhoneFrame time={statusClock(fmt.time(nowFor(ws)))} className="mx-auto w-[min(calc(100%-0.5rem),23rem)]" screenClassName="naqah-dusk naqah-dusk-ui">
      <div className="flex flex-1 flex-col items-center px-5 pb-[9cqw] text-center">
        <div className="mb-2 mt-[4cqw] flex size-16 items-center justify-center rounded-full bg-[rgba(216,173,108,0.18)]">
          {caller.naqah ? <CamelMark className="relative h-8 w-auto" /> : <span className="text-2xl font-semibold">{caller.name.slice(0, 1)}</span>}
        </div>
        {/* The report call's subtitle already says it is a simulation; the other calls say it here. */}
        {selected !== "report_call" ? (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-muted">
            <Flask size={14} className="text-gold" aria-hidden />
            {m.lab.phone.simulation}
          </p>
        ) : null}
        <p className="sr-only">{m.lab.phone.caller}</p>
        <p className="naqah-name mt-1 text-3xl font-semibold leading-tight text-white">{caller.name}</p>
        <p className={caller.naqah ? "naqah-name mt-1 text-sm text-muted" : "naqah-name mt-1 text-sm text-muted ltr-nums"}>{caller.subtitle}</p>
        <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-muted">
          <span className="size-1.5 rounded-full bg-gold" aria-hidden />
          {m.lab.phone.callReady}
        </p>

        {/* What this call is, as a notice on the incoming screen. */}
        <div className="pf-captions mt-auto w-full px-4 py-3">
          <h2 className="font-semibold text-espresso">{title}</h2>
          <p className="mx-auto mt-1 max-w-sm text-pretty text-sm leading-relaxed text-muted">
            {availability.text}
            {availability.time ? <> <span className="ltr-nums inline-block font-semibold text-espresso">{availability.time}</span></> : null}
          </p>
          {onJump ? (
            <button
              type="button"
              onClick={onJump}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-brown underline decoration-stone underline-offset-4 hover:decoration-brown focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"
            >
              {m.lab.availability.jumpToCall}
            </button>
          ) : null}
        </div>

        <div className="mt-[7cqw] w-full">
          <IncomingKeys
            m={m}
            acceptLabel={selected === "report_call" ? m.lab.phone.startReportCall + " · " + m.lab.phone.simulation : m.lab.phone.start}
            onAccept={onStart}
            disabled={!availability.enabled}
            data-lab-start
          />
        </div>
      </div>
    </PhoneFrame>
  );
}

/**
 * The bottom of an incoming-call screen: Remind me and Message (not part of the simulation, dimmed),
 * Decline (a picture: the simulation has no decline), and Accept, which starts the call.
 */
export function IncomingKeys({
  m,
  acceptLabel,
  onAccept,
  disabled,
  ...accept
}: {
  m: ReturnType<typeof useI18n>["m"];
  acceptLabel: string;
  onAccept: () => void;
  disabled?: boolean;
  "data-lab-start"?: boolean;
}) {
  const keys = m.lab.phone.keys;
  return (
    <div className="grid w-full grid-cols-2 items-start justify-items-center gap-y-[6cqw]">
      <CallKey icon={<Alarm weight="fill" />} label={keys.remind} tone="small" dim />
      <CallKey icon={<ChatCircleDots weight="fill" />} label={keys.message} tone="small" dim />
      <CallKey icon={<PhoneDisconnect weight="fill" />} label={keys.decline} tone="end" />
      <CallKey icon={<Phone weight="fill" />} label={acceptLabel} tone="accept" onClick={onAccept} disabled={disabled} className="max-w-[9.5rem]" {...accept} />
    </div>
  );
}
