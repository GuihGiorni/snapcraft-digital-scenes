import { z } from "zod";
import { WEATHERS } from "./world/weather";
import { ZOMBIE_KINDS } from "./zombies/config";

export const MAP_KEYS = ["cidade", "casa", "mercado"] as const;
export const DAY_PHASES = ["manha", "tarde", "anoitecer", "noite"] as const;

/** Structured state the game publishes for the overlay, the lab and future Survivor AI. */
export const gameSnapshotSchema = z.object({
  position: z.object({ x: z.number(), y: z.number(), tileX: z.number().int(), tileY: z.number().int() }),
  map: z.enum(MAP_KEYS),
  location: z.string().max(60),
  indoor: z.boolean(),
  clock: z.object({ minutes: z.number(), time: z.string().max(5), day: z.number().int(), phase: z.enum(DAY_PHASES) }),
  weather: z.enum(WEATHERS),
  moving: z.boolean(),
  facing: z.enum(["up", "down", "left", "right"]),
  scene: z.object({ mapWidth: z.number().int(), mapHeight: z.number().int(), fps: z.number(), colliders: z.boolean() }),
  combat: z.object({
    health: z.number().min(0).max(100),
    maxHealth: z.number().min(1).max(100),
    zombies: z.number().int().min(0).max(99),
    chasing: z.number().int().min(0).max(99),
    ai: z.boolean(),
    fov: z.boolean(),
    paths: z.boolean(),
    pathsComputed: z.number().int().min(0),
  }),
});
export type GameSnapshot = z.infer<typeof gameSnapshotSchema>;

export const gameCommandSchema = z.discriminatedUnion("cmd", [
  z.object({ cmd: z.literal("reset") }),
  z.object({ cmd: z.literal("next_phase") }),
  z.object({ cmd: z.literal("weather"), weather: z.enum(WEATHERS) }),
  z.object({ cmd: z.literal("colliders"), on: z.boolean() }),
  z.object({ cmd: z.literal("info"), on: z.boolean() }),
  z.object({ cmd: z.literal("spawn_zombie"), kind: z.enum(ZOMBIE_KINDS) }),
  z.object({ cmd: z.literal("horde") }),
  z.object({ cmd: z.literal("clear_zombies") }),
  z.object({ cmd: z.literal("zombie_ai"), on: z.boolean() }),
  z.object({ cmd: z.literal("show_fov"), on: z.boolean() }),
  z.object({ cmd: z.literal("show_paths"), on: z.boolean() }),
  z.object({ cmd: z.literal("kai_attack") }),
  z.object({ cmd: z.literal("noise") }),
]);
export type GameCommand = z.infer<typeof gameCommandSchema>;

/** Structured world happenings, ready for the conversational brain in a later phase. */
export const WORLD_EVENT_TYPES = ["zombie_detected", "kai_chased", "kai_damaged", "kai_escaped", "zombie_killed", "horde_near", "kai_down"] as const;
export type WorldEventType = (typeof WORLD_EVENT_TYPES)[number];
export const WORLD_EVENT_LABELS: Record<WorldEventType, string> = {
  zombie_detected: "Zumbi detectou o KAI",
  kai_chased: "KAI está sendo perseguido",
  kai_damaged: "KAI recebeu dano",
  kai_escaped: "KAI escapou",
  zombie_killed: "KAI eliminou um zumbi",
  horde_near: "Uma horda se aproximou",
  kai_down: "KAI caiu (integridade zerada)",
};
export const worldEventSchema = z.object({
  type: z.enum(WORLD_EVENT_TYPES),
  at: z.number(),
  location: z.string().max(60),
  zombie: z.enum(ZOMBIE_KINDS).optional(),
  count: z.number().int().min(0).max(99).optional(),
  damage: z.number().min(0).max(100).optional(),
  health: z.number().min(0).max(100).optional(),
});
export type WorldEvent = z.infer<typeof worldEventSchema>;
