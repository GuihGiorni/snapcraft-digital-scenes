export interface SpeakOptions {
  rate: number; // 0.5 - 2
  volume: number; // 0 - 1
  onWord?: () => void;
}

/** Any voice engine (browser, external API) implements this. Nothing else depends on a vendor. */
export interface VoiceProvider {
  readonly id: string;
  readonly label: string;
  isAvailable(): boolean;
  speak(text: string, opts: SpeakOptions): Promise<void>;
  cancel(): void;
}

/** Visual fallback: no audio, waits as long as reading would take so the bubble and mouth still play. */
export class SilentProvider implements VoiceProvider {
  readonly id = "silent";
  readonly label = "Sem voz (só texto)";
  private timers: ReturnType<typeof setTimeout>[] = [];
  private resolver: (() => void) | null = null;
  isAvailable() {
    return true;
  }
  speak(text: string, opts: SpeakOptions) {
    return new Promise<void>((resolve) => {
      this.resolver = resolve;
      const words = text.split(/\s+/).filter(Boolean);
      const per = 330 / opts.rate;
      words.forEach((_, i) => this.timers.push(setTimeout(() => opts.onWord?.(), i * per)));
      this.timers.push(setTimeout(() => this.finish(), Math.max(1200, words.length * per)));
    });
  }
  private finish() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    const r = this.resolver;
    this.resolver = null;
    r?.();
  }
  cancel() {
    this.finish();
  }
}
