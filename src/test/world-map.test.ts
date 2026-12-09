import { describe, expect, it } from "vitest";
import { buildMap, doorAt, isBlocked, locationAt, type GameMap, type MapKey } from "@/game/world/maps";
import { darknessAt, formatClock, nextPhaseStart, phaseAt } from "@/game/world/clock";

function reachable(m: GameMap, from: { x: number; y: number }, to: { x: number; y: number }) {
  const seen = new Set<string>([`${from.x},${from.y}`]);
  const q = [from];
  while (q.length) {
    const c = q.shift()!;
    if (c.x === to.x && c.y === to.y) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const n = { x: c.x + dx, y: c.y + dy };
      const k = `${n.x},${n.y}`;
      if (!seen.has(k) && !isBlocked(m, n.x, n.y)) { seen.add(k); q.push(n); }
    }
  }
  return false;
}

describe("town map", () => {
  const city = buildMap("cidade");
  it("has all required places", () => {
    const names = city.zones.map((z) => z.name);
    for (const n of ["Bairro residencial", "Mercado abandonado", "Hospital", "Farmácia", "Abrigo improvisado"]) expect(names).toContain(n);
  });
  it("is closed by a solid border", () => {
    for (let x = 0; x < city.w; x++) { expect(isBlocked(city, x, 0)).toBe(true); expect(isBlocked(city, x, city.h - 1)).toBe(true); }
  });
  it("lets KAI walk from the spawn to the house and the market doors", () => {
    for (const d of city.doors) expect(reachable(city, city.spawn, d)).toBe(true);
  });
  it("every door leads to a walkable spawn that can reach the way back", () => {
    for (const key of ["cidade", "casa", "mercado"] as MapKey[]) {
      const m = buildMap(key);
      for (const d of m.doors) {
        const target = buildMap(d.to);
        expect(isBlocked(target, d.spawn.x, d.spawn.y)).toBe(false);
        expect(doorAt(target, d.spawn.x, d.spawn.y)).toBeUndefined();
        expect(target.doors.some((back) => back.to === key && reachable(target, d.spawn, back))).toBe(true);
      }
    }
  });
  it("names the place under KAI", () => {
    expect(locationAt(city, 50, 8)).toBe("Mercado abandonado");
    expect(locationAt(city, 35, 21)).toBe("Rua");
  });
});

describe("day cycle", () => {
  it("has the four phases", () => {
    expect(phaseAt(8 * 60)).toBe("manha");
    expect(phaseAt(14 * 60)).toBe("tarde");
    expect(phaseAt(18 * 60)).toBe("anoitecer");
    expect(phaseAt(23 * 60)).toBe("noite");
  });
  it("darkens gradually at dusk and is dark at night", () => {
    expect(darknessAt(12 * 60)).toBe(0);
    const mid = darknessAt(18.5 * 60);
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(0.9);
    expect(darknessAt(2 * 60)).toBe(1);
  });
  it("jumps to the next phase and formats the clock", () => {
    expect(nextPhaseStart(8 * 60)).toBe(720);
    expect(nextPhaseStart(23 * 60)).toBe(1440 + 360);
    expect(formatClock(605)).toBe("10:05");
  });
});
