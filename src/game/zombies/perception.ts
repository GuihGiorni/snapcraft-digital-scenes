import type { GameMap } from "../world/maps";
import { isBlocked } from "../world/maps";
import type { Weather } from "../world/weather";
import type { ZombieStats } from "./config";

const TS = 16;
export interface SightEnv { darkness: number; weather: Weather }

/** Sight distance in px after night and weather. */
export function sightRange(stats: ZombieStats, env: SightEnv): number {
  let r = stats.sight * TS * (1 - 0.45 * Math.min(1, Math.max(0, env.darkness)));
  if (env.weather === "neblina") r *= 0.5;
  else if (env.weather === "tempestade") r *= 0.75;
  else if (env.weather === "chuva") r *= 0.9;
  return r;
}

/** True when no blocking tile sits between the two points (start and end tiles ignored). */
export function lineOfSight(m: GameMap, x0: number, y0: number, x1: number, y1: number): boolean {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.ceil(d / 4);
  const st = `${Math.floor(x0 / TS)},${Math.floor(y0 / TS)}`, en = `${Math.floor(x1 / TS)},${Math.floor(y1 / TS)}`;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tx = Math.floor((x0 + (x1 - x0) * t) / TS), ty = Math.floor((y0 + (y1 - y0) * t) / TS);
    const k = `${tx},${ty}`;
    if (k === st || k === en) continue;
    if (isBlocked(m, tx, ty)) return false;
  }
  return true;
}

function angleDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/** Vision cone + distance + obstacles. Very close targets are sensed in any direction. */
export function canSee(m: GameMap, z: { x: number; y: number; facing: number }, stats: ZombieStats, target: { x: number; y: number }, env: SightEnv): boolean {
  const d = Math.hypot(target.x - z.x, target.y - z.y);
  if (d > sightRange(stats, env)) return false;
  if (d > TS * 1.5 && angleDiff(Math.atan2(target.y - z.y, target.x - z.x), z.facing) > (stats.fov * Math.PI) / 360) return false;
  return lineOfSight(m, z.x, z.y, target.x, target.y);
}
