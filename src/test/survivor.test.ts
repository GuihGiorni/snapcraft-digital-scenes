import { describe, expect, it } from "vitest";
import { Autopilot } from "@/game/survivor/autopilot";
import { decide, inDanger, shouldSwitch, type DecideInput } from "@/game/survivor/decide";
import { addItem, emptyInventory, FOOD_RELIEF, INV_MAX, MEDKIT_HEAL, tickNeeds, useItem, WATER_RELIEF } from "@/game/survivor/needs";
import { collect, createSpots, restock, SPOT_DEFS } from "@/game/survivor/resources";
import { buildMap, isBlocked } from "@/game/world/maps";

const base = (o: Partial<DecideInput> = {}): DecideInput => ({ health: 100, hunger: 10, thirst: 10, inv: { comida: 3, agua: 3, kit: 3 }, threats: [], spots: [], ...o });

describe("necessidades", () => {
  it("fome e sede sobem com o tempo, sem passar de 100", () => {
    const n = tickNeeds({ health: 100, hunger: 0, thirst: 0 }, 10);
    expect(n.hunger).toBeGreaterThan(0);
    expect(n.thirst).toBeGreaterThan(0);
    expect(tickNeeds({ health: 100, hunger: 99, thirst: 99 }, 60)).toMatchObject({ hunger: 100, thirst: 100 });
  });
  it("cada item reduz só a necessidade certa", () => {
    const inv = { comida: 1, agua: 1, kit: 1 };
    const n = { health: 30, hunger: 80, thirst: 80 };
    expect(useItem(n, inv, "comida", 100).needs).toEqual({ health: 30, hunger: 80 - FOOD_RELIEF, thirst: 80 });
    expect(useItem(n, inv, "agua", 100).needs).toEqual({ health: 30, hunger: 80, thirst: 80 - WATER_RELIEF });
    expect(useItem(n, inv, "kit", 100).needs).toEqual({ health: 30 + MEDKIT_HEAL, hunger: 80, thirst: 80 });
    expect(useItem(n, inv, "kit", 100).inv.kit).toBe(0);
  });
  it("kit médico não passa da vida máxima e item ausente não é usado", () => {
    expect(useItem({ health: 90, hunger: 0, thirst: 0 }, { comida: 0, agua: 0, kit: 1 }, "kit", 100).needs.health).toBe(100);
    expect(useItem({ health: 90, hunger: 0, thirst: 0 }, emptyInventory(), "agua", 100).used).toBe(false);
  });
  it("inventário tem limite", () => {
    expect(addItem({ comida: INV_MAX - 1, agua: 0, kit: 0 }, "comida", 5).added).toBe(1);
  });
});

describe("recursos", () => {
  it("todos os pontos de coleta ficam em blocos acessíveis", () => {
    for (const d of SPOT_DEFS) expect(isBlocked(buildMap(d.map), d.x, d.y), d.id).toBe(false);
  });
  it("coleta uma vez só e reabastece no dia seguinte", () => {
    const s = createSpots()[0]!;
    const a = collect(s, emptyInventory(), 1);
    expect(a.taken).toBe(s.max);
    expect(collect(a.spot, a.inv, 1).taken).toBe(0);
    expect(restock([a.spot], 1).refilled).toBe(0);
    expect(restock([a.spot], 2).spots[0]!.left).toBe(s.max);
  });
});

describe("decisões", () => {
  it("perigo vem antes de tudo, mesmo com fome e sede críticas", () => {
    expect(decide(base({ hunger: 95, thirst: 95, threats: [{ dist: 4, chasing: true }] })).goal).toBe("FLEE");
    expect(inDanger([{ dist: 7, chasing: false }, { dist: 6, chasing: false }, { dist: 5, chasing: false }])).toBe(true);
    expect(inDanger([{ dist: 7, chasing: false }])).toBe(false);
  });
  it("em perigo com saúde crítica, cura só se nenhum zumbi estiver colado", () => {
    expect(decide(base({ health: 20, threats: [{ dist: 5, chasing: true }] })).goal).toBe("HEAL");
    expect(decide(base({ health: 20, threats: [{ dist: 1.5, chasing: true }] })).goal).toBe("FLEE");
  });
  it("saúde crítica usa kit ou procura um", () => {
    expect(decide(base({ health: 20 })).goal).toBe("HEAL");
    const spots = [{ id: "k", item: "kit" as const, distTiles: 5, safe: true }];
    expect(decide(base({ health: 20, inv: { comida: 3, agua: 3, kit: 0 }, spots }))).toMatchObject({ goal: "SEEK_MEDKIT", spotId: "k" });
  });
  it("sede crítica vem antes da fome crítica", () => {
    const inv = { comida: 0, agua: 0, kit: 3 };
    const spots = [{ id: "a", item: "agua" as const, distTiles: 9, safe: true }, { id: "c", item: "comida" as const, distTiles: 2, safe: true }];
    expect(decide(base({ hunger: 90, thirst: 90, inv, spots })).goal).toBe("SEEK_WATER");
  });
  it("não vai a um ponto inseguro; sem opção, busca abrigo", () => {
    const spots = [{ id: "a", item: "agua" as const, distTiles: 3, safe: false }];
    expect(decide(base({ thirst: 90, inv: { comida: 3, agua: 0, kit: 3 }, spots })).goal).toBe("SHELTER");
  });
  it("coleta preventiva quando o estoque está baixo e há ponto seguro; senão explora", () => {
    const spots = [{ id: "c", item: "comida" as const, distTiles: 4, safe: true }];
    expect(decide(base({ inv: { comida: 0, agua: 3, kit: 3 }, spots })).goal).toBe("COLLECT");
    expect(decide(base()).goal).toBe("EXPLORE");
  });
  it("histerese: não troca de objetivo parecido antes de 2,5 s, mas troca na hora para algo mais urgente", () => {
    const cur = { goal: "COLLECT" as const, reason: "", spotId: "a" };
    expect(shouldSwitch(cur, { goal: "COLLECT", reason: "", spotId: "b" }, 500, false)).toBe(false);
    expect(shouldSwitch(cur, { goal: "COLLECT", reason: "", spotId: "b" }, 3000, false)).toBe(true);
    expect(shouldSwitch(cur, { goal: "SEEK_WATER", reason: "", spotId: "c" }, 100, false)).toBe(true);
    expect(shouldSwitch(cur, { goal: "FLEE", reason: "" }, 0, false)).toBe(true);
  });
});

describe("piloto automático", () => {
  const run = (pilot: Autopilot, map: ReturnType<typeof buildMap>, start: { x: number; y: number }, steps: number, threats: { x: number; y: number; chasing: boolean }[] = []) => {
    let x = start.x * 16 + 8, y = start.y * 16 + 8;
    const inv = { comida: 3, agua: 3, kit: 3 };
    for (let i = 0; i < steps; i++) {
      const o = pilot.tick({ map, x, feetY: y, now: i * 33, threats, cityThreats: threats }, { health: 100, hunger: 0, thirst: 0 }, inv, []);
      const len = Math.hypot(o.vx, o.vy) || 1;
      const nx = x + (o.vx / len) * 2, ny = y + (o.vy / len) * 2;
      expect(isBlocked(map, Math.floor(nx / 16), Math.floor(ny / 16))).toBe(false);
      x = nx; y = ny;
    }
    return { x, y };
  };
  it("explora a cidade sem atravessar obstáculos", () => {
    const m = buildMap("cidade");
    const end = run(new Autopilot(() => 0.37), m, m.spawn, 400);
    expect(Math.hypot(end.x - (m.spawn.x * 16 + 8), end.y - (m.spawn.y * 16 + 8))).toBeGreaterThan(16);
  });
  it("foge para longe de um zumbi que persegue", () => {
    const m = buildMap("cidade");
    const z = { x: (m.spawn.x + 3) * 16, y: m.spawn.y * 16 + 8, chasing: true };
    const p = new Autopilot(() => 0.5);
    const end = run(p, m, m.spawn, 90, [z]);
    expect(p.decision.goal).toBe("FLEE");
    expect(Math.hypot(end.x - z.x, end.y - z.y)).toBeGreaterThan(48);
  });
});
