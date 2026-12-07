"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { callAudioHash, normalizeCallText, type CallAudioLocale, type CallAudioRole } from "./hash";

export { callAudioHash, normalizeCallText } from "./hash";
export type { CallAudioLocale, CallAudioRole } from "./hash";

export interface CallAudioLine {
  role: CallAudioRole;
  locale: CallAudioLocale;
  text: string;
}

export interface ManifestClip {
  role: CallAudioRole;
  locale: CallAudioLocale;
  text: string;
  src: string;
}

type Catalog = Record<string, ManifestClip>;
let catalog: Promise<Catalog> | null = null;
/** The clip list loads with the first play, so pages that never play don't carry it. */
export function loadCallAudioCatalog(): Promise<Catalog> {
  catalog ??= import("./manifest.json").then((module) => module.default as Catalog);
  return catalog;
}

/** Lookup is metadata-only; the audio file is requested only when a player starts a line. */
export async function lookupCallAudio(role: CallAudioRole, locale: CallAudioLocale, text: string): Promise<ManifestClip | null> {
  return lookupCallAudioIn(await loadCallAudioCatalog(), role, locale, text);
}

export function lookupCallAudioIn(catalog: Record<string, ManifestClip>, role: CallAudioRole, locale: CallAudioLocale, text: string): ManifestClip | null {
  const clip = catalog[callAudioHash(role, locale, text)];
  return clip && clip.text === normalizeCallText(text) && clip.role === role && clip.locale === locale ? clip : null;
}

export function selectCallAudio(line: CallAudioLine, catalog: Catalog):
  | { kind: "clip"; clip: ManifestClip }
  | { kind: "speech" } {
  const clip = lookupCallAudioIn(catalog, line.role, line.locale, line.text);
  return clip ? { kind: "clip", clip } : { kind: "speech" };
}

function waitForAudio(audio: HTMLAudioElement, onCancel: (cancel: () => void) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const clean = () => {
      audio.removeEventListener("ended", ended);
      audio.removeEventListener("error", failed);
      audio.removeEventListener("abort", failed);
    };
    const ended = () => { clean(); resolve(); };
    const failed = () => { clean(); reject(new Error("Audio playback failed")); };
    audio.addEventListener("ended", ended, { once: true });
    audio.addEventListener("error", failed, { once: true });
    audio.addEventListener("abort", failed, { once: true });
    onCancel(() => { audio.pause(); audio.removeAttribute("src"); audio.load(); clean(); resolve(); });
    void audio.play().catch((error: unknown) => { clean(); reject(error); });
  });
}

function speakFallback(line: CallAudioLine, onCancel: (cancel: () => void) => void): Promise<void> {
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) return Promise.resolve();
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(line.text);
    utterance.lang = line.locale === "ar" ? "ar-SA" : "en-US";
    const finish = () => { utterance.onend = null; utterance.onerror = null; resolve(); };
    utterance.onend = finish;
    utterance.onerror = finish;
    onCancel(() => { window.speechSynthesis.cancel(); finish(); });
    window.speechSynthesis.speak(utterance);
  });
}

export interface UseCallVoiceResult {
  playing: boolean;
  /** `onLine` runs as each line starts, so a screen can follow the voice. */
  play: (lines: readonly CallAudioLine[], options?: { onLine?: (index: number) => void }) => Promise<void>;
  stop: () => void;
}

/** Starts only when play() is called by a user action. New play() calls cancel the prior queue. */
export function useCallVoice(): UseCallVoiceResult {
  const [playing, setPlaying] = useState(false);
  const activeAudio = useRef<HTMLAudioElement | null>(null);
  const pendingCancel = useRef<(() => void) | null>(null);
  const generation = useRef(0);

  const stop = useCallback(() => {
    generation.current += 1;
    pendingCancel.current?.();
    pendingCancel.current = null;
    activeAudio.current?.pause();
    activeAudio.current = null;
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    setPlaying(false);
  }, []);

  // Leaving the page ends the call's voice.
  useEffect(() => stop, [stop]);

  const play = useCallback(async (lines: readonly CallAudioLine[], options?: { onLine?: (index: number) => void }) => {
    stop();
    const run = generation.current;
    if (typeof window === "undefined") return;
    setPlaying(true);
    try {
      const clips = await loadCallAudioCatalog();
      for (const [index, line] of lines.entries()) {
        if (generation.current !== run) return;
        options?.onLine?.(index);
        const selection = selectCallAudio(line, clips);
        if (selection.kind === "clip") {
          const audio = new Audio(selection.clip.src);
          activeAudio.current = audio;
          try {
            await waitForAudio(audio, (cancel) => { pendingCancel.current = cancel; });
          } catch {
            if (generation.current !== run) return;
            await speakFallback(line, (cancel) => { pendingCancel.current = cancel; });
          }
        } else {
          await speakFallback(line, (cancel) => { pendingCancel.current = cancel; });
        }
        pendingCancel.current = null;
        activeAudio.current = null;
      }
    } finally {
      if (generation.current === run) {
        pendingCancel.current = null;
        activeAudio.current = null;
        setPlaying(false);
      }
    }
  }, [stop]);

  return { playing, play, stop };
}
