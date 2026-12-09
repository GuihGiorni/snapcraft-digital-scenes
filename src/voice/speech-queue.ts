import type { KaiEmotion } from "@/kai/types";
import type { VoiceProvider } from "./VoiceProvider";

export interface SpeechItem {
  id: string;
  text: string;
  emotion: KaiEmotion;
}

export interface QueueState {
  current: SpeechItem | null;
  pending: SpeechItem[];
  speaking: boolean;
  paused: boolean;
}

export interface QueueSettings {
  rate: number;
  volume: number;
  /** Minimum pause between two lines, in ms (speech frequency control). */
  gapMs: number;
  maxPending: number;
}

/** Plays lines one at a time through any VoiceProvider. */
export class SpeechQueue {
  private state: QueueState = { current: null, pending: [], speaking: false, paused: false };
  private listeners = new Set<(s: QueueState) => void>();
  private running = false;
  private seq = 0;
  onWord: (() => void) | null = null;

  constructor(
    public provider: VoiceProvider,
    public settings: QueueSettings,
  ) {}

  subscribe(fn: (s: QueueState) => void) {
    this.listeners.add(fn);
    fn(this.state);
    return () => {
      this.listeners.delete(fn);
    };
  }

  getState() {
    return this.state;
  }

  private set(patch: Partial<QueueState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l(this.state));
  }

  /** Returns false when the queue is full and the line was dropped. */
  enqueue(text: string, emotion: KaiEmotion): boolean {
    if (this.state.pending.length >= this.settings.maxPending) return false;
    this.seq += 1;
    this.set({ pending: [...this.state.pending, { id: `s${this.seq}`, text, emotion }] });
    void this.pump();
    return true;
  }

  skip() {
    this.provider.cancel();
  }

  clear() {
    this.set({ pending: [] });
    this.provider.cancel();
  }

  setPaused(paused: boolean) {
    this.set({ paused });
    if (!paused) void this.pump();
  }

  private async pump() {
    if (this.running) return;
    this.running = true;
    try {
      while (!this.state.paused && this.state.pending.length > 0) {
        const [next, ...rest] = this.state.pending;
        if (!next) break;
        this.set({ current: next, pending: rest, speaking: true });
        await this.provider.speak(next.text, {
          rate: this.settings.rate,
          volume: this.settings.volume,
          onWord: () => this.onWord?.(),
        });
        this.set({ speaking: false });
        if (this.state.pending.length > 0 && this.settings.gapMs > 0) {
          await new Promise((r) => setTimeout(r, this.settings.gapMs));
        }
      }
    } finally {
      this.running = false;
      this.set({ speaking: false });
    }
  }
}
