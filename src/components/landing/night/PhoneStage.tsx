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
  VideoCamera,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { CamelMarkRef } from "@/components/brand/CamelMark";
import { CallKey } from "@/components/visuals/CallKey";
import { PhoneFrame, statusClock } from "@/components/visuals/PhoneFrame";
import { useI18n } from "@/i18n/client";
import { useCallVoice } from "@/lib/callAudio";
import type { CallCopy } from "./CallDimension";

/*
 * The call story: four steps beside one phone the reader can use. Answer plays the worker's call line by
 * line (voice and chat together), the saved report follows, then the owner's 7:00 PM call rings. Decline
 * shows the retry rule; End ends the call. The steps follow the phone, and a step click jumps the phone
 * there (stopping the voice). Until the reader acts the phone rings, still: scrolling never moves it, and
 * sound starts only from a tap.
 */
type Who = "naqah" | "ahmed";
type CallKind = "worker" | "owner";
type ChatLine = { who: Who; text: string };
type Phase =
  | { kind: "incoming"; call: CallKind }
  | { kind: "missed"; call: CallKind }
  | { kind: "talk"; call: CallKind; startedAt: number | null; seconds: number }
  | { kind: "saved" }
  | { kind: "ended"; call: CallKind; seconds: number };

const FACT_TONES = ["text-[var(--text)]", "text-[var(--warn)]", "text-[var(--warn)]"];
// A step picked while no call plays shows the call as it stood then; this is its sample timer.
const SAMPLE_TALK_SECONDS = 72;
const VISIBLE_LINES = 3;

function workerScript(copy: CallCopy): ChatLine[] {
  return [
    ...copy.transcript.map((turn) => ({ who: (turn.who === "ahmed" ? "ahmed" : "naqah") as Who, text: turn.text })),
    { who: "naqah", text: copy.readback.ask },
    { who: "ahmed", text: copy.readback.yes },
    { who: "naqah", text: copy.readback.done },
  ];
}
const ownerScript = (copy: CallCopy): ChatLine[] => [{ who: "naqah", text: copy.owner.summary }];

/** The step a worker line belongs to: the greeting → 0, the questions → 1, the read-back → 2. */
function workerStep(copy: CallCopy, index: number) {
  return index < 2 ? 0 : index < copy.transcript.length ? 1 : 2;
}

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}

function subscribeMotion(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const reducedMotionNow = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* The top of a call screen: who, and the line under the name (status or timer). */
function Caller({ name, line, hint }: { name: string; line: ReactNode; hint?: string }) {
  return (
    <div className="text-center">
      {hint ? <p className="text-[0.6875rem] text-[var(--text-muted)]">{hint}</p> : null}
      <p className="text-balance text-[1.2rem] font-semibold leading-snug text-white">{name}</p>
      <p className="ltr-nums text-[0.75rem] text-[var(--text-muted)]">{line}</p>
    </div>
  );
}

function Screen({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={`absolute inset-0 flex flex-col px-[6cqw] pb-[11cqw] pt-[15cqw] ${className ?? ""}`}>{children}</div>;
}

export function PhoneStage({ copy }: { copy: CallCopy }) {
  const { locale } = useI18n();
  const voice = useCallVoice();
  const reducedMotion = useSyncExternalStore(subscribeMotion, reducedMotionNow, () => false);
  const [phase, setPhase] = useState<Phase>({ kind: "incoming", call: "worker" });
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(0);
  const [speaking, setSpeaking] = useState<Who | null>(null);
  const [now, setNow] = useState(0);
  const phoneRef = useRef<HTMLDivElement>(null);
  // Each call or jump takes a new token, so a call that was interrupted never finishes the new one.
  const run = useRef(0);
  // After an action in the phone, focus moves to the new screen's main key.
  const moveFocus = useRef(false);

  const live = phase.kind === "talk" && phase.startedAt !== null;
  const script = phase.kind !== "saved" && phase.call === "owner" ? ownerScript(copy) : workerScript(copy);

  // The call timer counts real seconds while a call is live.
  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [live]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    phoneRef.current?.querySelector<HTMLElement>("[data-focus]")?.focus({ preventScroll: true });
  }, [phase]);

  const stopVoice = voice.stop;
  const show = useCallback((next: Phase, step: number, lines = 0) => {
    run.current += 1;
    stopVoice();
    setSpeaking(null);
    setShown(lines);
    setPhase(next);
    setActive(step);
  }, [stopVoice]);

  // After the saved report, the owner's call rings on its own (no sound until the reader answers).
  useEffect(() => {
    if (phase.kind !== "saved") return;
    const timer = window.setTimeout(() => {
      if (phoneRef.current?.contains(document.activeElement)) moveFocus.current = true;
      show({ kind: "incoming", call: "owner" }, 3);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [phase, show]);

  /** Answers (or continues) a call: plays its lines from `from`, each shown as its voice starts. */
  function answer(call: CallKind, from = 0, startedAt = Date.now()) {
    if (from === 0) moveFocus.current = true;
    const lines = call === "owner" ? ownerScript(copy) : workerScript(copy);
    show({ kind: "talk", call, startedAt, seconds: 0 }, call === "owner" ? 3 : workerStep(copy, from), from);
    setNow(Date.now());
    const token = run.current;
    void voice
      .play(
        lines.slice(from).map((line) => ({ role: line.who, locale, text: line.text })),
        {
          gapMs: 350,
          beforeLine: (index) => {
            if (run.current === token) setSpeaking(lines[from + index].who);
            return reducedMotion ? 300 : 700;
          },
          onLine: (index) => {
            if (run.current !== token) return;
            setSpeaking(null);
            setShown(from + index + 1);
            if (call === "worker") setActive(workerStep(copy, from + index));
          },
        },
      )
      .then(() => {
        if (run.current !== token) return;
        if (phoneRef.current?.contains(document.activeElement)) moveFocus.current = true;
        if (call === "worker") show({ kind: "saved" }, 2);
        else show({ kind: "ended", call, seconds: (Date.now() - startedAt) / 1000 }, 3, lines.length);
      });
  }

  function decline(call: CallKind) {
    moveFocus.current = true;
    show({ kind: "missed", call }, call === "owner" ? 3 : 0);
  }

  function end() {
    if (phase.kind !== "talk") return;
    moveFocus.current = true;
    const seconds = phase.startedAt === null ? phase.seconds : (Date.now() - phase.startedAt) / 1000;
    show({ kind: "ended", call: phase.call, seconds }, active, shown);
  }

  function callAgain(call: CallKind) {
    moveFocus.current = true;
    show({ kind: "incoming", call }, call === "owner" ? 3 : 0);
  }

  /** A step shows the phone as it stands at that point, without sound. */
  const jump = useCallback(
    (step: number) => {
      if (step === 0) show({ kind: "incoming", call: "worker" }, 0);
      else if (step === 1) show({ kind: "talk", call: "worker", startedAt: null, seconds: SAMPLE_TALK_SECONDS }, 1, copy.transcript.length);
      else if (step === 2) show({ kind: "saved" }, 2);
      else show({ kind: "incoming", call: "owner" }, 3);
    },
    [copy.transcript.length, show],
  );

  // The phone stays on the incoming call until the reader acts: scrolling never moves it.
  const pick = (step: number) => {
    jump(step);
    // On a phone the device sits above the steps: bring it into view so the change is seen.
    if (!window.matchMedia("(min-width: 1024px)").matches) {
      phoneRef.current?.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
    }
  };

  const k = copy.keys;
  const owner = phase.kind !== "saved" && phase.call === "owner";
  const naqah = copy.speakers.naqah;
  let screen: ReactNode;

  if (phase.kind === "incoming") {
    screen = (
      <Screen className="items-center pt-[17cqw] text-center">
        <span className="grid size-[15cqw] place-items-center rounded-full bg-[rgba(216,173,108,0.18)] text-[var(--gold-bright)]">
          <CamelMarkRef className="h-[42%] w-auto" />
        </span>
        <p className="mt-2 text-[0.6875rem] text-[var(--text-muted)]">{owner ? copy.owner.hint : copy.incoming.hint}</p>
        <p className="mt-0.5 text-balance text-[1.35rem] font-semibold leading-tight text-white">{copy.incoming.caller}</p>
        <p className="mt-1 text-[0.75rem] text-[var(--text-muted)]">{copy.incoming.status}</p>
        <div className="mt-auto grid w-full grid-cols-2 justify-items-center gap-y-[7cqw]">
          <CallKey icon={<Alarm weight="fill" />} label={k.remind} tone="small" dim />
          <CallKey icon={<ChatCircleDots weight="fill" />} label={k.message} tone="small" dim />
          <CallKey icon={<PhoneDisconnect weight="fill" />} label={copy.incoming.decline} tone="end" onClick={() => decline(phase.call)} />
          <CallKey
            icon={<Phone weight="fill" />}
            label={copy.incoming.answer}
            tone="accept"
            className="ph-ring"
            data-focus
            onClick={() => answer(phase.call)}
          />
        </div>
      </Screen>
    );
  } else if (phase.kind === "talk") {
    const seconds = phase.startedAt === null ? phase.seconds : (now - phase.startedAt) / 1000;
    const visible = script.slice(0, shown).map((line, index) => ({ ...line, index })).slice(-VISIBLE_LINES);
    screen = (
      <Screen>
        <Caller name={naqah} line={clock(seconds)} />
        <div className="ph-chat mb-[4cqw] mt-[3cqw] flex min-h-0 flex-1 flex-col justify-end gap-1.5 overflow-hidden">
          <div aria-live="polite" aria-relevant="additions" className="flex flex-col gap-1.5">
            {visible.map((line, position) => (
              <p
                key={line.index}
                className={`ph-line ph-bubble ${line.who === "ahmed" ? "ph-bubble-ahmed" : "ph-bubble-naqah"} ${
                  visible.length === VISIBLE_LINES && position === 0 ? "ph-line-old" : ""
                }`}
              >
                <span className="sr-only">{copy.speakers[line.who]}: </span>
                {line.text}
              </p>
            ))}
          </div>
          {speaking ? (
            <p aria-hidden className={`ph-line flex items-center gap-1.5 text-[0.625rem] text-[var(--text-faint)] ${speaking === "ahmed" ? "self-end" : ""}`}>
              <span className="flex gap-0.5">
                <span className="size-1 rounded-full bg-current" />
                <span className="size-1 rounded-full bg-current" />
                <span className="size-1 rounded-full bg-current" />
              </span>
              {copy.live.speaking[speaking]}
            </p>
          ) : null}
        </div>
        {/* The call keys in the phone's order; the grid follows the page direction, so Arabic mirrors it.
            Mute and End work here; the rest are dimmed, as the phone dims keys that are unavailable. */}
        <div className="pf-keys">
          <CallKey icon={<SpeakerHigh weight="fill" />} label={k.speaker} dim />
          <CallKey icon={<VideoCamera weight="fill" />} label={k.video} dim />
          <CallKey
            icon={<MicrophoneSlash weight="fill" />}
            label={k.mute}
            tone={voice.muted ? "on" : "plain"}
            aria-pressed={voice.muted}
            onClick={() => voice.setMuted(!voice.muted)}
          />
          <CallKey icon={<Plus weight="bold" />} label={k.add} dim />
          <CallKey icon={<PhoneDisconnect weight="fill" />} label={k.end} tone="end" data-focus onClick={end} />
          <CallKey icon={<DotsNine weight="bold" />} label={k.keypad} dim />
        </div>
      </Screen>
    );
  } else if (phase.kind === "saved") {
    screen = (
      <Screen className="pt-[17cqw]">
        <div className="pf-captions my-auto px-3.5 py-3">
          <p className="flex items-center gap-1.5 text-[0.75rem] font-semibold text-[var(--gold-bright)]">
            <Check size={13} weight="bold" className="shrink-0" aria-hidden />
            <span className="ltr-nums">{copy.readback.saved}</span>
          </p>
          <ul className="mt-2 flex flex-col gap-1">
            {copy.facts.map((fact, index) => (
              <li key={fact.topic} className="text-[0.6875rem] leading-[1.45] text-[var(--text-muted)]">
                {fact.topic} <span className={`font-semibold ${FACT_TONES[index] ?? "text-[var(--text)]"}`}>{fact.value}</span>{" "}
                <span className="text-[var(--text-faint)]">· {fact.certainty}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[0.6875rem] text-[var(--text-faint)]">{copy.readback.note}</p>
        </div>
        <button
          type="button"
          data-focus
          onClick={() => {
            moveFocus.current = true;
            show({ kind: "incoming", call: "owner" }, 3);
          }}
          className="min-h-11 w-full rounded-full bg-[var(--gold-bright)] px-4 py-2 text-[0.75rem] font-semibold leading-snug text-[var(--night-1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {copy.live.ownerNext}
        </button>
      </Screen>
    );
  } else {
    // Missed or ended: as the phone does after a call, the keys stay, dimmed, and the middle key calls again.
    const missed = phase.kind === "missed";
    screen = (
      <Screen>
        <Caller
          name={naqah}
          line={
            missed ? (
              <span className="text-[#ff8a7a]">{copy.live.missed}</span>
            ) : (
              <>
                {copy.live.ended} · <span className="ltr-nums">{clock(phase.seconds)}</span>
              </>
            )
          }
        />
        <div className="mb-[4cqw] mt-[3cqw] flex min-h-0 flex-1 flex-col justify-end">
          {missed ? (
            <p className="pf-captions text-pretty px-3.5 py-3 text-[0.75rem] leading-5 text-[var(--text)]">{copy.live.retry}</p>
          ) : (
            <p className="sr-only">
              {copy.live.duration} {clock(phase.seconds)}
            </p>
          )}
        </div>
        <div className="pf-keys">
          <CallKey icon={<SpeakerHigh weight="fill" />} label={k.speaker} dim />
          <CallKey icon={<VideoCamera weight="fill" />} label={k.video} dim />
          <CallKey icon={<MicrophoneSlash weight="fill" />} label={k.mute} dim />
          <CallKey icon={<Plus weight="bold" />} label={k.add} dim />
          <CallKey icon={<Phone weight="fill" />} label={copy.live.callAgain} tone="accept" data-focus onClick={() => callAgain(phase.call)} />
          <CallKey icon={<DotsNine weight="bold" />} label={k.keypad} dim />
        </div>
      </Screen>
    );
  }

  const statusTime = statusClock((copy.beats[active] ?? copy.beats[0]).time);
  const screenKey = phase.kind + ("call" in phase ? phase.call : "");

  return (
    <div className="night-frame mt-10 lg:mt-14">
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16">
        {/* One phone: above the steps on small screens, sticky beside them on desktop. */}
        <div
          ref={phoneRef}
          role="group"
          aria-label={copy.live.phone}
          className="flex scroll-mt-24 flex-col items-center gap-3 lg:sticky lg:top-28 lg:order-2 lg:self-start"
        >
          <PhoneFrame time={statusTime} className="ph-phone" screenClassName="ph-screen">
            <div key={screenKey} className="ph-swap absolute inset-0">
              {screen}
            </div>
          </PhoneFrame>
          {/* The fast path: the read-back is where the call's point is, so it is one tap away. */}
          {phase.kind === "talk" && phase.call === "worker" && shown < copy.transcript.length + 1 ? (
            <button
              type="button"
              onClick={() => answer("worker", copy.transcript.length, phase.startedAt ?? Date.now() - SAMPLE_TALK_SECONDS * 1000)}
              className="inline-flex min-h-11 items-center rounded-full border border-[var(--line-strong)] px-4 text-sm font-semibold text-[var(--text)] hover:border-[var(--gold)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold-bright)]"
            >
              {copy.live.skip}
            </button>
          ) : null}
          <p className="max-w-[17rem] text-center text-xs text-[var(--text-faint)]">
            <span className="font-semibold text-[var(--text-muted)]">{copy.sample}</span> · {copy.listenNote}
          </p>
        </div>

        <ol className="ph-rail relative flex flex-col gap-2 lg:order-1">
          {copy.beats.map((beat, index) => {
            const on = index === active;
            return (
              <li key={beat.title} data-step={index}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => pick(index)}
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
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
