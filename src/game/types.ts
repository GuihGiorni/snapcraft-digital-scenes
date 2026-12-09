import { z } from "zod";
import { WEATHERS } from "./world/weather";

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
});
export type GameSnapshot = z.infer<typeof gameSnapshotSchema>;

export const gameCommandSchema = z.discriminatedUnion("cmd", [
  z.object({ cmd: z.literal("reset") }),
  z.object({ cmd: z.literal("next_phase") }),
  z.object({ cmd: z.literal("weather"), weather: z.enum(WEATHERS) }),
  z.object({ cmd: z.literal("colliders"), on: z.boolean() }),
  z.object({ cmd: z.literal("info"), on: z.boolean() }),
]);
export type GameCommand = z.infer<typeof gameCommandSchema>;
