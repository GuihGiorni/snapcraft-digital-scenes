import { T, TILE_COUNT } from "./tileIds";

/** Original pixel art, drawn pixel by pixel into a canvas at load time (no downloads). */
export const TS = 16;
const COLS = 16;

type Ctx = CanvasRenderingContext2D;
type R = () => number;

function rand(seed: number): R {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
}

class P {
  constructor(private c: Ctx, private ox: number, private oy: number) {}
  px(x: number, y: number, col: string) { this.c.fillStyle = col; this.c.fillRect(this.ox + x, this.oy + y, 1, 1); }
  rect(x: number, y: number, w: number, h: number, col: string) { this.c.fillStyle = col; this.c.fillRect(this.ox + x, this.oy + y, w, h); }
  noise(base: string, spots: string[], r: R, density = 0.25) {
    this.rect(0, 0, 16, 16, base);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (r() < density) this.px(x, y, spots[Math.floor(r() * spots.length)] ?? base);
  }
  shadow(x: number, y: number, w: number) { this.c.fillStyle = "rgba(0,0,0,0.28)"; this.c.fillRect(this.ox + x, this.oy + y, w, 2); }
}

const C = {
  grass: "#3e5b2b", grassL: "#4b6b32", grassD: "#2f4722", grassY: "#5d6b33",
  dirt: "#6b5536", dirtD: "#574429", dirtL: "#7b6542",
  road: "#2c2e31", roadL: "#36383c", roadD: "#232427", line: "#a99437",
  walk: "#6f6b63", walkL: "#7c786f", walkD: "#57534c",
  wood: "#6b4a2b", woodL: "#7a5532", woodD: "#4f361f",
  tile: "#8a8f86", tileD: "#6f746b", hosp: "#a7b0ab",
  white: "#c8c9c0", whiteD: "#a6a79e", plaster: "#a89a7c", plasterD: "#8b7e63", brick: "#7a4030", brickD: "#5e2f23",
  glass: "#1d2a33", glassL: "#4d6a7a", door: "#4f3520", doorD: "#3a2716",
  leaf: "#2f5a26", leafL: "#3f7232", leafD: "#1f3d1a", trunk: "#4a3320",
  metal: "#5a5f63", metalL: "#7c8286", rust: "#7a4a2a", red: "#b3322a", green: "#3fae4a", blue: "#2f5f8f",
  outline: "#121612",
};

const ROOFS: Record<number, [string, string, string]> = {
  [T.ROOF_RED]: ["#7a2e24", "#8f3a2c", "#5e231b"],
  [T.ROOF_BLUE]: ["#2e4a6b", "#3a5a7f", "#223853"],
  [T.ROOF_GRAY]: ["#4a4d50", "#56595c", "#3a3c3f"],
  [T.ROOF_WHITE]: ["#b4b7b0", "#c2c5be", "#9a9d96"],
  [T.ROOF_GREEN]: ["#2f5a3a", "#3a6b46", "#24472d"],
};

function roof(p: P, cols: [string, string, string], edge: boolean, r: R) {
  const [base, light, dark] = cols;
  p.rect(0, 0, 16, 16, base);
  for (let y = 0; y < 16; y += 4) { p.rect(0, y, 16, 1, dark); for (let x = (y / 4) % 2 ? 2 : 0; x < 16; x += 4) p.rect(x, y + 1, 1, 3, dark); }
  for (let i = 0; i < 6; i++) p.px(Math.floor(r() * 16), Math.floor(r() * 16), light);
  if (r() < 0.3) p.rect(Math.floor(r() * 12), Math.floor(r() * 12), 3, 2, "#3b3b33"); // missing shingles
  if (edge) { p.rect(0, 12, 16, 4, dark); p.rect(0, 12, 16, 1, light); p.rect(0, 15, 16, 1, C.outline); }
}

function wall(p: P, base: string, dark: string, kind: "plain" | "win" | "shop" | "broken" | "brick") {
  p.rect(0, 0, 16, 16, base);
  if (kind === "brick") {
    for (let y = 0; y < 16; y += 3) { p.rect(0, y, 16, 1, dark); for (let x = (y / 3) % 2 ? 0 : 4; x < 16; x += 8) p.rect(x, y, 1, 3, dark); }
  } else { p.rect(0, 13, 16, 3, dark); p.px(3, 5, dark); p.px(11, 9, dark); }
  if (kind === "win" || kind === "broken") {
    p.rect(3, 3, 10, 8, C.outline); p.rect(4, 4, 8, 6, C.glass); p.rect(4, 4, 3, 1, C.glassL); p.rect(7, 4, 1, 6, C.outline);
    if (kind === "broken") { p.px(9, 5, C.glassL); p.px(10, 6, C.outline); p.px(9, 7, C.glassL); p.rect(4, 10, 8, 1, "#6a6a5a"); }
  }
  if (kind === "shop") { p.rect(1, 2, 14, 10, C.outline); p.rect(2, 3, 12, 8, C.glass); p.rect(2, 3, 5, 1, C.glassL); p.rect(3, 6, 4, 4, "#55493a"); p.rect(9, 7, 3, 3, "#4a5a3a"); }
  p.rect(0, 15, 16, 1, C.outline);
}

function car(p: P, body: string, dark: string, side: "L" | "R", ambulance = false) {
  p.rect(0, 3, 16, 11, "rgba(0,0,0,0.3)");
  const x0 = side === "L" ? 1 : 0, w = 15;
  p.rect(x0, 2, w, 11, C.outline);
  p.rect(x0 + 1, 3, w - 2, 9, body);
  p.rect(x0 + 1, 10, w - 2, 2, dark);
  if (side === "L") { p.rect(4, 4, 6, 5, C.glass); p.rect(4, 4, 2, 1, C.glassL); p.rect(1, 4, 2, 2, "#d8d0a0"); p.rect(1, 8, 2, 2, "#d8d0a0"); }
  else { p.rect(5, 4, 6, 5, C.glass); p.rect(13, 4, 2, 2, "#7a1a1a"); p.rect(13, 8, 2, 2, "#7a1a1a"); }
  p.rect(side === "L" ? 3 : 2, 12, 3, 2, "#111"); p.rect(side === "L" ? 11 : 10, 12, 3, 2, "#111");
  p.rect(side === "L" ? 3 : 2, 1, 3, 2, "#111"); p.rect(side === "L" ? 11 : 10, 1, 3, 2, "#111");
  if (ambulance) { if (side === "R") { p.rect(7, 5, 3, 1, C.red); p.rect(8, 4, 1, 3, C.red); } else { p.rect(9, 2, 2, 1, C.red); p.rect(11, 2, 2, 1, "#2f5fbf"); } }
  else { p.px(side === "L" ? 12 : 3, 6, C.rust); p.px(side === "L" ? 13 : 4, 7, C.rust); }
}

function drawTile(p: P, id: number, r: R) {
  switch (id) {
    case T.GRASS: return p.noise(C.grass, [C.grassL, C.grassD], r, 0.22);
    case T.GRASS2: p.noise(C.grass, [C.grassL, C.grassD], r, 0.22); p.px(4, 5, C.grassY); p.px(5, 4, C.grassY); p.px(11, 10, "#c9b04a"); p.px(10, 11, C.grassY); return;
    case T.GRASS3: p.noise(C.grass, [C.grassD, C.grassD, C.dirtD], r, 0.35); return;
    case T.DIRT: return p.noise(C.dirt, [C.dirtD, C.dirtL], r, 0.3);
    case T.GRAVEL: return p.noise(C.dirtD, [C.walk, C.walkD, C.dirt], r, 0.5);
    case T.ROAD: return p.noise(C.road, [C.roadL, C.roadD], r, 0.18);
    case T.ROAD_CRACK: p.noise(C.road, [C.roadL, C.roadD], r, 0.18); for (let i = 0; i < 9; i++) p.px(3 + i, 4 + Math.floor(i / 2) + (i % 3 === 0 ? 1 : 0), "#141516"); return;
    case T.ROAD_LINE_H: p.noise(C.road, [C.roadL, C.roadD], r, 0.18); p.rect(2, 7, 12, 2, C.line); p.px(6, 7, C.road); return;
    case T.ROAD_LINE_V: p.noise(C.road, [C.roadL, C.roadD], r, 0.18); p.rect(7, 2, 2, 12, C.line); p.px(8, 9, C.road); return;
    case T.PARKING: p.noise(C.roadL, [C.road, C.walkD], r, 0.2); p.rect(0, 0, 1, 8, "#8a8a7a"); return;
    case T.SIDEWALK: p.noise(C.walk, [C.walkL], r, 0.12); p.rect(0, 0, 16, 1, C.walkD); p.rect(0, 0, 1, 16, C.walkD); p.rect(8, 0, 1, 16, C.walkD); if (r() < 0.4) p.px(4 + Math.floor(r() * 8), 4 + Math.floor(r() * 8), C.grassL); return;
    case T.FLOOR_WOOD: p.rect(0, 0, 16, 16, C.wood); for (let y = 0; y < 16; y += 4) { p.rect(0, y, 16, 1, C.woodD); p.rect((y * 3) % 16, y + 1, 1, 3, C.woodD); } p.px(5, 2, C.woodL); p.px(12, 10, C.woodL); return;
    case T.FLOOR_TILE: p.rect(0, 0, 16, 16, C.tile); p.rect(0, 0, 16, 1, C.tileD); p.rect(0, 8, 16, 1, C.tileD); p.rect(0, 0, 1, 16, C.tileD); p.rect(8, 0, 1, 16, C.tileD); p.rect(1, 1, 7, 7, "#959a91"); p.rect(9, 9, 7, 7, "#959a91"); if (r() < 0.3) p.px(Math.floor(r() * 16), Math.floor(r() * 16), "#5a4a3a"); return;
    case T.FLOOR_HOSP: p.noise(C.hosp, [C.white], r, 0.1); p.rect(0, 0, 16, 1, "#8f9893"); return;
    case T.RUG: p.rect(0, 0, 16, 16, "#6a2a2a"); p.rect(1, 1, 14, 14, "#7f3a30"); p.rect(3, 3, 10, 10, "#6a2a2a"); p.rect(5, 5, 6, 6, "#9a6a3a"); return;
    case T.STAIN: p.rect(5, 6, 6, 4, "rgba(90,10,10,0.75)"); p.rect(4, 7, 8, 2, "rgba(90,10,10,0.75)"); p.px(12, 4, "rgba(90,10,10,0.7)"); p.px(3, 11, "rgba(90,10,10,0.7)"); return;
    case T.ROOF_RED: case T.ROOF_BLUE: case T.ROOF_GRAY: case T.ROOF_WHITE: case T.ROOF_GREEN: return roof(p, ROOFS[id] ?? ROOFS[T.ROOF_GRAY]!, false, r);
    case T.ROOF_RED_EDGE: case T.ROOF_BLUE_EDGE: case T.ROOF_GRAY_EDGE: case T.ROOF_WHITE_EDGE: case T.ROOF_GREEN_EDGE: return roof(p, ROOFS[id - 1] ?? ROOFS[T.ROOF_GRAY]!, true, r);
    case T.WALL_PLASTER: return wall(p, C.plaster, C.plasterD, "plain");
    case T.WALL_PLASTER_WIN: return wall(p, C.plaster, C.plasterD, "win");
    case T.WALL_WHITE: return wall(p, C.white, C.whiteD, "plain");
    case T.WALL_WHITE_WIN: return wall(p, C.white, C.whiteD, "win");
    case T.WALL_BRICK: return wall(p, C.brick, C.brickD, "brick");
    case T.WALL_SHOP_WIN: return wall(p, C.plaster, C.plasterD, "shop");
    case T.BROKEN_WIN: return wall(p, C.plaster, C.plasterD, "broken");
    case T.DOOR: case T.DOOR_LOCKED:
      p.rect(0, 0, 16, 16, C.plaster); p.rect(3, 1, 10, 15, C.outline); p.rect(4, 2, 8, 14, id === T.DOOR ? "#1a120a" : C.door);
      if (id === T.DOOR) { p.rect(4, 2, 3, 14, C.door); p.rect(5, 3, 1, 12, C.doorD); }
      else { p.rect(4, 6, 8, 1, C.doorD); p.rect(4, 11, 8, 1, C.doorD); p.px(10, 9, "#c9b04a"); p.rect(2, 7, 12, 2, "#5a3a1a"); }
      return;
    case T.SIGN_RED_CROSS: case T.SIGN_GREEN_CROSS: {
      wall(p, C.white, C.whiteD, "plain");
      const col = id === T.SIGN_RED_CROSS ? C.red : C.green;
      p.rect(3, 2, 10, 10, C.outline); p.rect(4, 3, 8, 8, "#e8e8e0"); p.rect(7, 4, 2, 6, col); p.rect(5, 6, 6, 2, col); return;
    }
    case T.SIGN_CART:
      wall(p, C.plaster, C.plasterD, "plain");
      p.rect(2, 2, 12, 10, C.outline); p.rect(3, 3, 10, 8, "#c9a23a"); p.rect(4, 5, 7, 3, C.outline); p.rect(5, 6, 5, 1, "#c9a23a"); p.px(5, 9, C.outline); p.px(9, 9, C.outline); p.px(11, 4, C.outline); return;
    case T.FENCE_H: p.rect(0, 9, 16, 4, "rgba(0,0,0,0.25)"); p.rect(0, 5, 16, 2, "#7a6040"); p.rect(0, 10, 16, 2, "#7a6040"); for (let x = 1; x < 16; x += 5) { p.rect(x, 2, 2, 11, "#8f7048"); p.px(x, 2, "#a8865a"); } return;
    case T.FENCE_V: p.rect(9, 0, 2, 16, "rgba(0,0,0,0.25)"); p.rect(6, 0, 3, 16, "#7a6040"); for (let y = 1; y < 16; y += 5) p.rect(5, y, 5, 2, "#8f7048"); return;
    case T.STONE_WALL: p.noise("#5c5a55", ["#6c6a64", "#4a4844"], r, 0.3); for (let y = 0; y < 16; y += 5) p.rect(0, y, 16, 1, "#3c3a37"); p.rect(0, 15, 16, 1, C.outline); return;
    case T.TREE:
      p.rect(4, 12, 9, 3, "rgba(0,0,0,0.3)"); p.rect(7, 10, 3, 5, C.trunk);
      p.rect(2, 2, 12, 9, C.leafD); p.rect(3, 1, 10, 10, C.leaf); p.rect(1, 4, 14, 5, C.leaf);
      p.rect(4, 2, 4, 3, C.leafL); p.px(10, 4, C.leafL); p.px(6, 7, C.leafL); p.rect(3, 9, 10, 2, C.leafD); p.px(11, 7, "#6a5a2a"); return;
    case T.PINE:
      p.rect(4, 13, 9, 2, "rgba(0,0,0,0.3)"); p.rect(7, 12, 2, 4, C.trunk);
      for (let i = 0; i < 6; i++) p.rect(8 - 1 - i, 1 + i * 2, 2 + i * 2, 2, i % 2 ? C.leafD : "#244a22");
      p.px(7, 2, C.leafL); p.px(6, 6, C.leafL); return;
    case T.BUSH: p.rect(2, 11, 12, 3, "rgba(0,0,0,0.3)"); p.rect(2, 5, 12, 8, C.leafD); p.rect(3, 4, 10, 8, C.leaf); p.px(5, 6, C.leafL); p.px(9, 5, C.leafL); p.px(10, 8, "#8a2a3a"); return;
    case T.CAR_RED_L: return car(p, "#8a2a22", "#5e1d18", "L");
    case T.CAR_RED_R: return car(p, "#8a2a22", "#5e1d18", "R");
    case T.CAR_BLUE_L: return car(p, "#2f4f6f", "#203850", "L");
    case T.CAR_BLUE_R: return car(p, "#2f4f6f", "#203850", "R");
    case T.AMBULANCE_L: return car(p, "#d0d0c8", "#a0a098", "L", true);
    case T.AMBULANCE_R: return car(p, "#d0d0c8", "#a0a098", "R", true);
    case T.BARREL: p.shadow(3, 13, 10); p.rect(4, 2, 8, 12, C.outline); p.rect(5, 3, 6, 10, "#3f6a3a"); p.rect(5, 5, 6, 1, "#2a4a26"); p.rect(5, 10, 6, 1, "#2a4a26"); p.px(6, 4, "#6a9a5a"); p.rect(7, 7, 2, 2, "#c9b04a"); return;
    case T.CRATE: p.shadow(2, 13, 12); p.rect(2, 2, 12, 12, "#5a3f22"); p.rect(3, 3, 10, 10, "#8a6a3a"); p.rect(3, 7, 10, 1, "#5a3f22"); for (let i = 0; i < 10; i++) p.px(3 + i, 3 + i, "#6a4f2a"); return;
    case T.TRASH: p.rect(3, 9, 4, 3, "#3a3a3a"); p.rect(9, 6, 3, 2, "#c9c0a0"); p.px(6, 4, "#7a2a2a"); p.rect(11, 11, 3, 2, "#4a5a6a"); p.px(2, 6, "#a99437"); return;
    case T.DEBRIS: p.rect(2, 9, 5, 3, "#6a6a62"); p.rect(8, 5, 4, 4, "#5a5852"); p.rect(10, 11, 4, 2, "#7a786f"); p.px(5, 4, "#4a4844"); p.px(13, 7, "#6a6a62"); return;
    case T.SANDBAG: p.shadow(0, 12, 16); for (const [x, y] of [[0, 8], [8, 8], [4, 4]] as const) { p.rect(x, y, 8, 5, "#5a4a2a"); p.rect(x + 1, y, 6, 4, "#8a7448"); p.px(x + 2, y + 1, "#a08a58"); } return;
    case T.TENT_L: case T.TENT_R: {
      const L = id === T.TENT_L;
      p.rect(0, 13, 16, 2, "rgba(0,0,0,0.3)");
      for (let y = 2; y < 14; y++) { const w = Math.min(16, Math.floor((y - 1) * 1.4)); p.rect(L ? 16 - w : 0, y, w, 1, y % 3 ? "#4a5a2a" : "#3e4c22"); }
      if (L) { p.rect(13, 8, 3, 6, "#1a1a12"); } else { p.rect(0, 8, 2, 6, "#1a1a12"); p.px(10, 13, "#7a6040"); }
      return;
    }
    case T.CAMPFIRE: p.rect(3, 10, 10, 3, "#4a3320"); p.rect(5, 12, 6, 2, "#2a1a10"); p.rect(6, 5, 4, 6, "#d86a1a"); p.rect(7, 3, 2, 4, "#f0b030"); p.px(7, 8, "#f8e070"); for (const x of [2, 13]) p.rect(x, 11, 2, 2, "#6a6a62"); return;
    case T.INT_WALL_TOP: p.rect(0, 0, 16, 16, "#2a2622"); p.rect(0, 0, 16, 1, "#3a3530"); return;
    case T.INT_WALL: p.rect(0, 0, 16, 16, "#7a6a58"); for (let x = 0; x < 16; x += 4) p.rect(x, 0, 1, 14, "#6a5a4a"); p.rect(0, 13, 16, 3, "#4a3a2a"); p.px(10, 5, "#5a4a3a"); p.px(11, 6, "#5a4a3a"); return;
    case T.SHELF: p.rect(0, 1, 16, 14, C.outline); p.rect(1, 2, 14, 12, C.metal); for (const y of [2, 7]) { p.rect(1, y + 4, 14, 1, C.metalL); for (let x = 2; x < 14; x += 3) if (((x + y) * 7) % 5 !== 0) p.rect(x, y + 1, 2, 3, ["#a03a2a", "#c9a23a", "#3a6a9a", "#5a8a3a"][(x + y) % 4] ?? C.red); } return;
    case T.COUNTER: p.rect(0, 3, 16, 12, C.outline); p.rect(1, 4, 14, 10, "#6a5038"); p.rect(1, 4, 14, 3, "#8a7050"); p.rect(10, 1, 4, 4, "#3a3a3a"); return;
    case T.BED_TOP: p.rect(1, 1, 14, 15, C.outline); p.rect(2, 2, 12, 14, "#d0d0c8"); p.rect(3, 3, 10, 5, "#e8e8e0"); return;
    case T.BED_BOTTOM: p.rect(1, 0, 14, 15, C.outline); p.rect(2, 0, 12, 14, "#4a5a8a"); p.rect(2, 4, 12, 1, "#3a4a7a"); p.rect(5, 8, 4, 3, "rgba(90,10,10,0.6)"); return;
    case T.TABLE: p.shadow(1, 13, 14); p.rect(1, 3, 14, 9, C.outline); p.rect(2, 4, 12, 7, "#7a5a3a"); p.rect(2, 12, 2, 3, "#4a3420"); p.rect(12, 12, 2, 3, "#4a3420"); p.px(6, 6, "#c9c0a0"); return;
    case T.FRIDGE: p.rect(2, 0, 12, 16, C.outline); p.rect(3, 1, 10, 14, "#b8bcb5"); p.rect(3, 6, 10, 1, "#8a8e88"); p.rect(11, 3, 1, 2, "#5a5e58"); p.rect(11, 8, 1, 3, "#5a5e58"); p.px(5, 12, C.rust); return;
    case T.EXIT: p.rect(0, 0, 16, 16, "#1a1a14"); p.rect(2, 4, 12, 8, "#5a4a2a"); p.rect(3, 5, 10, 6, "#7a6438"); p.rect(6, 7, 4, 1, "#9bdc5a"); p.px(7, 6, "#9bdc5a"); p.px(7, 8, "#9bdc5a"); return;
    case T.CART: p.shadow(2, 13, 12); p.rect(2, 4, 11, 7, C.metalL); p.rect(3, 5, 9, 5, "#2a2e30"); for (let x = 3; x < 12; x += 2) p.rect(x, 5, 1, 5, C.metalL); p.rect(12, 2, 2, 3, C.metalL); p.rect(3, 12, 2, 2, "#111"); p.rect(10, 12, 2, 2, "#111"); return;
    case T.SOFA: p.rect(0, 2, 16, 13, C.outline); p.rect(1, 3, 14, 11, "#5a3a4a"); p.rect(1, 3, 14, 4, "#6a4a5a"); p.rect(4, 9, 3, 2, "#3a2a2a"); return;
    case T.HYDRANT: p.shadow(5, 13, 7); p.rect(6, 4, 4, 10, "#9a2a22"); p.rect(5, 7, 6, 2, "#9a2a22"); p.rect(6, 3, 4, 1, "#c9b04a"); p.px(7, 5, "#c04a3a"); return;
    case T.LAMP: p.shadow(6, 14, 5); p.rect(7, 3, 2, 12, C.metal); p.rect(5, 1, 6, 3, C.metalL); p.rect(6, 3, 4, 1, "#d8d0a0"); return;
    default: p.rect(0, 0, 16, 16, "#ff00ff");
  }
}


/** Builds the tileset canvas: TILE_COUNT tiles, 16 per row. */
export function buildTilesetCanvas(): HTMLCanvasElement {
  const rows = Math.ceil(TILE_COUNT / COLS);
  const cv = document.createElement("canvas");
  cv.width = COLS * TS; cv.height = rows * TS;
  const c = cv.getContext("2d")!;
  c.imageSmoothingEnabled = false;
  for (let id = 0; id < TILE_COUNT; id++) {
    const p = new P(c, (id % COLS) * TS, Math.floor(id / COLS) * TS);
    drawTile(p, id, rand(id * 977 + 13));
  }
  return cv;
}

/** KAI-0 walking sprite: rows = down, up, side; cols = idle0, idle1, walk0..3. */
export const KAI_FRAMES = { cols: 6, rows: 3 };
export function buildKaiCanvas(): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = KAI_FRAMES.cols * TS; cv.height = KAI_FRAMES.rows * TS;
  const c = cv.getContext("2d")!;
  const G = "#9be04a", HEAD = "#1c2620", VIS = "#0d140f", GRAY = "#8a9188", RED = "#e0443a", DARK = "#2a332c";
  for (let row = 0; row < 3; row++) for (let col = 0; col < 6; col++) {
    const p = new P(c, col * TS, row * TS);
    const walk = col >= 2 ? col - 2 : -1;
    const bob = walk === 1 || walk === 3 ? -1 : 0;
    // shadow
    c.fillStyle = "rgba(0,0,0,0.35)"; c.fillRect(col * TS + 4, row * TS + 14, 8, 2);
    // legs
    const lA = walk === 0 ? -1 : walk === 2 ? 1 : 0;
    if (row === 2) { p.rect(6 + lA, 13, 2, 2, GRAY); p.rect(8 - lA, 13, 2, 2, "#6a7068"); }
    else { p.rect(5, 13 + (lA < 0 ? -1 : 0), 2, 2 + (lA < 0 ? 1 : 0), GRAY); p.rect(9, 13 + (lA > 0 ? -1 : 0), 2, 2 + (lA > 0 ? 1 : 0), GRAY); }
    // body
    p.rect(4, 10 + bob, 8, 4, G); p.rect(5, 11 + bob, 6, 2, DARK);
    if (row !== 2) { p.rect(3, 11 + bob + (walk === 0 ? 1 : 0), 1, 2, GRAY); p.rect(12, 11 + bob + (walk === 2 ? 1 : 0), 1, 2, GRAY); }
    else p.rect(7 + (walk === 0 ? -1 : walk === 2 ? 1 : 0), 11 + bob, 2, 2, GRAY);
    // head (big screen box, green outline like the lab avatar)
    const hy = 2 + bob;
    p.rect(2, hy, 12, 9, G); p.rect(3, hy + 1, 10, 7, HEAD);
    if (row === 0) {
      p.rect(4, hy + 2, 8, 5, VIS);
      const blink = col === 1;
      p.rect(5, hy + 3, 2, blink ? 1 : 2, G); p.rect(9, hy + 3, 2, blink ? 1 : 2, G);
      p.rect(6, hy + 6, 4, 1, G);
      p.px(1, hy + 4, GRAY); p.px(14, hy + 4, GRAY);
    } else if (row === 1) {
      p.rect(5, hy + 2, 6, 1, DARK); p.px(4, hy + 5, GRAY); p.px(11, hy + 5, GRAY); p.rect(6, hy + 4, 4, 2, DARK);
      p.px(1, hy + 4, GRAY); p.px(14, hy + 4, GRAY);
    } else {
      p.rect(7, hy + 2, 6, 5, VIS); p.rect(10, hy + 3, 2, col === 1 ? 1 : 2, G); p.rect(10, hy + 6, 2, 1, G);
      p.px(2, hy + 4, GRAY); p.px(2, hy + 5, GRAY);
    }
    // antenna
    p.rect(7, hy - 2, 1, 2, GRAY); p.rect(row === 2 ? 6 : 7, hy - 3, 2, 1, col === 1 ? G : RED);
  }
  return cv;
}
