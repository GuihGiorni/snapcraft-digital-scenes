import type { GameEvent, KaiEmotion } from "@/kai/types";
import type { VoiceSettings } from "@/voice/useVoice";

export interface SurvivalStats {
  health: number;
  hunger: number;
  thirst: number;
  survival: number;
}

export type BusMessage =
  | { kind: "say"; text: string; emotion: KaiEmotion }
  | { kind: "event"; event: GameEvent; react: boolean }
  | { kind: "emotion"; emotion: KaiEmotion }
  | { kind: "voice"; settings: VoiceSettings }
  | { kind: "queue"; action: "skip" | "clear" | "pause" | "resume" }
  | { kind: "stats"; stats: SurvivalStats };

const CHANNEL = "dead-days";

/** Same-browser bridge between lab/admin and the overlay. The KAI brain and the game never import each other; they talk through here. */
export function openBus(onMessage?: (m: BusMessage) => void) {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
    return { send: (_m: BusMessage) => {}, close: () => {} };
  }
  const ch = new BroadcastChannel(CHANNEL);
  if (onMessage) ch.onmessage = (e: MessageEvent<BusMessage>) => onMessage(e.data);
  return { send: (m: BusMessage) => ch.postMessage(m), close: () => ch.close() };
}
