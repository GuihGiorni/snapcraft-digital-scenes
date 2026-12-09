import type { SpeakOptions, VoiceProvider } from "./VoiceProvider";

export class WebSpeechProvider implements VoiceProvider {
  readonly id = "web-speech";
  readonly label = "Voz do navegador";
  voiceName: string | null = null;
  private resolver: (() => void) | null = null;

  isAvailable() {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  listVoices(): SpeechSynthesisVoice[] {
    if (!this.isAvailable()) return [];
    return window.speechSynthesis.getVoices();
  }

  ptVoices(): SpeechSynthesisVoice[] {
    return this.listVoices().filter((v) => v.lang.toLowerCase().startsWith("pt"));
  }

  private pickVoice(): SpeechSynthesisVoice | undefined {
    const all = this.listVoices();
    return (
      all.find((v) => v.name === this.voiceName) ??
      all.find((v) => v.lang.toLowerCase() === "pt-br") ??
      all.find((v) => v.lang.toLowerCase().startsWith("pt"))
    );
  }

  speak(text: string, opts: SpeakOptions) {
    return new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const voice = this.pickVoice();
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? "pt-BR";
      u.rate = opts.rate;
      u.volume = opts.volume;
      this.resolver = resolve;
      const done = () => {
        if (this.resolver === resolve) this.resolver = null;
        resolve();
      };
      u.onboundary = () => opts.onWord?.();
      u.onend = done;
      u.onerror = done;
      window.speechSynthesis.speak(u);
    });
  }

  cancel() {
    if (!this.isAvailable()) return;
    window.speechSynthesis.cancel();
    const r = this.resolver;
    this.resolver = null;
    r?.();
  }
}
