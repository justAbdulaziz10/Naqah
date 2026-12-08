"use client";

import { DotsNine, MicrophoneSlash, PhoneDisconnect, Plus, SpeakerHigh, VideoCamera, X } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import type { Workspace } from "@/domain";
import { nowFor } from "@/domain/clock";
import { upcomingReportCall } from "@/domain/schedule";
import { reportCallRuns } from "@/domain/reportCalls";
import type { AnswerInput, CallSession } from "@/domain/conversation/engine";
import { useI18n } from "@/i18n/client";
import { useCallVoice } from "@/lib/callAudio";
import { cn } from "@/lib/cn";
import { CallKey } from "@/components/visuals/CallKey";
import { PhoneFrame, statusClock } from "@/components/visuals/PhoneFrame";
import { IncomingKeys } from "./LabCallPreview";
import { scenarioMessageKey, useLabCall, type PickerScenario } from "./labStore";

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
  // A live caption: who spoke, then what was said. Each line rises into place once (naqah-enter is off under reduced motion).
  return (
    <p data-lab-turn className="naqah-enter text-[0.93rem] leading-relaxed text-espresso">
      <span className={cn("font-semibold", agent ? "text-gold" : "text-white")}>{speakerLabel(turn.speaker, m)}</span>{" "}
      {lineWithTimes(t(turn.text))}
    </p>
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
  const speakLines = useLabCall((state) => state.speak);
  const setSpeakLines = useCallback((speak: boolean) => useLabCall.getState().patch({ speak }), []);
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

  // New lines are heard in order as they appear: NAQAH in the voice it calls with, the worker in his own.
  // Status lines from the simulation are not spoken. Switching the speaker on starts from the latest line.
  const { play: playVoice, stop: stopVoice } = useCallVoice();
  const spokenUpTo = useRef({ call: timerStarted, count: 0 });
  useEffect(() => {
    if (!speakLines || !voiceSupported || !session) return;
    if (spokenUpTo.current.call !== timerStarted) spokenUpTo.current = { call: timerStarted, count: 0 };
    const from = Math.min(spokenUpTo.current.count, revealedCount);
    spokenUpTo.current.count = revealedCount;
    const lines = session.turns
      .slice(from, revealedCount)
      .filter((turn) => turn.speaker !== "system")
      .map((turn) => ({ role: turn.speaker === "agent" ? ("naqah" as const) : ("ahmed" as const), locale, text: t(turn.text) }));
    if (lines.length) void playVoice(lines);
  }, [session, timerStarted, revealedCount, speakLines, voiceSupported, locale, t, playVoice]);
  useEffect(() => {
    if (!speakLines) stopVoice();
  }, [speakLines, stopVoice]);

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
  const reportRun = session?.scenario === "report_call"
    ? reportCallRuns(ws).find((run) => run.id === session.data.reportCallId)
    : null;
  const connected = conversationActive && (session?.scenario !== "report_call" || reportRun?.state === "answered");
  const inputMode = session?.inputMode ?? "none";
  const typing = Boolean(session && session.turns.length > revealedCount);
  const interactionReady = conversationActive && !typing;
  const showTextInput = interactionReady && (inputMode === "text" || inputMode === "number" || inputMode === "time");

  const clock = statusClock(fmt.time(nowFor(ws, timerNow)));
  const status = connected ? m.lab.phone.connected : conversationActive ? m.lab.phone.calling : session?.done ? m.lab.phone.callEnded : m.lab.phone.callReady;

  const keys = m.lab.phone.keys;
  const active = Boolean(session && !session.done && session.scenario !== "emergency");
  const startLabel = selected === "report_call" ? m.lab.phone.startReportCall + " · " + m.lab.phone.simulation : m.lab.phone.start;

  // A phone call screen: the caller and timer on top, live captions, the reply sheet (the simulator's
  // controls), then the call keys. Before the call starts it is the incoming-call screen.
  return (
    <PhoneFrame time={clock} className="mx-auto w-[min(calc(100%-0.5rem),23rem)]" screenClassName="naqah-dusk naqah-dusk-ui">
      <div className="flex flex-none flex-col items-center px-5 pb-3 pt-1 text-center">
        <p className="sr-only">{m.lab.phone.caller}</p>
        <p className="naqah-name text-2xl font-semibold leading-tight text-white">{caller.name}</p>
        <p className={cn("naqah-name mt-0.5 text-sm text-muted", !caller.naqah && "ltr-nums")}>{caller.subtitle}</p>
        <p className="mt-1 inline-flex flex-wrap items-center justify-center gap-x-1.5 text-xs text-muted">
          <span className={cn("size-1.5 shrink-0 rounded-full", connected ? "bg-ok" : session?.done ? "bg-faint" : "bg-gold")} aria-hidden />
          <span>{status}</span>
          <span aria-hidden>·</span>
          <span>{stageLine}</span>
        </p>
      </div>

      <div
        ref={transcriptRef}
        aria-live="polite"
        aria-relevant="additions text"
        className="pf-captions mx-3 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3.5 py-3"
      >
        {session ? (
          session.turns.slice(0, revealedCount).map((item, index) => (
            <ChatTurn key={item.at + "-" + index} turn={item} m={m} t={t} />
          ))
        ) : (
          <p className="m-auto max-w-xs py-4 text-center text-sm leading-relaxed text-muted">{blockedReason ?? m.lab.phone.transcriptHint}</p>
        )}
        {typing ? (
          <div role="status" className="flex items-center gap-2 text-xs font-semibold text-muted">
            <span className="flex gap-1" aria-hidden>
              <span className="size-1 rounded-full bg-faint" />
              <span className="size-1 rounded-full bg-faint" />
              <span className="size-1 rounded-full bg-faint" />
            </span>
            {m.lab.phone.typing}
          </div>
        ) : null}
      </div>

      {/* The reply sheet: where the keypad would open, the simulator offers the answer to give. */}
      {(session?.replies.length && interactionReady) || showTextInput || inputError ? (
        <div data-lab-replies className="mx-3 mt-2 max-h-[42%] flex-none overflow-y-auto rounded-[5cqw] bg-[rgba(255,255,255,0.1)] p-3">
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
            <form className={cn("flex items-end gap-2", session.replies.length ? "mt-3" : "")} onSubmit={submit}>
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
        </div>
      ) : null}

      <div className="flex-none px-4 pb-[9cqw] pt-4">
        {!session ? (
          <IncomingKeys m={m} acceptLabel={startLabel} onAccept={onStart} disabled={Boolean(blockedReason)} />
        ) : (
          // The keys a call has, in the phone's order; the grid follows the page direction. Only the
          // speaker (read the lines aloud) and the end key act here, so the others are dimmed.
          <div className="pf-keys">
            {voiceSupported ? (
              <CallKey
                icon={<SpeakerHigh weight="fill" />}
                label={m.lab.phone.speakLines}
                tone={speakLines ? "on" : "plain"}
                aria-pressed={speakLines}
                onClick={() => {
                  // Switching on starts from the line on screen; later lines follow in order.
                  if (!speakLines) spokenUpTo.current = { call: timerStarted, count: Math.max(revealedCount - 1, 0) };
                  setSpeakLines(!speakLines);
                }}
              />
            ) : (
              <CallKey icon={<SpeakerHigh weight="fill" />} label={m.lab.phone.speakLines} dim />
            )}
            <CallKey icon={<VideoCamera weight="fill" />} label={keys.video} dim />
            <CallKey icon={<MicrophoneSlash weight="fill" />} label={keys.mute} dim />
            <CallKey icon={<Plus weight="bold" />} label={keys.add} dim />
            {active ? (
              <CallKey icon={<PhoneDisconnect weight="fill" />} label={m.lab.phone.end} tone="end" onClick={onEnd} />
            ) : session.done && !session.next ? (
              <CallKey icon={<X weight="bold" />} label={m.lab.phone.cancel} onClick={onEnd} />
            ) : (
              <CallKey icon={<PhoneDisconnect weight="fill" />} label={m.lab.phone.end} tone="end" dim />
            )}
            <CallKey icon={<DotsNine weight="bold" />} label={keys.keypad} dim />
          </div>
        )}
      </div>
    </PhoneFrame>
  );
}
