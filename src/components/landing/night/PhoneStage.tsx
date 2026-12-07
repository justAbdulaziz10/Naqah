"use client";

import {
  Alarm,
  ChatCircleDots,
  Check,
  DotsNine,
  MicrophoneSlash,
  Phone,
  PhoneDisconnect,
  Plus,
  SpeakerHigh,
  Stop,
  VideoCamera,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CamelMarkRef } from "@/components/brand/CamelMark";
import { CallKey } from "@/components/visuals/CallKey";
import { PhoneFrame, statusClock } from "@/components/visuals/PhoneFrame";
import { useI18n } from "@/i18n/client";
import { useCallVoice, type CallAudioLine } from "@/lib/callAudio";
import type { CallCopy } from "./CallDimension";

/*
 * Four steps beside one phone (PhoneFrame). The active step picks the phone's screen:
 *   0 the incoming call · 1 the call with live captions · 2 the read-back and Ahmed's yes · 3 the owner's call.
 * A step becomes active on click/focus, and on desktop also when it crosses the middle of the viewport.
 * Only the active screen is rendered; it fades in once (instant under reduced motion).
 */
const FACT_TONES = ["text-[var(--ok)]", "text-[var(--warn)]", "text-[var(--warn)]", "text-[var(--text)]"];
// The in-call timers (sample): minutes since the 5:40 call began, and since the owner's 7:00 call began.
const CALL_TIMERS = ["", "01:12", "04:26", "00:18"];

/* The keys of a call in progress, in the phone's order. The grid follows the page direction, so an
   Arabic screen mirrors it as the system does in RTL; the end key stays in the middle either way. */
function InCallKeys({ copy }: { copy: CallCopy }) {
  const k = copy.keys;
  return (
    <div className="pf-keys">
      <CallKey icon={<SpeakerHigh weight="fill" />} label={k.speaker} />
      <CallKey icon={<VideoCamera weight="fill" />} label={k.video} />
      <CallKey icon={<MicrophoneSlash weight="fill" />} label={k.mute} />
      <CallKey icon={<Plus weight="bold" />} label={k.add} />
      <CallKey icon={<PhoneDisconnect weight="fill" />} label={k.end} tone="end" />
      <CallKey icon={<DotsNine weight="bold" />} label={k.keypad} />
    </div>
  );
}

/* A call in progress: the contact name and the timer on top, live captions in the middle, the keys below. */
function InCall({ copy, timer, fade, children }: { copy: CallCopy; timer: string; fade?: boolean; children: ReactNode }) {
  return (
    <div className="absolute inset-0 flex flex-col px-[6cqw] pb-[11cqw] pt-[15cqw]">
      <div className="text-center">
        <p className="truncate text-[1.2rem] font-semibold leading-snug text-white">{copy.speakers.naqah}</p>
        <p className="ltr-nums text-[0.75rem] text-[var(--text-muted)]">{timer}</p>
      </div>
      <div className="mb-[5cqw] mt-[3cqw] flex min-h-0 flex-1 flex-col justify-end">
        <div className={`pf-captions ${fade ? "ph-captions" : ""} flex min-h-0 flex-col justify-end gap-1.5 overflow-hidden px-3 py-2.5`}>{children}</div>
      </div>
      <InCallKeys copy={copy} />
    </div>
  );
}

function Caption({ who, children, copy }: { who: "naqah" | "ahmed"; children: ReactNode; copy: CallCopy }) {
  return (
    <p className="text-[0.6875rem] leading-[1.45] text-[var(--text)]">
      <span className={`font-semibold ${who === "naqah" ? "text-[var(--gold-bright)]" : "text-white"}`}>{copy.speakers[who]}</span>{" "}
      {children}
    </p>
  );
}

function Screen({ step, copy }: { step: number; copy: CallCopy }) {
  if (step === 0) {
    const k = copy.keys;
    return (
      <div className="absolute inset-0 flex flex-col items-center px-[6cqw] pb-[11cqw] pt-[17cqw] text-center">
        <span className="grid size-[15cqw] place-items-center rounded-full bg-[rgba(216,173,108,0.18)] text-[var(--gold-bright)]">
          <CamelMarkRef className="h-[42%] w-auto" />
        </span>
        <p className="mt-2 text-[0.6875rem] text-[var(--text-muted)]">{copy.incoming.hint}</p>
        <p className="mt-0.5 text-balance text-[1.35rem] font-semibold leading-tight text-white">{copy.incoming.caller}</p>
        <p className="mt-1 text-[0.75rem] text-[var(--text-muted)]">{copy.incoming.status}</p>
        <div className="mt-auto grid w-full grid-cols-2 justify-items-center gap-y-[7cqw]">
          <CallKey icon={<Alarm weight="fill" />} label={k.remind} tone="small" />
          <CallKey icon={<ChatCircleDots weight="fill" />} label={k.message} tone="small" />
          <CallKey icon={<PhoneDisconnect weight="fill" />} label={copy.incoming.decline} tone="end" />
          <CallKey icon={<Phone weight="fill" />} label={copy.incoming.answer} tone="accept" />
        </div>
      </div>
    );
  }

  if (step === 1) {
    return (
      <InCall copy={copy} timer={CALL_TIMERS[1]} fade>
        {copy.transcript.map((turn, index) => (
          <Caption key={index} who={turn.who === "ahmed" ? "ahmed" : "naqah"} copy={copy}>
            {turn.text}
          </Caption>
        ))}
      </InCall>
    );
  }

  if (step === 2) {
    return (
      <InCall copy={copy} timer={CALL_TIMERS[2]}>
        <p className="text-[0.6875rem] text-[var(--text-faint)]">{copy.readback.title}</p>
        <ul className="flex flex-col gap-0.5">
          {copy.facts.map((fact, index) => (
            <li key={fact.topic} className="text-[0.6875rem] leading-[1.45] text-[var(--text-muted)]">
              {fact.topic} <span className={`font-semibold ${FACT_TONES[index] ?? "text-[var(--text)]"}`}>{fact.value}</span>{" "}
              <span className="text-[var(--text-faint)]">· {fact.certainty}</span>
            </li>
          ))}
        </ul>
        <Caption who="naqah" copy={copy}>{copy.readback.ask}</Caption>
        <Caption who="ahmed" copy={copy}>{copy.readback.yes}</Caption>
        <p className="flex items-center gap-1.5 text-[0.6875rem] font-semibold text-[var(--gold-bright)]">
          <Check size={12} weight="bold" className="shrink-0" />
          <span className="ltr-nums">{copy.readback.saved}</span>
        </p>
        <p className="text-[0.6875rem] text-[var(--text-faint)]">{copy.readback.note}</p>
      </InCall>
    );
  }

  return (
    <InCall copy={copy} timer={CALL_TIMERS[3]}>
      <p className="text-[0.6875rem] text-[var(--text-faint)]">
        {copy.owner.hint} · <span className="ltr-nums">{copy.owner.time}</span>
      </p>
      <Caption who="naqah" copy={copy}>{copy.owner.summary}</Caption>
      <p className="text-pretty text-[0.6875rem] leading-[1.45] text-[var(--text-faint)]">{copy.owner.none}</p>
    </InCall>
  );
}

function PhoneMock({ active, copy }: { active: number; copy: CallCopy }) {
  const time = statusClock((copy.beats[active] ?? copy.beats[0]).time);
  return (
    <PhoneFrame time={time} className="ph-phone" screenClassName="ph-screen">
      <div key={active} className="ph-swap absolute inset-0">
        <Screen step={active} copy={copy} />
      </div>
    </PhoneFrame>
  );
}

/** What the voice says, in order, each line tied to the step whose screen shows it. */
function spokenLines(copy: CallCopy, locale: "ar" | "en") {
  const line = (step: number, role: CallAudioLine["role"], text: string) => ({ step, line: { role, locale, text } });
  return [
    ...copy.transcript.map((turn) => line(1, turn.who === "ahmed" ? "ahmed" : "naqah", turn.text)),
    line(2, "naqah", copy.readback.ask),
    line(2, "ahmed", copy.readback.yes),
    line(3, "naqah", copy.owner.summary),
    line(3, "naqah", copy.owner.none),
  ];
}

export function PhoneStage({ copy }: { copy: CallCopy }) {
  const { locale } = useI18n();
  const voice = useCallVoice();
  const [active, setActive] = useState(0);
  const stepsRef = useRef<HTMLOListElement>(null);
  // When the reader picks a step, a scroll notice queued just before must not take the phone back.
  const pickedAt = useRef(0);
  // The event's timestamp shares performance.now()'s clock, which the observer compares against.
  const pick = (index: number, at: number) => {
    pickedAt.current = at;
    setActive(index);
  };
  // While the call plays, the voice leads the phone, not the scroll.
  const listening = useRef(false);
  const listen = () => {
    if (voice.playing) return voice.stop();
    const script = spokenLines(copy, locale);
    listening.current = true;
    void voice.play(script.map((item) => item.line), { onLine: (index) => setActive(script[index].step) }).finally(() => {
      listening.current = false;
    });
  };

  // Desktop only: a step that crosses the middle of the viewport becomes active.
  useEffect(() => {
    const list = stepsRef.current;
    if (!list || typeof IntersectionObserver === "undefined") return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    let observer: IntersectionObserver | null = null;
    const connect = () => {
      observer?.disconnect();
      observer = null;
      if (!desktop.matches) return;
      // A band through the middle of the window, in pixels from its height (percent margins can collapse it).
      const band = Math.round(window.innerHeight * 0.45);
      observer = new IntersectionObserver(
        (entries) => {
          if (listening.current || performance.now() - pickedAt.current < 1200) return;
          for (const entry of entries) {
            if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.step));
          }
        },
        { rootMargin: `-${band}px 0px -${band}px 0px` },
      );
      list.querySelectorAll<HTMLElement>("[data-step]").forEach((item) => observer?.observe(item));
    };
    connect();
    desktop.addEventListener("change", connect);
    window.addEventListener("resize", connect);
    return () => {
      desktop.removeEventListener("change", connect);
      window.removeEventListener("resize", connect);
      observer?.disconnect();
    };
  }, []);

  return (
    <div className="night-frame mt-10 lg:mt-14">
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16">
        {/* The phone beside the steps on desktop. Decorative: the steps and the hidden text equivalent carry the meaning. */}
        <div aria-hidden className="hidden justify-center lg:sticky lg:top-28 lg:order-2 lg:flex lg:self-start">
          <PhoneMock active={active} copy={copy} />
        </div>

        <div className="lg:order-1">
          <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={listen}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--line)] px-4 text-sm font-semibold text-[var(--text)] transition hover:border-[var(--gold)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold)]"
            >
              {voice.playing ? <Stop size={16} weight="fill" aria-hidden /> : <SpeakerHigh size={16} weight="fill" aria-hidden />}
              {voice.playing ? copy.stopListening : copy.listen}
            </button>
            <span className="text-xs text-[var(--text-faint)]">{copy.listenNote}</span>
          </div>
          <ol ref={stepsRef} className="ph-rail relative flex flex-col gap-2">
            {copy.beats.map((beat, index) => {
              const on = index === active;
              return (
                <li key={beat.title} data-step={index}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={(event) => pick(index, event.timeStamp)}
                    onFocus={(event) => pick(index, event.timeStamp)}
                    className={`ph-step relative block min-h-11 w-full rounded-xl py-4 pe-3 ps-8 text-start lg:py-5 lg:ps-9 ${on ? "ph-step-on" : ""}`}
                  >
                    <span aria-hidden className="absolute start-0 top-[1.45rem] size-[11px] rounded-full border border-[var(--gold)] lg:top-[1.7rem]">
                      {on ? <span className="absolute inset-[2px] rounded-full bg-[var(--gold-bright)]" /> : null}
                    </span>
                    <span className="ph-step-time block text-sm font-semibold text-[var(--gold-bright)]">
                      <span className="ltr-nums">{beat.time}</span>
                    </span>
                    <span className="mt-1.5 block text-xl font-semibold leading-tight text-[var(--text)] lg:text-2xl [html[lang=ar]_&]:leading-[1.35]">
                      {beat.title}
                    </span>
                    <span className="mt-2 block max-w-[30rem] text-pretty text-base leading-7 text-[var(--text-muted)]">{beat.body}</span>
                  </button>
                  {/* Small screens: the phone sits under the step it belongs to, so a tap is always visible. */}
                  {on ? (
                    <div aria-hidden className="flex justify-center pb-4 ps-8 pt-2 lg:hidden">
                      <PhoneMock active={active} copy={copy} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
