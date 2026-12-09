import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KaiEmotion } from "@/kai/types";
import { SilentProvider } from "./VoiceProvider";
import { WebSpeechProvider } from "./WebSpeechProvider";
import { SpeechQueue, type QueueState } from "./speech-queue";

export interface VoiceSettings {
  enabled: boolean;
  rate: number;
  volume: number;
  gapMs: number;
  voiceName: string | null;
}

export const DEFAULT_VOICE: VoiceSettings = { enabled: true, rate: 1.05, volume: 0.9, gapMs: 600, voiceName: null };

/** Owns the speech queue, mouth level and speaking state for one screen. */
export function useVoice(settings: VoiceSettings) {
  const web = useMemo(() => new WebSpeechProvider(), []);
  const silent = useMemo(() => new SilentProvider(), []);
  const queueRef = useRef<SpeechQueue | null>(null);
  if (!queueRef.current) {
    queueRef.current = new SpeechQueue(silent, { rate: 1, volume: 1, gapMs: 600, maxPending: 6 });
  }
  const queue = queueRef.current;
  const [state, setState] = useState<QueueState>(queue.getState());
  const [mouth, setMouth] = useState(0);
  const [supported, setSupported] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    const ok = web.isAvailable();
    setSupported(ok);
    if (!ok) return;
    const load = () => setVoices(web.listVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, [web]);

  useEffect(() => {
    web.voiceName = settings.voiceName;
    queue.provider = settings.enabled && supported ? web : silent;
    queue.settings = { ...queue.settings, rate: settings.rate, volume: settings.volume, gapMs: settings.gapMs };
  }, [settings, supported, web, silent, queue]);

  useEffect(() => queue.subscribe(setState), [queue]);

  // Mouth: pulse open on each word, flutter while speaking, close when silent.
  useEffect(() => {
    queue.onWord = () => setMouth(1);
    if (!state.speaking) {
      setMouth(0);
      return;
    }
    const id = setInterval(() => setMouth((m) => (m > 0.35 ? m * 0.45 : 0.25 + Math.random() * 0.6)), 110);
    return () => clearInterval(id);
  }, [state.speaking, queue]);

  useEffect(() => () => queue.clear(), [queue]);

  const say = useCallback((text: string, emotion: KaiEmotion) => queue.enqueue(text, emotion), [queue]);

  return {
    state,
    mouth,
    supported,
    voices,
    ptVoices: voices.filter((v) => v.lang.toLowerCase().startsWith("pt")),
    usingRealVoice: settings.enabled && supported,
    say,
    skip: () => queue.skip(),
    clear: () => queue.clear(),
    setPaused: (p: boolean) => queue.setPaused(p),
  };
}
