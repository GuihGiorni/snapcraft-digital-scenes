import { z } from "zod";
import { gameCommandSchema, gameSnapshotSchema, worldEventSchema } from "@/game/types";
import { EMOTIONS, gameEventSchema, viewerSchema } from "@/kai/types";

/** Single channel name shared by every screen. */
export const CHANNEL = "dead-days-kai";
const STORAGE_KEY = "dead-days-kai-bus";
export const PEER_TIMEOUT_MS = 6000;
const HEARTBEAT_MS = 2000;

export const statsSchema = z.object({
  health: z.number().min(0).max(100),
  hunger: z.number().min(0).max(100),
  thirst: z.number().min(0).max(100),
  survival: z.number().min(0).max(100),
});
export type SurvivalStats = z.infer<typeof statsSchema>;

const emotion = z.enum(EMOTIONS);
const voiceSettingsSchema = z.object({
  enabled: z.boolean(),
  rate: z.number().min(0.5).max(2),
  volume: z.number().min(0).max(1),
  gapMs: z.number().min(0).max(10000),
  voiceName: z.string().max(200).nullable(),
});

export const ROLES = ["lab", "admin", "overlay"] as const;
export type BusRole = (typeof ROLES)[number];

const payloads = {
  KAI_SPEECH: z.object({ text: z.string().min(1).max(600), emotion }),
  KAI_EMOTION: z.object({ emotion }),
  GAME_EVENT: z.object({ event: gameEventSchema, react: z.boolean() }),
  SPECTATOR_EVENT: z.object({ event: gameEventSchema, react: z.boolean(), viewers: z.array(viewerSchema).max(10).optional() }),
  STATUS_UPDATE: z.object({ stats: statsSchema }),
  VOICE_EVENT: z.discriminatedUnion("action", [
    z.object({ action: z.literal("settings"), settings: voiceSettingsSchema }),
    z.object({ action: z.enum(["skip", "clear", "pause", "resume"]) }),
    z.object({ action: z.literal("speaking"), speaking: z.boolean() }),
  ]),
  STATE_REQUEST: z.object({}),
  STATE_SNAPSHOT: z.object({
    lastLine: z.string().max(600).nullable().optional(),
    emotion: emotion.optional(),
    events: z.array(gameEventSchema).max(10).optional(),
    viewers: z.array(viewerSchema).max(10).optional(),
    stats: statsSchema.optional(),
  }),
  HEARTBEAT: z.object({}),
  GAME_SNAPSHOT: z.object({ snapshot: gameSnapshotSchema }),
  GAME_COMMAND: z.object({ command: gameCommandSchema }),
  WORLD_EVENT: z.object({ event: worldEventSchema }),
} as const;

export type BusType = keyof typeof payloads;
export type Payload<T extends BusType> = z.infer<(typeof payloads)[T]>;

const source = z.object({ role: z.enum(ROLES), tab: z.string().max(40) });
export const envelopeSchema = z.discriminatedUnion(
  "type",
  (Object.keys(payloads) as BusType[]).map((t) =>
    z.object({ id: z.string().max(60), type: z.literal(t), ts: z.number(), source, payload: payloads[t] }),
  ) as unknown as [z.ZodObject<z.ZodRawShape>, ...z.ZodObject<z.ZodRawShape>[]],
);

export type BusEnvelope = {
  [T in BusType]: { id: string; type: T; ts: number; source: { role: BusRole; tab: string }; payload: Payload<T> };
}[BusType];

export function parseEnvelope(raw: unknown): BusEnvelope | null {
  const r = envelopeSchema.safeParse(raw);
  return r.success ? (r.data as unknown as BusEnvelope) : null;
}

export type BusStatus = "connected" | "waiting" | "error";

/** Pure: computes the indicator from the last time each peer was heard. */
export function computeStatus(peers: Map<string, { role: BusRole; seen: number }>, now: number, failed: boolean): BusStatus {
  if (failed) return "error";
  for (const p of peers.values()) if (now - p.seen < PEER_TIMEOUT_MS) return "connected";
  return "waiting";
}

export interface LogEntry { dir: "out" | "in" | "err"; type: string; at: number; note?: string }

type Listener = (m: BusEnvelope) => void;

/** One hub per page, never closed by components (avoids posting on a closed channel after a remount). */
class Hub {
  readonly tab = Math.random().toString(36).slice(2, 10);
  role: BusRole = "lab";
  private ch: BroadcastChannel | null = null;
  private transport: "broadcast" | "storage" | "none" = "none";
  private listeners = new Set<Listener>();
  private changeListeners = new Set<() => void>();
  peers = new Map<string, { role: BusRole; seen: number }>();
  failed = false;
  log: LogEntry[] = [];
  private seq = 0;

  constructor() {
    if (typeof window === "undefined") return;
    try {
      if ("BroadcastChannel" in window) {
        this.ch = new BroadcastChannel(CHANNEL);
        this.ch.onmessage = (e: MessageEvent) => this.receive(e.data);
        this.ch.onmessageerror = () => this.fail("mensagem ilegível");
        this.transport = "broadcast";
      } else {
        (window as Window).addEventListener("storage", (e: StorageEvent) => {
          if (e.key === STORAGE_KEY && e.newValue) {
            try { this.receive(JSON.parse(e.newValue)); } catch { this.fail("mensagem ilegível"); }
          }
        });
        this.transport = "storage";
      }
    } catch {
      this.fail("canal indisponível");
    }
    setInterval(() => {
      this.send("HEARTBEAT", {}, true);
      this.emitChange();
    }, HEARTBEAT_MS);
  }

  get transportName() { return this.transport; }

  private push(e: LogEntry) {
    this.log = [...this.log, e].slice(-30);
  }
  private fail(note: string) {
    this.failed = true;
    this.push({ dir: "err", type: "ERRO", at: Date.now(), note });
    console.error("[dead-days bus] erro:", note);
    this.emitChange();
  }
  private emitChange() { this.changeListeners.forEach((l) => l()); }

  private receive(raw: unknown) {
    const m = parseEnvelope(raw);
    if (!m) {
      this.fail("mensagem inválida recebida");
      return;
    }
    if (m.source.tab === this.tab) return;
    this.failed = false;
    this.peers.set(m.source.tab, { role: m.source.role, seen: Date.now() });
    if (m.type !== "HEARTBEAT") {
      this.push({ dir: "in", type: m.type, at: Date.now(), note: m.source.role });
      console.debug("[dead-days bus] ←", m.type, "de", m.source.role, m.payload);
    }
    this.listeners.forEach((l) => l(m));
    this.emitChange();
  }

  send<T extends BusType>(type: T, payload: Payload<T>, quiet = false) {
    if (this.transport === "none") return;
    const env = { id: `${this.tab}-${++this.seq}`, type, ts: Date.now(), source: { role: this.role, tab: this.tab }, payload };
    if (!envelopeSchema.safeParse(env).success) {
      this.fail(`mensagem ${type} inválida não enviada`);
      return;
    }
    try {
      if (this.ch) this.ch.postMessage(env);
      else localStorage.setItem(STORAGE_KEY, JSON.stringify(env));
      if (!quiet) {
        this.push({ dir: "out", type, at: Date.now() });
        console.debug("[dead-days bus] →", type, payload);
        this.emitChange();
      }
    } catch (err) {
      this.fail(`falha ao enviar ${type}: ${err instanceof Error ? err.message : "desconhecida"}`);
    }
  }

  subscribe(l: Listener) { this.listeners.add(l); return () => { this.listeners.delete(l); }; }
  onChange(l: () => void) { this.changeListeners.add(l); return () => { this.changeListeners.delete(l); }; }
}

let hub: Hub | null = null;
export function getHub(): Hub | null {
  if (typeof window === "undefined") return null;
  hub ??= new Hub();
  return hub;
}
