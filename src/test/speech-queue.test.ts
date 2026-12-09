import { describe, expect, it } from "vitest";
import type { SpeakOptions, VoiceProvider } from "@/voice/VoiceProvider";
import { SpeechQueue } from "@/voice/speech-queue";

class FakeProvider implements VoiceProvider {
  id = "fake";
  label = "fake";
  spoken: string[] = [];
  private done: (() => void) | null = null;
  isAvailable() { return true; }
  speak(text: string, _o: SpeakOptions) {
    this.spoken.push(text);
    return new Promise<void>((r) => { this.done = r; });
  }
  finish() { const d = this.done; this.done = null; d?.(); }
  cancel() { this.finish(); }
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("SpeechQueue", () => {
  it("plays lines in order, one at a time", async () => {
    const p = new FakeProvider();
    const q = new SpeechQueue(p, { rate: 1, volume: 1, gapMs: 0, maxPending: 5 });
    q.enqueue("um", "idle");
    q.enqueue("dois", "idle");
    await tick();
    expect(p.spoken).toEqual(["um"]);
    p.finish();
    await tick();
    expect(p.spoken).toEqual(["um", "dois"]);
  });
  it("interrupts and clears the queue", async () => {
    const p = new FakeProvider();
    const q = new SpeechQueue(p, { rate: 1, volume: 1, gapMs: 0, maxPending: 5 });
    q.enqueue("um", "idle");
    q.enqueue("dois", "idle");
    await tick();
    q.clear();
    await tick();
    expect(p.spoken).toEqual(["um"]);
    expect(q.getState().pending).toHaveLength(0);
    expect(q.getState().speaking).toBe(false);
  });
  it("drops lines when full", () => {
    const q = new SpeechQueue(new FakeProvider(), { rate: 1, volume: 1, gapMs: 0, maxPending: 1 });
    q.setPaused(true);
    expect(q.enqueue("a", "idle")).toBe(true);
    expect(q.enqueue("b", "idle")).toBe(false);
  });
});
