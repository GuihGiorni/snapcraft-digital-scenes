import { describe, expect, it } from "vitest";
import { buildCity, isBlocked, type GameMap } from "@/game/world/maps";
import { newBrain, think, type Sense } from "@/game/zombies/brain";
import { MAX_ACTIVE_ZOMBIES, spawnAllowance, ZOMBIE_STATS } from "@/game/zombies/config";
import { hearingFactor, NoiseSystem } from "@/game/zombies/noise";
import { findPath, PathCache } from "@/game/zombies/pathfinding";
import { canSee, lineOfSight, sightRange } from "@/game/zombies/perception";

const open = (w: number, h: number, walls: [number, number][] = []): GameMap => {
  const objects = Array.from({ length: h }, () => Array<number>(w).fill(-1));
  for (const [x, y] of walls) objects[y]![x] = 39; // stone wall
  return { key: "cidade", w, h, indoor: false, ground: [], objects, zones: [], doors: [], spawn: { x: 0, y: 0 }, fallbackLocation: "" };
};
const sense = (p: Partial<Sense>): Sense => ({ sees: false, target: { x: 0, y: 0 }, distPx: 999, heard: null, atGoal: false, tile: { x: 5, y: 5 }, ...p });
const ctx = { stats: ZOMBIE_STATS.comum, dt: 0.2, rnd: () => 0.5, pickNear: () => ({ x: 6, y: 6 }) };

describe("zombie types", () => {
  it("each type behaves differently and KAI (62 px/s) can outrun all", () => {
    const { comum, corredor, tanque } = ZOMBIE_STATS;
    expect(corredor.chaseSpeed).toBeGreaterThan(comum.chaseSpeed);
    expect(corredor.sight).toBeGreaterThan(comum.sight);
    expect(corredor.loseAfter).toBeGreaterThan(comum.loseAfter);
    expect(tanque.hp).toBeGreaterThan(comum.hp * 2);
    expect(tanque.damage).toBeGreaterThan(comum.damage);
    for (const s of [comum, corredor, tanque]) expect(s.chaseSpeed).toBeLessThan(62);
  });
  it("never spawns past the 12 zombie cap", () => {
    expect(MAX_ACTIVE_ZOMBIES).toBe(12);
    expect(spawnAllowance(9, 5)).toBe(3);
    expect(spawnAllowance(12, 1)).toBe(0);
  });
});

describe("A* pathfinding", () => {
  it("goes around a wall instead of through it", () => {
    const walls: [number, number][] = [[5, 1], [5, 2], [5, 3], [5, 4], [5, 5], [5, 6]];
    const m = open(10, 10, walls);
    const p = findPath(10, 10, (x, y) => isBlocked(m, x, y), { x: 2, y: 3 }, { x: 8, y: 3 });
    expect(p).not.toBeNull();
    expect(p!.at(-1)).toEqual({ x: 8, y: 3 });
    expect(p!.some((t) => walls.some(([x, y]) => x === t.x && y === t.y))).toBe(false);
    expect(p!.some((t) => t.x === 5 && (t.y === 0 || t.y >= 7))).toBe(true);
  });
  it("returns null for an enclosed goal", () => {
    const m = open(7, 7, [[2, 3], [4, 3], [3, 2], [3, 4], [2, 2], [4, 2], [2, 4], [4, 4]]);
    expect(findPath(7, 7, (x, y) => isBlocked(m, x, y), { x: 0, y: 0 }, { x: 3, y: 3 })).toBeNull();
  });
  it("finds routes in the real city and reuses the cache", () => {
    const city = buildCity();
    const c = new PathCache(city.w, city.h, (x, y) => isBlocked(city, x, y));
    const a = c.get(city.spawn, { x: 52, y: 13 }, 0);
    expect(a?.length).toBeGreaterThan(10);
    c.get(city.spawn, { x: 52, y: 13 }, 500);
    expect(c.computed).toBe(1);
    c.get(city.spawn, { x: 52, y: 13 }, 5000);
    expect(c.computed).toBe(2);
  });
});

describe("vision", () => {
  it("walls block sight", () => {
    const m = open(10, 10, [[5, 5]]);
    expect(lineOfSight(m, 3 * 16 + 8, 5 * 16 + 8, 7 * 16 + 8, 5 * 16 + 8)).toBe(false);
    expect(lineOfSight(m, 3 * 16 + 8, 3 * 16 + 8, 7 * 16 + 8, 3 * 16 + 8)).toBe(true);
  });
  it("night and fog shorten sight", () => {
    const day = sightRange(ZOMBIE_STATS.comum, { darkness: 0, weather: "limpo" });
    expect(sightRange(ZOMBIE_STATS.comum, { darkness: 1, weather: "limpo" })).toBeLessThan(day * 0.6);
    expect(sightRange(ZOMBIE_STATS.comum, { darkness: 0, weather: "neblina" })).toBeLessThan(day * 0.6);
  });
  it("only sees in front, except when very close", () => {
    const m = open(20, 20);
    const z = { x: 80, y: 80, facing: 0 }; // facing right
    const env = { darkness: 0, weather: "limpo" as const };
    expect(canSee(m, z, ZOMBIE_STATS.comum, { x: 140, y: 80 }, env)).toBe(true);
    expect(canSee(m, z, ZOMBIE_STATS.comum, { x: 20, y: 80 }, env)).toBe(false);
    expect(canSee(m, z, ZOMBIE_STATS.comum, { x: 70, y: 80 }, env)).toBe(true);
  });
});

describe("hearing", () => {
  it("noise is heard within radius and rain/storm muffle it", () => {
    const n = new NoiseSystem();
    n.emit(100, 100, 100, 1);
    expect(n.loudestFor(170, 100, 1, "limpo")).not.toBeNull();
    expect(n.loudestFor(170, 100, 1, "tempestade")).toBeNull();
    expect(hearingFactor("chuva")).toBeLessThan(1);
    n.update(1);
    expect(n.loudestFor(110, 100, 1, "limpo")).toBeNull();
  });
});

describe("zombie state machine", () => {
  it("chases on sight and reports detection once", () => {
    const r = think(newBrain({ x: 5, y: 5 }), sense({ sees: true, target: { x: 9, y: 5 }, distPx: 60 }), ctx);
    expect(r.brain.state).toBe("CHASE");
    expect(r.event).toBe("detected");
    expect(think(r.brain, sense({ sees: true, target: { x: 9, y: 5 }, distPx: 60 }), ctx).event).toBeUndefined();
  });
  it("attacks when in range", () => {
    expect(think(newBrain({ x: 5, y: 5 }), sense({ sees: true, distPx: 10 }), ctx).brain.state).toBe("ATTACK");
  });
  it("investigates noises", () => {
    const r = think(newBrain({ x: 5, y: 5 }), sense({ heard: { x: 12, y: 4 } }), ctx);
    expect(r.brain.state).toBe("INVESTIGATE");
    expect(r.brain.goal).toEqual({ x: 12, y: 4 });
  });
  it("gives up after losing the target, searches, then returns home", () => {
    let b = think(newBrain({ x: 5, y: 5 }), sense({ sees: true, distPx: 60 }), ctx).brain;
    let ev;
    for (let i = 0; i < 25 && b.state === "CHASE"; i++) ({ brain: b, event: ev } = think(b, sense({}), ctx));
    expect(b.state).toBe("SEARCH");
    expect(ev).toBe("lost");
    for (let i = 0; i < 40 && b.state === "SEARCH"; i++) b = think(b, sense({}), ctx).brain;
    expect(b.state).toBe("RETURN");
    expect(b.goal).toEqual({ x: 5, y: 5 });
    expect(think(b, sense({ atGoal: true }), ctx).brain.state).toBe("IDLE");
  });
  it("wanders after idling", () => {
    let b = newBrain({ x: 5, y: 5 });
    for (let i = 0; i < 10 && b.state === "IDLE"; i++) b = think(b, sense({}), ctx).brain;
    expect(b.state).toBe("WANDER");
  });
});
