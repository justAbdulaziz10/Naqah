"use client";

import { PhoneDisconnect, SpeakerHigh } from "@phosphor-icons/react";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import type { Workspace } from "@/domain";
import { nowFor } from "@/domain/clock";
import { upcomingReportCall } from "@/domain/schedule";
import type { AnswerInput, CallSession } from "@/domain/conversation/engine";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import { CamelMark } from "@/components/brand/CamelMark";
import { PhoneFrame, statusClock } from "@/components/visuals/PhoneFrame";
import { scenarioMessageKey, type PickerScenario } from "./labStore";

function subscribeNothing() { return () => {}; }
const voiceAvailable = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
const reducedMotionPreference = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function subscribeReducedMotion(onChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function callerFor(session: CallSession | null, selected: PickerScenario, ws: Workspace, m: ReturnType<typeof useI18n>["m"]) {
  const scenario = session?.scenario ?? selected;
  if (scenario === "report_call") {
    return { name: m.lab.phone.agentName, subtitle: m.lab.phone.simulation + " · " + m.lab.phone.callingWorker(ws.settings.worker.name), naqah: true };
  }
  if (scenario === "worker_inbound" || scenario === "worker_callback") {
    return { name: ws.settings.worker.name, subtitle: ws.settings.worker.phone, naqah: false };
  }
  if (scenario === "owner_inquiry") {
    return { name: ws.settings.owner.name, subtitle: ws.settings.owner.phone, naqah: false };
  }
  return { name: m.lab.phone.agentName, subtitle: m.lab.phone.assistant, naqah: true };
}

function formatDuration(started: number | null, current: number): string {
  const seconds = started === null ? 0 : Math.max(0, Math.floor((current - started) / 1000));
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainder = (seconds % 60).toString().padStart(2, "0");
  return minutes + ":" + remainder;
}

function speakerLabel(speaker: CallSession["turns"][number]["speaker"], m: ReturnType<typeof useI18n>["m"]) {
  if (speaker === "agent") return m.lab.phone.speakerAgent;
  if (speaker === "worker") return m.lab.phone.speakerWorker;
  if (speaker === "owner") return m.lab.phone.speakerOwner;
  return m.lab.phone.speakerSystem;
}

function lineWithTimes(text: string) {
  return text.split(/(\b\d{1,2}:\d{2}\b)/g).map((part, index) =>
    /\b\d{1,2}:\d{2}\b/.test(part) ? <bdi key={index} className="ltr-nums">{part}</bdi> : part,
  );
}

function ChatTurn({
  turn,
  m,
  t,
}: {
  turn: CallSession["turns"][number];
  m: ReturnType<typeof useI18n>["m"];
  t: (value: { ar: string; en: string }) => string;
}) {
  const agent = turn.speaker === "agent" || turn.speaker === "system";
  // Each turn rises into place once (naqah-enter is off under reduced motion).
  return (
    <div data-lab-turn className={cn("naqah-enter max-w-[88%] space-y-1", agent ? "me-auto" : "ms-auto")}>
      <p className={cn("px-1 text-xs font-semibold text-faint", !agent && "text-end")}>
        {speakerLabel(turn.speaker, m)}
      </p>
      <div
        className={cn(
          "rounded-2xl px-3.5 py-2.5 text-[0.93rem] leading-relaxed",
          agent ? "rounded-ss-md bg-[rgba(253,250,243,0.09)] text-espresso" : "rounded-se-md bg-brown text-cream",
        )}
      >
        {lineWithTimes(t(turn.text))}
      </div>
    </div>
  );
}

export function PhoneStage({
  session,
  selected,
  ws,
  timerStarted,
  m,
  locale,
  t,
  blockedReason,
  onStart,
  onAnswer,
  onEnd,
}: {
  session: CallSession | null;
  selected: PickerScenario;
  ws: Workspace;
  timerStarted: number | null;
  m: ReturnType<typeof useI18n>["m"];
  locale: "ar" | "en";
  t: (value: { ar: string; en: string }) => string;
  blockedReason: string | null;
  onStart: () => void;
  onAnswer: (input: AnswerInput) => void;
  onEnd: () => void;
}) {
  const caller = callerFor(session, selected, ws, m);
  const { fmt } = useI18n();
  const [timerNow, setTimerNow] = useState(() => Date.now());
  const [revealed, setRevealed] = useState({ key: timerStarted ?? 0, count: session?.turns.length ?? 0 });
  const revealedCount = timerStarted !== null && revealed.key === timerStarted ? revealed.count : 0;
  const turnCount = session?.turns.length ?? 0;
  const latestSpeaker = session?.turns[turnCount - 1]?.speaker;
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, reducedMotionPreference, () => false);
  const voiceSupported = useSyncExternalStore(subscribeNothing, voiceAvailable, () => false);
  const [speakLines, setSpeakLines] = useState(false);
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState(false);
  const transcriptRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setTimerNow(Date.now()), 1000);
    return () => {
      window.clearInterval(timer);
      window.speechSynthesis?.cancel();
    };
  }, []);

  useEffect(() => {
    const target = turnCount;
    if (!target) return;
    if (timerStarted === null) return;
    if (revealed.key === timerStarted && target <= revealedCount) return;
    const delay = latestSpeaker === "agent" && !reducedMotion ? 600 : 0;
    const key = timerStarted;
    const timer = window.setTimeout(() => setRevealed({ key, count: target }), delay);
    return () => window.clearTimeout(timer);
  }, [turnCount, latestSpeaker, timerStarted, revealed.key, revealedCount, reducedMotion]);

  useEffect(() => {
    transcriptRef.current?.scrollTo({
      top: transcriptRef.current.scrollHeight,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [revealedCount, session?.turns.length, reducedMotion]);

  const spokenTurn = session?.turns[revealedCount - 1];
  useEffect(() => {
    if (!speakLines || !voiceSupported || !spokenTurn) return;
    const utterance = new SpeechSynthesisUtterance(t(spokenTurn.text));
    utterance.lang = locale === "ar" ? "ar-SA" : "en-US";
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    return () => window.speechSynthesis.cancel();
  }, [spokenTurn, speakLines, voiceSupported, locale, t]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.trim()) {
      setInputError(true);
      return;
    }
    setInputError(false);
    onAnswer({ text: input.trim() });
    setInput("");
  }

  const timer = formatDuration(timerStarted, timerNow);
  // The scenario is named once, in the picker; the stage says what is next for this call instead.
  const nextCall = selected === "report_call" && !session ? upcomingReportCall(ws, nowFor(ws)) : null;
  const stageLine = session
    ? m.lab.phone.duration(timer)
    : nextCall
      ? m.lab.phone.nextCall(fmt.dateTime(nextCall, { weekday: "short", day: undefined, month: undefined, hour: "numeric", minute: "2-digit", hour12: true }))
      : m.lab.scenarios[scenarioMessageKey(selected)].detail;
  const conversationActive = Boolean(session && !session.done && session.scenario !== "emergency");
  const inputMode = session?.inputMode ?? "none";
  const typing = Boolean(session && session.turns.length > revealedCount);
  const interactionReady = conversationActive && !typing;
  const showTextInput = interactionReady && (inputMode === "text" || inputMode === "number" || inputMode === "time");

  const clock = statusClock(fmt.time(nowFor(ws, timerNow)));
  const status = conversationActive ? m.lab.phone.calling : session?.done ? m.lab.phone.callEnded : m.lab.phone.callReady;

  // The call screen inside a phone: the caller and timer on top, the transcript, then replies and the call keys.
  return (
    <PhoneFrame time={clock} className="mx-auto w-[min(calc(100%-0.5rem),23rem)]" screenClassName="naqah-dusk naqah-dusk-ui">
      <div className="flex flex-none flex-col items-center px-5 pb-3 text-center">
        <div className="relative flex size-12 items-center justify-center rounded-full bg-[rgba(216,173,108,0.16)]">
          {conversationActive ? <span className="absolute inset-0 animate-pulse-ring rounded-full ring-1 ring-gold/80" aria-hidden /> : null}
          {caller.naqah ? (
            <CamelMark className="relative h-6 w-auto" />
          ) : (
            <span className="relative text-lg font-semibold">{caller.name.slice(0, 1)}</span>
          )}
        </div>
        <p className="sr-only">{m.lab.phone.caller}</p>
        <p className="naqah-name mt-2 text-xl font-semibold leading-tight">{caller.name}</p>
        <p className={cn("naqah-name mt-0.5 text-sm text-muted", !caller.naqah && "ltr-nums")}>{caller.subtitle}</p>
        <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-muted">
          <span className={cn("size-1.5 shrink-0 rounded-full", conversationActive ? "bg-ok" : session?.done ? "bg-faint" : "bg-gold")} aria-hidden />
          <span>{status}</span>
          <span aria-hidden>·</span>
          <span>{stageLine}</span>
        </p>
      </div>

      <div
        ref={transcriptRef}
        aria-live="polite"
        aria-relevant="additions text"
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto border-t border-stone px-3.5 py-4"
      >
        {session ? (
          session.turns.slice(0, revealedCount).map((item, index) => (
            <ChatTurn key={item.at + "-" + index} turn={item} m={m} t={t} />
          ))
        ) : (
          <div className="m-auto max-w-xs py-6 text-center">
            <p className="text-sm leading-relaxed text-muted">{blockedReason ?? m.lab.phone.transcriptHint}</p>
          </div>
        )}
        {typing ? (
          <div role="status" className="me-auto flex items-center gap-2 rounded-full bg-[rgba(253,250,243,0.09)] px-3 py-2 text-xs font-semibold text-muted">
            <span className="flex gap-1" aria-hidden>
              <span className="size-1 rounded-full bg-faint" />
              <span className="size-1 rounded-full bg-faint" />
              <span className="size-1 rounded-full bg-faint" />
            </span>
            {m.lab.phone.typing}
          </div>
        ) : null}
      </div>

      <div className="flex max-h-[55%] flex-none flex-col overflow-y-auto border-t border-stone px-3.5 pb-[8cqw] pt-3">
        {session?.replies.length && interactionReady ? (
          <div className="flex flex-wrap gap-2">
            {session.replies.map((item) => (
              <Button
                key={item.id}
                variant="secondary"
                size="sm"
                className="min-h-11 max-w-full whitespace-normal text-start"
                data-lab-reply
                onClick={() => {
                  setInputError(false);
                  onAnswer({ value: item.value });
                }}
              >
                {t(item.label)}
              </Button>
            ))}
          </div>
        ) : null}

        {showTextInput && session ? (
          <form className="mt-3 flex items-end gap-2" onSubmit={submit}>
            <Field label={m.lab.phone.inputLabel} className="min-w-0 flex-1">
              {(id) => (
                <Input
                  id={id}
                  type={inputMode === "number" ? "number" : inputMode === "time" ? "time" : "text"}
                  inputMode={inputMode === "number" ? "decimal" : undefined}
                  step={inputMode === "number" ? "any" : undefined}
                  value={input}
                  onChange={(event) => {
                    setInput(event.target.value);
                    setInputError(false);
                  }}
                  placeholder={
                    inputMode === "number"
                      ? m.lab.phone.numberPlaceholder
                      : inputMode === "time"
                        ? m.lab.phone.timePlaceholder
                        : m.lab.phone.inputPlaceholder
                  }
                  className={cn((inputMode === "number" || inputMode === "time") && "ltr-nums")}
                  aria-invalid={inputError}
                  aria-describedby={inputError ? "lab-response-error" : undefined}
                />
              )}
            </Field>
            <Button size="md" className="h-12 shrink-0" type="submit">
              {m.lab.phone.send}
            </Button>
          </form>
        ) : null}
        {inputError ? <p id="lab-response-error" role="alert" className="mt-2 text-sm text-[#ff8a7a]">{m.lab.phone.emptyInput}</p> : null}

        {/* The call keys, as on a phone: speaker on one side, the red end key in the middle. */}
        {!session ? (
          <Button onClick={onStart} size="lg" className="mt-1 w-full whitespace-normal" disabled={Boolean(blockedReason)}>
            {selected === "report_call" ? m.lab.phone.startReportCall + " · " + m.lab.phone.simulation : m.lab.phone.start}
          </Button>
        ) : (
          <div className={cn("grid grid-cols-3 items-start", session.replies.length || showTextInput ? "mt-4" : "mt-1")}>
            {voiceSupported ? (
              <button
                type="button"
                aria-pressed={speakLines}
                onClick={() => setSpeakLines((value) => !value)}
                className="flex flex-col items-center gap-1.5 rounded-xl text-[0.6875rem] font-semibold text-muted focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <span
                  className={cn(
                    "grid size-14 place-items-center rounded-full transition-colors",
                    speakLines ? "bg-[#f6eee0] text-[#2a2019]" : "bg-[rgba(253,250,243,0.14)] text-espresso",
                  )}
                >
                  <SpeakerHigh size={24} weight="fill" aria-hidden />
                </span>
                {m.lab.phone.speakLines}
              </button>
            ) : (
              <span />
            )}
            {!session.done && session.scenario !== "emergency" ? (
              <button
                type="button"
                onClick={onEnd}
                className="flex flex-col items-center gap-1.5 rounded-xl text-[0.6875rem] font-semibold text-muted focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <span className="grid size-14 place-items-center rounded-full bg-[#ff3b30] text-white">
                  <PhoneDisconnect size={26} weight="fill" aria-hidden />
                </span>
                {m.lab.phone.end}
              </button>
            ) : session.done && !session.next ? (
              <Button variant="secondary" size="sm" onClick={onEnd} className="self-center">
                {m.lab.phone.cancel}
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </PhoneFrame>
  );
}
