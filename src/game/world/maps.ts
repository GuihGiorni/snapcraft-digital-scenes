import { EMPTY, T, WALKABLE_OBJECTS } from "./tileIds";

export type MapKey = "cidade" | "casa" | "mercado";
export interface Zone { name: string; x: number; y: number; w: number; h: number }
export interface Door { x: number; y: number; to: MapKey; spawn: { x: number; y: number } }
export interface GameMap {
  key: MapKey;
  w: number;
  h: number;
  indoor: boolean;
  ground: number[][];
  objects: number[][];
  zones: Zone[];
  doors: Door[];
  spawn: { x: number; y: number };
  fallbackLocation: string;
}

/** Deterministic pseudo-random so the town is always the same. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function grid(w: number, h: number, v: number) {
  return Array.from({ length: h }, () => Array<number>(w).fill(v));
}

class Builder {
  ground: number[][];
  objects: number[][];
  constructor(public w: number, public h: number, groundFill: number) {
    this.ground = grid(w, h, groundFill);
    this.objects = grid(w, h, EMPTY);
  }
  in(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  g(x: number, y: number, v: number) { const row = this.ground[y]; if (row && this.in(x, y)) row[x] = v; }
  o(x: number, y: number, v: number) { const row = this.objects[y]; if (row && this.in(x, y)) row[x] = v; }
  obj(x: number, y: number) { return this.objects[y]?.[x] ?? EMPTY; }
  fillG(x: number, y: number, w: number, h: number, v: number) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.g(i, j, v); }
  fillO(x: number, y: number, w: number, h: number, v: number) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.o(i, j, v); }
  /** Building seen from above: roof rows, then a front wall row with windows and a door. */
  building(x: number, y: number, w: number, h: number, roof: number, roofEdge: number, wall: number, win: number, doorX: number, door: number, extra?: (b: Builder) => void) {
    this.fillO(x, y, w, h - 2, roof);
    this.fillO(x, y + h - 2, w, 1, roofEdge);
    for (let i = x; i < x + w; i++) this.o(i, y + h - 1, (i - x) % 3 === 1 ? win : wall);
    this.o(doorX, y + h - 1, door);
    extra?.(this);
  }
}

export const MAP_W = 72;
export const MAP_H = 56;

export function buildCity(): GameMap {
  const r = rng(7);
  const b = new Builder(MAP_W, MAP_H, T.GRASS);
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const v = r();
    if (v < 0.12) b.g(x, y, T.GRASS2); else if (v < 0.18) b.g(x, y, T.GRASS3);
  }
  // Roads: two horizontal avenues and one vertical street, with sidewalks.
  const hRoad = (y: number) => {
    b.fillG(0, y - 1, MAP_W, 1, T.SIDEWALK); b.fillG(0, y + 3, MAP_W, 1, T.SIDEWALK);
    b.fillG(0, y, MAP_W, 3, T.ROAD);
    for (let x = 0; x < MAP_W; x += 2) b.g(x, y + 1, T.ROAD_LINE_H);
  };
  hRoad(20); hRoad(40);
  b.fillG(33, 0, 1, MAP_H, T.SIDEWALK); b.fillG(37, 0, 1, MAP_H, T.SIDEWALK);
  b.fillG(34, 0, 3, MAP_H, T.ROAD);
  for (let y = 0; y < MAP_H; y += 2) if (!(y >= 20 && y <= 22) && !(y >= 40 && y <= 42)) b.g(35, y, T.ROAD_LINE_V);
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(r() * MAP_W), y = Math.floor(r() * MAP_H);
    if (b.ground[y]?.[x] === T.ROAD) b.g(x, y, T.ROAD_CRACK);
  }

  // Map border: stone wall + trees.
  for (let x = 0; x < MAP_W; x++) { b.o(x, 0, T.STONE_WALL); b.o(x, MAP_H - 1, T.STONE_WALL); }
  for (let y = 0; y < MAP_H; y++) { b.o(0, y, T.STONE_WALL); b.o(MAP_W - 1, y, T.STONE_WALL); }

  // --- Residential (NW) ---
  b.building(4, 5, 8, 7, T.ROOF_RED, T.ROOF_RED_EDGE, T.WALL_PLASTER, T.WALL_PLASTER_WIN, 7, T.DOOR);
  b.building(15, 4, 7, 7, T.ROOF_BLUE, T.ROOF_BLUE_EDGE, T.WALL_PLASTER, T.BROKEN_WIN, 18, T.DOOR_LOCKED);
  b.building(25, 6, 6, 6, T.ROOF_GRAY, T.ROOF_GRAY_EDGE, T.WALL_BRICK, T.WALL_PLASTER_WIN, 27, T.DOOR_LOCKED);
  // yards: fences with gaps in front of doors
  for (let x = 3; x <= 12; x++) if (x < 6 || x > 8) b.o(x, 14, T.FENCE_H);
  b.fillO(3, 4, 1, 10, T.FENCE_V); b.fillO(13, 4, 1, 10, T.FENCE_V);
  b.fillG(7, 12, 1, 7, T.DIRT);
  for (let x = 14; x <= 23; x++) if (x < 17 || x > 19) b.o(x, 14, T.FENCE_H);
  b.fillG(18, 11, 1, 8, T.DIRT);
  b.fillG(27, 12, 1, 7, T.DIRT);
  [[2, 2], [5, 2], [9, 2], [12, 2], [23, 3], [31, 4], [24, 14], [29, 15], [2, 16], [11, 17], [16, 16]].forEach(([x, y]) => b.o(x ?? 0, y ?? 0, r() < 0.5 ? T.TREE : T.PINE));
  [[10, 13], [5, 13], [21, 12], [30, 12]].forEach(([x, y]) => b.o(x ?? 0, y ?? 0, T.BUSH));
  b.o(9, 17, T.TRASH); b.o(20, 17, T.BARREL); b.o(14, 16, T.DEBRIS);
  b.o(24, 17, T.CAR_BLUE_L); b.o(25, 17, T.CAR_BLUE_R);

  // --- Market (NE) ---
  b.building(42, 4, 22, 9, T.ROOF_GRAY, T.ROOF_GRAY_EDGE, T.WALL_PLASTER, T.WALL_SHOP_WIN, 52, T.DOOR);
  b.o(50, 12, T.SIGN_CART); b.o(54, 12, T.SIGN_CART);
  b.fillG(40, 13, 30, 6, T.PARKING);
  for (let x = 41; x < 69; x += 3) b.g(x, 16, T.SIDEWALK);
  b.o(44, 15, T.CAR_RED_L); b.o(45, 15, T.CAR_RED_R);
  b.o(58, 17, T.CAR_BLUE_L); b.o(59, 17, T.CAR_BLUE_R);
  b.o(63, 14, T.CART); b.o(48, 17, T.CART); b.o(66, 15, T.CRATE); b.o(67, 15, T.CRATE); b.o(41, 13, T.TRASH);
  [[39, 2], [66, 2], [69, 6], [69, 10], [39, 9]].forEach(([x, y]) => b.o(x ?? 0, y ?? 0, T.TREE));

  // --- Pharmacy (SW, between avenues) ---
  b.building(8, 26, 11, 7, T.ROOF_GREEN, T.ROOF_GREEN_EDGE, T.WALL_WHITE, T.WALL_WHITE_WIN, 13, T.DOOR_LOCKED);
  b.o(11, 32, T.SIGN_GREEN_CROSS); b.o(15, 32, T.SIGN_GREEN_CROSS);
  b.fillG(8, 33, 11, 2, T.SIDEWALK);
  b.o(9, 34, T.TRASH); b.o(18, 34, T.DEBRIS);
  [[3, 26], [3, 31], [22, 27], [28, 25], [24, 33], [29, 35], [4, 36]].forEach(([x, y]) => b.o(x ?? 0, y ?? 0, r() < 0.6 ? T.TREE : T.BUSH));
  b.o(26, 30, T.CAR_RED_L); b.o(27, 30, T.CAR_RED_R);

  // --- Hospital (SE) ---
  b.building(42, 25, 24, 11, T.ROOF_WHITE, T.ROOF_WHITE_EDGE, T.WALL_WHITE, T.WALL_WHITE_WIN, 53, T.DOOR_LOCKED);
  b.o(50, 35, T.SIGN_RED_CROSS); b.o(56, 35, T.SIGN_RED_CROSS);
  b.fillG(46, 36, 16, 2, T.SIDEWALK);
  b.o(58, 37, T.AMBULANCE_L); b.o(59, 37, T.AMBULANCE_R);
  b.o(44, 37, T.STAIN); b.o(63, 36, T.BARREL); b.o(41, 33, T.CRATE);
  [[39, 25], [39, 30], [68, 26], [68, 31], [68, 35]].forEach(([x, y]) => b.o(x ?? 0, y ?? 0, T.PINE));

  // --- Improvised shelter (S, west) ---
  b.fillG(6, 45, 24, 9, T.GRAVEL);
  for (let x = 5; x <= 30; x++) { b.o(x, 44, x === 17 || x === 18 ? EMPTY : T.FENCE_H); b.o(x, 54, T.FENCE_H); }
  b.fillO(5, 45, 1, 9, T.FENCE_V); b.fillO(30, 45, 1, 9, T.FENCE_V);
  for (let x = 14; x <= 21; x++) if (x !== 17 && x !== 18) b.o(x, 46, T.SANDBAG);
  b.o(9, 48, T.TENT_L); b.o(10, 48, T.TENT_R); b.o(23, 48, T.TENT_L); b.o(24, 48, T.TENT_R);
  b.o(12, 51, T.TENT_L); b.o(13, 51, T.TENT_R);
  b.o(18, 50, T.CAMPFIRE); b.o(7, 52, T.BARREL); b.o(8, 52, T.BARREL); b.o(27, 51, T.CRATE); b.o(27, 52, T.CRATE); b.o(22, 52, T.CRATE);

  // --- Square / park (S, east) ---
  b.fillG(42, 45, 26, 9, T.DIRT);
  for (let i = 0; i < 18; i++) {
    const x = 41 + Math.floor(r() * 28), y = 45 + Math.floor(r() * 9);
    if (b.obj(x, y) === EMPTY && !(y === 49)) b.o(x, y, r() < 0.5 ? T.TREE : r() < 0.5 ? T.PINE : T.BUSH);
  }
  b.fillO(41, 49, 28, 1, EMPTY);
  b.o(50, 49, T.LAMP); b.o(60, 49, T.LAMP);

  // Street props
  [[30, 19], [42, 19], [12, 39], [60, 39]].forEach(([x, y]) => b.o(x ?? 0, y ?? 0, T.HYDRANT));
  [[16, 19], [46, 23], [24, 39], [66, 43], [32, 30], [38, 50]].forEach(([x, y]) => b.o(x ?? 0, y ?? 0, T.LAMP));
  b.o(10, 21, T.CAR_RED_L); b.o(11, 21, T.CAR_RED_R);
  b.o(50, 40, T.CAR_BLUE_L); b.o(51, 40, T.CAR_BLUE_R);
  b.o(22, 42, T.CAR_RED_L); b.o(23, 42, T.CAR_RED_R);
  b.o(28, 22, T.DEBRIS); b.o(62, 21, T.DEBRIS); b.o(5, 41, T.TRASH); b.o(44, 41, T.STAIN);

  return {
    key: "cidade", w: MAP_W, h: MAP_H, indoor: false, ground: b.ground, objects: b.objects,
    zones: [
      { name: "Bairro residencial", x: 1, y: 1, w: 32, h: 18 },
      { name: "Mercado abandonado", x: 38, y: 1, w: 33, h: 18 },
      { name: "Farmácia", x: 1, y: 24, w: 32, h: 15 },
      { name: "Hospital", x: 38, y: 24, w: 33, h: 15 },
      { name: "Abrigo improvisado", x: 1, y: 44, w: 32, h: 11 },
      { name: "Praça", x: 38, y: 44, w: 33, h: 11 },
    ],
    doors: [
      { x: 7, y: 11, to: "casa", spawn: { x: 7, y: 7 } },
      { x: 52, y: 12, to: "mercado", spawn: { x: 11, y: 12 } },
    ],
    spawn: { x: 35, y: 30 },
    fallbackLocation: "Rua",
  };
}

function room(w: number, h: number, floor: number) {
  const b = new Builder(w, h, floor);
  b.fillO(0, 0, w, 1, T.INT_WALL_TOP);
  b.fillO(0, 1, w, 1, T.INT_WALL);
  b.fillO(0, 0, 1, h, T.INT_WALL_TOP); b.fillO(w - 1, 0, 1, h, T.INT_WALL_TOP);
  b.fillO(0, h - 1, w, 1, T.INT_WALL_TOP);
  return b;
}

export function buildHouse(): GameMap {
  const w = 14, h = 10;
  const b = room(w, h, T.FLOOR_WOOD);
  b.o(7, h - 1, T.EXIT);
  b.o(2, 2, T.BED_TOP); b.o(2, 3, T.BED_BOTTOM);
  b.o(11, 2, T.FRIDGE); b.o(12, 2, T.COUNTER); b.o(10, 2, T.COUNTER);
  b.o(10, 5, T.TABLE); b.o(11, 5, T.TABLE);
  b.o(4, 2, T.SHELF); b.o(5, 2, T.SHELF);
  b.o(2, 6, T.SOFA); b.o(3, 6, T.SOFA);
  b.fillO(5, 5, 3, 2, T.RUG);
  b.o(9, 7, T.STAIN); b.o(4, 8, T.DEBRIS); b.o(12, 7, T.CRATE);
  return {
    key: "casa", w, h, indoor: true, ground: b.ground, objects: b.objects,
    zones: [{ name: "Casa (interior)", x: 0, y: 0, w, h }],
    doors: [{ x: 7, y: h - 1, to: "cidade", spawn: { x: 7, y: 12 } }],
    spawn: { x: 7, y: 7 }, fallbackLocation: "Casa (interior)",
  };
}

export function buildMarket(): GameMap {
  const w = 22, h = 15;
  const b = room(w, h, T.FLOOR_TILE);
  b.o(11, h - 1, T.EXIT);
  for (const y of [4, 7, 10]) { b.fillO(3, y, 6, 1, T.SHELF); b.fillO(13, y, 6, 1, T.SHELF); }
  b.fillO(2, 2, 6, 1, T.FRIDGE); b.fillO(14, 2, 6, 1, T.FRIDGE);
  b.fillO(15, 12, 4, 1, T.COUNTER);
  b.o(3, 12, T.CART); b.o(9, 8, T.CART); b.o(5, 5, T.TRASH); b.o(16, 8, T.DEBRIS); b.o(11, 6, T.STAIN);
  b.o(19, 4, T.CRATE); b.o(19, 5, T.CRATE); b.o(2, 9, T.BARREL);
  return {
    key: "mercado", w, h, indoor: true, ground: b.ground, objects: b.objects,
    zones: [{ name: "Mercado (interior)", x: 0, y: 0, w, h }],
    doors: [{ x: 11, y: h - 1, to: "cidade", spawn: { x: 52, y: 13 } }],
    spawn: { x: 11, y: 12 }, fallbackLocation: "Mercado (interior)",
  };
}

export function buildMap(key: MapKey): GameMap {
  return key === "casa" ? buildHouse() : key === "mercado" ? buildMarket() : buildCity();
}

export function isBlocked(m: GameMap, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return true;
  const o = m.objects[y]?.[x] ?? EMPTY;
  return o !== EMPTY && !WALKABLE_OBJECTS.has(o);
}

export function locationAt(m: GameMap, tx: number, ty: number): string {
  const z = m.zones.find((z) => tx >= z.x && ty >= z.y && tx < z.x + z.w && ty < z.y + z.h);
  return z?.name ?? m.fallbackLocation;
}

export function doorAt(m: GameMap, tx: number, ty: number): Door | undefined {
  return m.doors.find((d) => d.x === tx && d.y === ty);
}
