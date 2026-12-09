import type { ZombieKind } from "./config";

/** Original zombie pixel art drawn in code. Rows: walk down, walk up, walk side, attack (side), death. 4 columns. */
export const Z_FRAMES = { cols: 4, rows: 5, size: 16 };

interface Pal { skin: string; skinD: string; shirt: string; shirtD: string; pants: string; eye: string; hair: string; wide: number }
const PAL: Record<ZombieKind, Pal> = {
  comum: { skin: "#7f9a62", skinD: "#5f7a46", shirt: "#6a5a44", shirtD: "#4a3e2e", pants: "#3a4250", eye: "#d8e070", hair: "#2a2a20", wide: 0 },
  corredor: { skin: "#a8b07a", skinD: "#7f8a56", shirt: "#8a2a24", shirtD: "#5e1a16", pants: "#2a2a30", eye: "#ff4a3a", hair: "#3a1a10", wide: -1 },
  tanque: { skin: "#6a7a5a", skinD: "#4a5a3e", shirt: "#4a4a5a", shirtD: "#32323e", pants: "#2a2a2a", eye: "#ffb030", hair: "#1a1a1a", wide: 2 },
};
const BLOOD = "#7a1414";

export function buildZombieCanvas(kind: ZombieKind): HTMLCanvasElement {
  const S = Z_FRAMES.size;
  const cv = document.createElement("canvas");
  cv.width = Z_FRAMES.cols * S; cv.height = Z_FRAMES.rows * S;
  const c = cv.getContext("2d")!;
  const p = PAL[kind];
  const w = p.wide;
  for (let row = 0; row < Z_FRAMES.rows; row++) for (let col = 0; col < Z_FRAMES.cols; col++) {
    const ox = col * S, oy = row * S;
    const r = (x: number, y: number, ww: number, hh: number, color: string) => { c.fillStyle = color; c.fillRect(ox + x, oy + y, ww, hh); };
    if (row === 4) { death(r, p, col); continue; }
    const step = col % 2 === 1 ? 1 : 0;
    const bob = col === 1 || col === 3 ? 1 : 0;
    r(4 - w / 2, 14, 8 + w, 2, "rgba(0,0,0,0.35)");
    // legs
    const lA = col === 1 ? 1 : col === 3 ? -1 : 0;
    r(5 - w / 2, 11 + Math.max(0, lA), 2, 4 - Math.max(0, lA), p.pants);
    r(9 + w / 2, 11 + Math.max(0, -lA), 2, 4 - Math.max(0, -lA), p.pants);
    // body
    r(4 - w / 2, 6 + bob, 8 + w, 6, p.shirt);
    r(4 - w / 2, 10 + bob, 8 + w, 1, p.shirtD);
    r(6, 8 + bob, 2, 2, BLOOD);
    if (row === 0) {
      // arms reaching forward (towards camera)
      r(3 - w / 2, 7 + bob, 2, 4, p.skinD); r(11 + w / 2, 7 + bob, 2, 4, p.skinD);
      r(5, 1 + bob + step, 6, 5, p.skin); r(5, 1 + bob + step, 6, 1, p.hair);
      r(6, 3 + bob + step, 1, 1, p.eye); r(9, 3 + bob + step, 1, 1, p.eye); r(7, 5 + bob + step, 2, 1, BLOOD);
    } else if (row === 1) {
      r(3 - w / 2, 7 + bob, 2, 4, p.skinD); r(11 + w / 2, 7 + bob, 2, 4, p.skinD);
      r(5, 1 + bob + step, 6, 5, p.skinD); r(5, 1 + bob + step, 6, 2, p.hair);
    } else {
      const reach = row === 3 ? [2, 4, 1, 0][col] ?? 0 : 0;
      const lunge = row === 3 ? [0, 1, 0, 0][col] ?? 0 : 0;
      r(5 + lunge, 1 + bob, 6, 5, p.skin); r(5 + lunge, 1 + bob, 6, 1, p.hair);
      r(9 + lunge, 3 + bob, 1, 1, p.eye);
      r(9 + lunge, 5 + bob, 2, 1, row === 3 && col === 1 ? "#1a0a0a" : BLOOD);
      r(9 + w / 2, 7 + bob, 4 + reach, 2, p.skinD);
      r(12 + w / 2 + reach, 7 + bob, 1, 2, p.skin);
    }
  }
  return cv;
}

function death(r: (x: number, y: number, w: number, h: number, c: string) => void, p: Pal, col: number) {
  if (col === 0) { r(4, 14, 8, 2, "rgba(0,0,0,0.35)"); r(5, 11, 2, 4, p.pants); r(9, 11, 2, 4, p.pants); r(4, 7, 8, 5, p.shirt); r(6, 3, 6, 5, p.skin); r(10, 5, 1, 1, "#222"); return; }
  if (col === 1) { r(3, 14, 10, 2, "rgba(0,0,0,0.35)"); r(4, 12, 8, 3, p.pants); r(4, 9, 8, 4, p.shirt); r(6, 6, 6, 4, p.skin); return; }
  r(2, 11, 13, 4, BLOOD);
  r(2, 11, 4, 3, p.pants); r(5, 10, 6, 4, p.shirt); r(10, 10, 4, 4, p.skin); r(11, 11, 1, 1, "#222");
  if (col === 3) { r(1, 13, 3, 2, BLOOD); r(12, 14, 3, 1, BLOOD); }
}

/** Tall props (16x28) drawn as separate sprites so characters can walk behind them. */
export const PROP_H = 28;
export const PROPS = ["tree", "pine", "lamp"] as const;
export function buildPropsCanvas(): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = 16 * PROPS.length; cv.height = PROP_H;
  const c = cv.getContext("2d")!;
  const r = (ox: number, x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(ox + x, y, w, h); };
  const leaf = "#3f6a2e", leafD = "#2c4f22", leafL = "#5f8a3e", trunk = "#5a3f26";
  // tree
  r(0, 3, 25, 11, 3, "rgba(0,0,0,0.3)"); r(0, 7, 17, 3, 10, trunk); r(0, 6, 24, 5, 2, "#4a3320");
  r(0, 1, 4, 14, 13, leafD); r(0, 2, 2, 12, 15, leaf); r(0, 0, 6, 16, 9, leaf); r(0, 3, 1, 9, 2, leaf);
  r(0, 4, 3, 4, 3, leafL); r(0, 10, 6, 2, 2, leafL); r(0, 5, 10, 2, 1, leafL); r(0, 2, 15, 12, 3, leafD); r(0, 11, 11, 1, 1, "#8a7a2a");
  // pine
  r(16, 3, 25, 10, 2, "rgba(0,0,0,0.3)"); r(16, 7, 21, 2, 6, trunk);
  for (let i = 0; i < 10; i++) r(16, 7 - Math.floor(i * 0.7), 1 + i * 2, 2 + Math.floor(i * 1.4), 2, i % 2 ? leafD : "#244a22");
  r(16, 7, 4, 1, 1, leafL); r(16, 5, 10, 1, 1, leafL); r(16, 9, 14, 1, 1, leafL);
  // lamp
  r(32, 6, 26, 5, 2, "rgba(0,0,0,0.3)"); r(32, 7, 4, 2, 23, "#4a4e52"); r(32, 5, 1, 7, 3, "#6a6e72"); r(32, 6, 4, 5, 1, "#d8d0a0"); r(32, 6, 24, 4, 3, "#3a3e42");
  return cv;
}
