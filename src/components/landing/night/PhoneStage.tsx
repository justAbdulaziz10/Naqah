"use client";

import {
  Alarm,
  ArrowRight,
  ChatCircleDots,
  Check,
  Warning,
  DotsNine,
  MicrophoneSlash,
  Phone,
  PhoneDisconnect,
  Plus,
  SpeakerHigh,
  VideoCamera,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { CamelMarkRef } from "@/components/brand/CamelMark";
import { CallKey } from "@/components/visuals/CallKey";
import { PhoneFrame, statusClock } from "@/components/visuals/PhoneFrame";
import { useI18n } from "@/i18n/client";
import { useCallVoice } from "@/lib/callAudio";
import type { CallCopy } from "./CallDimension";

/*
 * The call story: four steps beside one phone the reader can use. Answer plays the worker's call line by
 * line (voice and chat together), the saved report follows, then the owner's 7:00 PM call rings when the
 * reader asks for it. Decline shows the missed call and its retry; End ends the call. The steps follow the
 * phone, and a step click jumps the phone there (stopping the voice). Until the reader acts the phone
 * rings, still: scrolling never moves it, and sound starts only from a tap.
 */
type Who = "naqah" | "ahmed";
type CallKind = "worker" | "owner";
type ChatLine = { who: Who; text: string };
type Phase =
  | { kind: "incoming"; call: CallKind; attempt: number }
  | { kind: "missed"; call: CallKind; attempt: number }
  | { kind: "talk"; call: CallKind; startedAt: number | null }
  | { kind: "saved" }
  | { kind: "ended"; call: CallKind; seconds: number };

const FACT_TONES = ["text-[var(--text)]", "text-[var(--warn)]", "text-[var(--warn)]"];
const VISIBLE_LINES = 3;
const ATTEMPTS = 3;

const fill = (text: string, n: number) => text.replace("{n}", String(n));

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
function Caller({ name, line }: { name: string; line: ReactNode }) {
  return (
    <div className="text-center">
      <p className="text-balance text-[1.2rem] font-semibold leading-snug text-white">{name}</p>
      <p className="min-h-[1.15rem] text-[0.75rem] text-[var(--text-muted)]">{line}</p>
    </div>
  );
}

function Screen({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={`absolute inset-0 flex flex-col px-[6cqw] pb-[11cqw] pt-[15cqw] ${className ?? ""}`}>{children}</div>;
}

/* A quiet pill inside the phone screen (44px tall target). */
function Pill({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[rgba(255,255,255,0.22)] px-3.5 text-[0.75rem] font-semibold text-white hover:bg-[rgba(255,255,255,0.08)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      {children}
    </button>
  );
}

export function PhoneStage({ copy }: { copy: CallCopy }) {
  const { locale } = useI18n();
  const voice = useCallVoice();
  const reducedMotion = useSyncExternalStore(subscribeMotion, reducedMotionNow, () => false);
  const [phase, setPhase] = useState<Phase>({ kind: "incoming", call: "worker", attempt: 1 });
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(0);
  const [speaking, setSpeaking] = useState<Who | null>(null);
  const [now, setNow] = useState(0);
  // The answer key rings only once the phone is on screen, not while the page loads above it.
  const [inView, setInView] = useState(false);
  const phoneRef = useRef<HTMLDivElement>(null);
  // Each call or jump takes a new token, so a call that was interrupted never finishes the new one.
  const run = useRef(0);
  // After an action in the phone, focus moves to the new screen's main key.
  const moveFocus = useRef(false);
  // The rail's marker centres, measured, so the gold fill can end exactly on a marker.
  const railRef = useRef<HTMLOListElement>(null);
  const [marks, setMarks] = useState<number[]>([]);

  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const measure = () => {
      const top = rail.getBoundingClientRect().top;
      setMarks(
        Array.from(rail.querySelectorAll<HTMLElement>("[data-mark]"), (mark) => {
          const box = mark.getBoundingClientRect();
          return box.top - top + box.height / 2;
        }),
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    return () => observer.disconnect();
  }, []);

  const live = phase.kind === "talk" && phase.startedAt !== null;
  const call: CallKind = phase.kind === "saved" ? "worker" : phase.call;
  const script = call === "owner" ? ownerScript(copy) : workerScript(copy);

  useEffect(() => {
    const node = phoneRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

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
  const show = useCallback(
    (next: Phase, step: number, lines = 0) => {
      run.current += 1;
      stopVoice();
      setSpeaking(null);
      setShown(lines);
      setPhase(next);
      setActive(step);
    },
    [stopVoice],
  );

  /** Answers (or continues) a call: plays its lines from `from`, each shown as its voice starts. */
  function answer(kind: CallKind, from = 0, startedAt = Date.now()) {
    if (from === 0) moveFocus.current = true;
    const lines = kind === "owner" ? ownerScript(copy) : workerScript(copy);
    show({ kind: "talk", call: kind, startedAt }, kind === "owner" ? 3 : workerStep(copy, from), from);
    setNow(Date.now());
    const token = run.current;
    void voice
      .play(
        lines.slice(from).map((line) => ({ role: line.who, locale, text: line.text })),
        {
          gapMs: 150,
          beforeLine: (index) => {
            if (run.current === token) setSpeaking(lines[from + index].who);
            return reducedMotion ? 150 : 300;
          },
          onLine: (index) => {
            if (run.current !== token) return;
            setSpeaking(null);
            setShown(from + index + 1);
            if (kind === "worker") setActive(workerStep(copy, from + index));
          },
        },
      )
      .then(() => {
        if (run.current !== token) return;
        if (phoneRef.current?.contains(document.activeElement)) moveFocus.current = true;
        if (kind === "worker") show({ kind: "saved" }, 2);
        else show({ kind: "ended", call: kind, seconds: (Date.now() - startedAt) / 1000 }, 3, lines.length);
      });
  }

  function decline(kind: CallKind, attempt: number) {
    moveFocus.current = true;
    show({ kind: "missed", call: kind, attempt }, kind === "owner" ? 3 : 0);
  }

  function end() {
    if (phase.kind !== "talk") return;
    moveFocus.current = true;
    const seconds = phase.startedAt === null ? 0 : (Date.now() - phase.startedAt) / 1000;
    show({ kind: "ended", call: phase.call, seconds }, active, shown);
  }

  function ring(kind: CallKind, attempt = 1) {
    moveFocus.current = true;
    show({ kind: "incoming", call: kind, attempt }, kind === "owner" ? 3 : 0);
  }

  /** A step shows the phone as it stands at that point, without sound. */
  function jump(step: number) {
    if (step === 0) show({ kind: "incoming", call: "worker", attempt: 1 }, 0);
    else if (step === 1) show({ kind: "talk", call: "worker", startedAt: null }, 1, copy.transcript.length);
    else if (step === 2) show({ kind: "saved" }, 2);
    else show({ kind: "incoming", call: "owner", attempt: 1 }, 3);
    // On a phone the device sits above the steps: bring it into view so the change is seen.
    if (!window.matchMedia("(min-width: 1024px)").matches) {
      phoneRef.current?.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
    }
  }

  const k = copy.keys;
  const naqah = copy.speakers.naqah;
  const [callerName, ranchName] = copy.incoming.caller.split(" · ");
  let screen: ReactNode;
  // What a screen reader hears when the phone reaches an outcome.
  let outcome = "";

  if (phase.kind === "incoming") {
    const owner = phase.call === "owner";
    screen = (
      <Screen className="items-center pt-[17cqw] text-center">
        <span className="grid size-[15cqw] place-items-center rounded-full bg-[rgba(216,173,108,0.18)] text-[var(--gold-bright)]">
          <CamelMarkRef className="h-[42%] w-auto" />
        </span>
        <p className="mt-2 text-[0.6875rem] text-[var(--text-muted)]">{owner ? copy.owner.hint : copy.incoming.hint}</p>
        <p className="mt-0.5 text-[1.35rem] font-semibold leading-tight text-white">{callerName}</p>
        {ranchName ? <p className="text-[0.875rem] font-semibold leading-tight text-white/90">{ranchName}</p> : null}
        <p className="mt-1 text-[0.75rem] text-[var(--text-muted)]">
          {copy.incoming.status}
          {phase.attempt > 1 ? <> · {fill(copy.live.attempt, phase.attempt)}</> : null}
        </p>
        <p className="my-auto text-[0.75rem] font-semibold text-[var(--gold-bright)]">{copy.live.tapHint}</p>
        <div className="grid w-full grid-cols-2 justify-items-center gap-y-[7cqw]">
          <CallKey icon={<Alarm weight="fill" />} label={k.remind} tone="small" dim />
          <CallKey icon={<ChatCircleDots weight="fill" />} label={k.message} tone="small" dim />
          <CallKey icon={<PhoneDisconnect weight="fill" />} label={copy.incoming.decline} tone="end" onClick={() => decline(phase.call, phase.attempt)} />
          <CallKey
            icon={<Phone weight="fill" />}
            label={copy.incoming.answer}
            tone="accept"
            className={inView ? "ph-ring" : undefined}
            data-focus
            onClick={() => answer(phase.call)}
          />
        </div>
      </Screen>
    );
  } else if (phase.kind === "talk") {
    const visible = script.slice(0, shown).map((line, index) => ({ ...line, index })).slice(-VISIBLE_LINES);
    // The fast path: the read-back is the point of the call, so it is one tap away while the questions run.
    const canSkip = phase.call === "worker" && shown <= copy.transcript.length;
    screen = (
      <Screen>
        <Caller
          name={naqah}
          line={phase.startedAt === null ? copy.incoming.hint : <span className="ltr-nums">{clock((now - phase.startedAt) / 1000)}</span>}
        />
        {/* The slot keeps its height when the pill goes, so nothing below it jumps. */}
        <div className="mt-1 flex h-11 justify-center">
          {canSkip ? (
            <Pill onClick={() => answer("worker", copy.transcript.length, phase.startedAt ?? Date.now())}>
              {copy.live.skip}
              <ArrowRight size={12} weight="bold" className="rtl:-scale-x-100" aria-hidden />
            </Pill>
          ) : null}
        </div>
        <div className="ph-chat mb-[4cqw] mt-[1cqw] flex min-h-0 flex-1 flex-col justify-end gap-1.5 overflow-hidden">
          <div aria-live="polite" aria-relevant="additions" className="flex flex-col gap-1.5">
            {visible.map((line, position) => {
              const firstOfRun = position === 0 || visible[position - 1].who !== line.who;
              // Older ordinary lines dim; the read-back never does, it is what Ahmed agrees to.
              const old = visible.length === VISIBLE_LINES && position === 0 && line.text !== copy.readback.ask;
              return (
                <div key={line.index} className={`ph-line flex flex-col ${line.who === "ahmed" ? "items-end" : "items-start"} ${old ? "ph-line-old" : ""}`}>
                  {firstOfRun ? (
                    <span className={`mb-0.5 px-1 text-[0.625rem] font-semibold ${line.who === "ahmed" ? "text-[var(--text-muted)]" : "text-[var(--gold-bright)]"}`}>
                      {copy.speakers[line.who]}
                    </span>
                  ) : (
                    <span className="sr-only">{copy.speakers[line.who]}: </span>
                  )}
                  <p className={`ph-bubble ${line.who === "ahmed" ? "ph-bubble-ahmed" : "ph-bubble-naqah"}`}>{line.text}</p>
                </div>
              );
            })}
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
    outcome = copy.readback.saved;
    screen = (
      <Screen className="pt-[17cqw]">
        <div className="pf-captions my-auto px-3.5 py-3">
          <p className="flex items-center gap-1.5 text-[0.75rem] font-semibold text-[var(--gold-bright)]">
            <Check size={13} weight="bold" className="shrink-0" aria-hidden />
            <span>{copy.readback.saved}</span>
          </p>
          <ul className="mt-2 flex flex-col gap-1">
            {copy.facts.map((fact, index) => (
              <li key={fact.topic} className="text-[0.6875rem] leading-[1.45] text-[var(--text-muted)]">
                {fact.topic} <span className={`font-semibold ${FACT_TONES[index] ?? "text-[var(--text)]"}`}>{fact.value}</span>{" "}
                <span className="whitespace-nowrap text-[var(--text-faint)]">· {fact.certainty}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[0.6875rem] text-[var(--text-faint)]">{copy.readback.note}</p>
        </div>
        <button
          type="button"
          data-focus
          onClick={() => ring("owner")}
          className="min-h-11 w-full rounded-full bg-[var(--gold-bright)] px-4 py-2 text-[0.75rem] font-semibold leading-snug text-[var(--night-1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {copy.live.ownerNext} <span className="ltr-nums inline-block whitespace-nowrap">{copy.owner.time}</span>
        </button>
      </Screen>
    );
  } else {
    // Missed or ended: as the phone does after a call, the keys stay, dimmed, and the middle key acts.
    const missed = phase.kind === "missed";
    const lastAttempt = missed && phase.attempt >= ATTEMPTS;
    const note = missed ? (lastAttempt ? copy.live.retryLast : fill(copy.live.retry, phase.attempt)) : "";
    outcome = missed ? `${copy.live.missed}. ${note}` : `${copy.live.ended}. ${copy.live.duration} ${clock(phase.seconds)}`;
    const replay = !missed && phase.call === "owner";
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
        <div className="mb-[4cqw] mt-[3cqw] flex min-h-0 flex-1 flex-col items-center justify-end gap-3">
          {missed ? <p className="pf-captions w-full text-pretty px-3.5 py-3 text-[0.75rem] leading-5 text-[var(--text)]">{note}</p> : null}
          {replay || lastAttempt ? <Pill onClick={() => ring("worker")}>{copy.live.replay}</Pill> : null}
        </div>
        <div className="pf-keys">
          <CallKey icon={<SpeakerHigh weight="fill" />} label={k.speaker} dim />
          <CallKey icon={<VideoCamera weight="fill" />} label={k.video} dim />
          <CallKey icon={<MicrophoneSlash weight="fill" />} label={k.mute} dim />
          <CallKey icon={<Plus weight="bold" />} label={k.add} dim />
          {missed && !lastAttempt ? (
            <CallKey icon={<Phone weight="fill" />} label={copy.live.nextAttempt} tone="accept" data-focus onClick={() => ring(phase.call, phase.attempt + 1)} />
          ) : (
            <CallKey icon={<Phone weight="fill" />} label={copy.live.callAgain} tone="accept" data-focus onClick={() => ring(phase.call)} />
          )}
          <CallKey icon={<DotsNine weight="bold" />} label={k.keypad} dim />
        </div>
      </Screen>
    );
  }

  /*
   * The journey along the steps: `progress` is in step units (0 = the first marker, 3 = the last).
   * During the worker's questions it creeps toward the next marker as lines play; elsewhere it sits on
   * the current step.
   */
  let progress = active;
  if (phase.kind === "talk" && phase.call === "worker" && shown > 0 && active < 2) {
    const ranges = [[0, 2], [2, copy.transcript.length]];
    const [from, to] = ranges[active];
    progress = active + Math.min(1, (shown - from) / (to - from)) * 0.8;
  }
  const missedHere = phase.kind === "missed";
  const playing = phase.kind === "talk" && phase.startedAt !== null;
  const nowLabel = missedHere
    ? `${copy.live.rail.noAnswer} · ${fill(copy.live.attempt, phase.attempt)}`
    : playing
      ? copy.live.rail.happening
      : copy.live.rail.now;
  // Where the fill ends, as a share of the track from the first marker to the last.
  const fillShare =
    marks.length === copy.beats.length
      ? (() => {
          const whole = Math.floor(progress);
          const start = marks[whole] ?? marks[0];
          const end = marks[Math.min(whole + 1, marks.length - 1)];
          const at = start + (end - start) * (progress - whole);
          const span = marks[marks.length - 1] - marks[0];
          return span > 0 ? (at - marks[0]) / span : 0;
        })()
      : 0;

  const statusTime = statusClock((copy.beats[active] ?? copy.beats[0]).time);
  const screenKey = phase.kind + ("call" in phase ? phase.call : "") + ("attempt" in phase ? phase.attempt : "");

  return (
    <div className="night-frame mt-10 lg:mt-14">
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16">
        {/* One phone: above the steps on small screens, sticky beside them on desktop. */}
        <div
          ref={phoneRef}
          role="group"
          aria-label={copy.live.phone}
          className="flex scroll-mt-24 flex-col items-center gap-2.5 lg:sticky lg:top-28 lg:order-2 lg:self-start"
        >
          {/* Whose phone this is: Ahmed's for the report call, Abdullah's for the summary. */}
          <p className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
            <span>{copy.live.whose[call]}</span>
            <span aria-hidden className="text-[var(--text-faint)]">·</span>
            <span className="text-[var(--text-faint)]">{copy.sample}</span>
          </p>
          {/* Phones: the journey in four segments, with where the call is now. The rail sits below. */}
          <div className="w-full max-w-[17rem] lg:hidden">
            <div aria-hidden className="flex gap-1">
              {copy.beats.map((beat, index) => (
                <span
                  key={beat.title}
                  className={`h-1 flex-1 rounded-full ${
                    index < active ? "bg-[var(--gold)]" : index === active ? (missedHere ? "bg-[var(--warn)]" : "bg-[var(--gold-bright)]") : "bg-[var(--line-strong)]"
                  }`}
                />
              ))}
            </div>
            <p className="mt-1.5 flex justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text)]">{fill(copy.live.progress, active + 1)}</span>
              <span className={`truncate ${missedHere ? "text-[var(--warn)]" : "text-[var(--text-muted)]"}`}>
                {missedHere ? nowLabel : copy.beats[active]?.title}
              </span>
            </p>
          </div>
          <PhoneFrame time={statusTime} className="ph-phone" screenClassName="ph-screen">
            <div key={screenKey} className="ph-swap absolute inset-0">
              {screen}
            </div>
          </PhoneFrame>
          <p role="status" className="sr-only">
            {outcome}
          </p>
          <p className="max-w-[17rem] text-center text-xs text-[var(--text-faint)]">
            <span className="font-semibold text-[var(--text-muted)] lg:hidden">{copy.sample} · </span>
            {copy.listenNote}
          </p>
        </div>

        <ol ref={railRef} data-measured={marks.length ? "" : undefined} className="ph-rail relative flex flex-col gap-2 lg:order-1">
          {/* The track and its gold fill, from the first marker to the last. */}
          {marks.length === copy.beats.length ? (
            <>
              <span aria-hidden className="ph-track" style={{ top: marks[0], height: marks[marks.length - 1] - marks[0] }} />
              <span
                aria-hidden
                className="ph-fill"
                style={{ top: marks[0], height: marks[marks.length - 1] - marks[0], transform: `scaleY(${fillShare})` }}
              />
            </>
          ) : null}
          {copy.beats.map((beat, index) => {
            const on = index === active;
            const done = index < active;
            const state = on ? (missedHere ? "missed" : "on") : done ? "done" : "next";
            return (
              <li key={beat.title} data-step={index}>
                <button
                  type="button"
                  aria-current={on ? "step" : undefined}
                  onClick={() => jump(index)}
                  data-state={state}
                  className={`ph-step group relative block min-h-11 w-full rounded-xl py-4 pe-3 ps-8 text-start lg:py-5 lg:ps-9 ${on ? "ph-step-on" : ""}`}
                >
                  {/* The marker: a check when done, a ringed dot now, a warning when the call went unanswered. */}
                  <span aria-hidden data-mark className="ph-mark absolute -start-[3.5px] top-[calc(1.45rem-3.5px)] lg:top-[calc(1.7rem-3.5px)]">
                    {state === "done" ? <Check size={9} weight="bold" /> : state === "missed" ? <Warning size={10} weight="fill" /> : null}
                  </span>
                  <span className="ph-step-time flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold text-[var(--gold-bright)]">
                    <span className="ltr-nums">{beat.time}</span>
                    {on ? (
                      <span className={`ph-now ${missedHere ? "ph-now-missed" : ""}`}>{nowLabel}</span>
                    ) : (
                      <span className="sr-only">{done ? copy.live.rail.done : copy.live.rail.next}</span>
                    )}
                    <ArrowRight size={13} weight="bold" aria-hidden className="ph-step-arrow rtl:-scale-x-100" />
                  </span>
                  <span className="ph-step-title mt-1.5 block text-xl font-semibold leading-tight text-[var(--text)] lg:text-2xl [html[lang=ar]_&]:leading-[1.35]">
                    {beat.title}
                  </span>
                  <span className="ph-step-body mt-2 block max-w-[30rem] text-pretty text-base leading-7 text-[var(--text-muted)]">{beat.body}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
