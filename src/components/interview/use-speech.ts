"use client";

import { useEffect, useRef } from "react";

/**
 * Thin wrappers over the browser's own speech: `speechSynthesis` for the
 * interviewer's voice and `SpeechRecognition` for the answer. Both are
 * optional: callers check support first and fall back to captions and
 * typing. No audio ever leaves the browser through DevPulse.
 */

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function speechSupport(): { speak: boolean; listen: boolean } {
  if (typeof window === "undefined") return { speak: false, listen: false };
  return { speak: Boolean(window.speechSynthesis) && typeof SpeechSynthesisUtterance === "function", listen: recognitionConstructor() !== null && Boolean(navigator.mediaDevices?.getUserMedia) };
}

/** Speaks `text`; resolves when it's done (or after a generous timeout, since some browsers never fire `end`). */
export function speak(text: string, { onWord, signal }: { onWord?: (charIndex: number) => void; signal?: AbortSignal } = {}): Promise<void> {
  return new Promise((resolve) => {
    if (!speechSupport().speak || signal?.aborted) return resolve();
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    utterance.pitch = 1;
    const voices = synth.getVoices().filter((voice) => voice.lang.startsWith("en"));
    utterance.voice = voices.find((voice) => /natural|neural|google us|samantha|aria|jenny/i.test(voice.name)) ?? voices[0] ?? null;
    let settled = false;
    const abort = () => {
      stopSpeaking();
      finish();
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      utterance.onboundary = null;
      utterance.onend = null;
      utterance.onerror = null;
      resolve();
    };
    const timer = setTimeout(finish, 2_000 + text.split(/\s+/).length * 600);
    utterance.onboundary = (event) => onWord?.(event.charIndex);
    utterance.onend = finish;
    utterance.onerror = finish;
    signal?.addEventListener("abort", abort, { once: true });
    try {
      synth.speak(utterance);
    } catch {
      finish();
    }
  });
}

export function stopSpeaking(): void {
  try {
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  } catch {
    // A disconnected speech service can throw while the dialog is closing.
  }
}

export interface Listener {
  stop(): void;
}

/**
 * Listens until `stop()`. Chrome ends recognition on its own after a pause,
 * so it restarts while we're still listening. `onText` gets the final text
 * so far plus the current interim guess.
 */
export function listen({ onText, onError }: { onText: (final: string, interim: string) => void; onError: (error: string) => void }): Listener | null {
  const Constructor = recognitionConstructor();
  if (!Constructor) return null;
  let active = true;
  let finalText = "";
  let recognition: Recognition | null = null;

  const begin = () => {
    recognition = new Constructor();
    recognition.lang = "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let interim = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) finalText = `${finalText} ${result[0].transcript}`.trim();
        else interim += result[0].transcript;
      }
      onText(finalText, interim.trim());
    };
    recognition.onerror = (event) => {
      // "no-speech" and "aborted" are normal pauses; anything else ends listening.
      if (event.error === "no-speech" || event.error === "aborted") return;
      active = false;
      onError(event.error);
    };
    recognition.onend = () => {
      if (active) {
        try {
          begin();
        } catch {
          active = false;
        }
      }
    };
    recognition.start();
  };

  try {
    begin();
  } catch {
    return null;
  }
  return {
    stop() {
      active = false;
      try {
        recognition?.stop();
      } catch {
        // Already stopped.
      }
    },
  };
}

/**
 * The microphone's loudness (0–1), written into `target` every frame
 * without re-rendering. Returns nothing; the stream stops when `active`
 * turns false or the component unmounts.
 */
export function useMicLevel(active: boolean, target: React.RefObject<number>, onUnavailable?: () => void): void {
  const unavailable = useRef(onUnavailable);
  unavailable.current = onUnavailable;

  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    let frame = 0;
    let cancelled = false;

    navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then((media) => {
        if (cancelled) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        context.createMediaStreamSource(media).connect(analyser);
        const samples = new Uint8Array(analyser.fftSize);
        const tick = () => {
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
          const rms = Math.sqrt(sum / samples.length);
          target.current = Math.min(1, Math.max(target.current * 0.85, rms * 4.5));
          frame = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => unavailable.current?.());

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      void context?.close();
      target.current = 0;
    };
  }, [active, target]);
}
