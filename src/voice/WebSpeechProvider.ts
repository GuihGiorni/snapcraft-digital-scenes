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
      const done = () => {
        clearTimeout(timeout);
        if (this.resolver === done) this.resolver = null;
        resolve();
      };
      const timeout = setTimeout(() => {
        if (this.resolver === done) window.speechSynthesis.cancel();
        done();
      }, 30000);
      this.resolver = done;
      u.onboundary = () => opts.onWord?.();
      u.onend = done;
      u.onerror = done;
      try { window.speechSynthesis.speak(u); } catch { done(); }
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
