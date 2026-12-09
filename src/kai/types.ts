import { z } from "zod";

export const EMOTIONS = ["idle", "talking", "happy", "frustrated", "scared", "celebrating"] as const;
export type KaiEmotion = (typeof EMOTIONS)[number];

export const EMOTION_LABELS: Record<KaiEmotion, string> = {
  idle: "Parado",
  talking: "Falando",
  happy: "Feliz",
  frustrated: "Frustrado",
  scared: "Assustado",
  celebrating: "Comemorando",
};

export const GAME_EVENT_TYPES = [
  "found_food",
  "found_water",
  "found_weapon",
  "zombie_near",
  "injured",
  "night_falls",
  "died",
  "new_record",
  "viewer_help",
  "viewer_sabotage",
] as const;
export type GameEventType = (typeof GAME_EVENT_TYPES)[number];

export const EVENT_LABELS: Record<GameEventType, string> = {
  found_food: "Achou comida",
  found_water: "Achou água",
  found_weapon: "Achou uma arma",
  zombie_near: "Zumbi por perto",
  injured: "Ficou ferido",
  night_falls: "A noite chegou",
  died: "Morreu",
  new_record: "Novo recorde",
  viewer_help: "Espectador ajudou",
  viewer_sabotage: "Espectador sabotou",
};

export const gameEventSchema = z.object({
  type: z.enum(GAME_EVENT_TYPES),
  detail: z.string().max(200).optional(),
  viewer: z.string().max(40).optional(),
  at: z.number(),
});
export type GameEvent = z.infer<typeof gameEventSchema>;

export const viewerSchema = z.object({
  name: z.string().min(1).max(40),
  helps: z.number().int().min(0).max(9999),
  sabotages: z.number().int().min(0).max(9999),
});
export type Viewer = z.infer<typeof viewerSchema>;

export const chatMessageSchema = z.object({
  role: z.enum(["user", "kai"]),
  text: z.string().max(600),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const personalitySchema = z.object({
  sarcasm: z.number().int().min(0).max(10),
  drama: z.number().int().min(0).max(10),
  maxChars: z.number().int().min(60).max(280),
});
export type Personality = z.infer<typeof personalitySchema>;

export const DEFAULT_PERSONALITY: Personality = { sarcasm: 7, drama: 6, maxChars: 200 };

export const kaiRequestSchema = z.object({
  mode: z.enum(["reply", "spontaneous", "event"]),
  history: z.array(chatMessageSchema).max(20),
  userMessage: z.string().max(300).optional(),
  speaker: z.string().max(40).optional(),
  event: gameEventSchema.optional(),
  viewers: z.array(viewerSchema).max(10),
  recentEvents: z.array(gameEventSchema).max(10),
  memory: z.array(z.string().max(200)).max(15),
  personality: personalitySchema,
});
export type KaiRequest = z.infer<typeof kaiRequestSchema>;

export type KaiResult =
  | { ok: true; speech: string; emotion: KaiEmotion }
  | { ok: false; error: string };
