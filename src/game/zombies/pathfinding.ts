export interface Pt { x: number; y: number }
export type Blocked = (x: number, y: number) => boolean;

const DIRS: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

/** A* on the tile grid, 8 directions without cutting corners. Returns the tiles after start, or null. */
export function findPath(w: number, h: number, blocked: Blocked, s: Pt, g: Pt, maxExpand = 2500): Pt[] | null {
  if (s.x === g.x && s.y === g.y) return [];
  if (g.x < 0 || g.y < 0 || g.x >= w || g.y >= h || blocked(g.x, g.y)) return null;
  const N = w * h, idx = (x: number, y: number) => y * w + x;
  const gs = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const heap: [number, number][] = [];
  const push = (f: number, i: number) => { heap.push([f, i]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p]![0] <= heap[c]![0]) break; [heap[p], heap[c]] = [heap[c]!, heap[p]!]; c = p; } };
  const pop = () => { const top = heap[0]!; const last = heap.pop()!; if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = c * 2 + 1, r = l + 1; let m = c; if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l; if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c]!, heap[m]!]; c = m; } } return top; };
  const hfn = (x: number, y: number) => { const dx = Math.abs(x - g.x), dy = Math.abs(y - g.y); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  const si = idx(s.x, s.y), gi = idx(g.x, g.y);
  gs[si] = 0; push(hfn(s.x, s.y), si);
  let expanded = 0;
  while (heap.length) {
    const [, cur] = pop();
    if (closed[cur]) continue;
    if (cur === gi) break;
    closed[cur] = 1;
    if (++expanded > maxExpand) return null;
    const cx = cur % w, cy = (cur - cx) / w;
    for (const [dx, dy, cost] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || blocked(nx, ny)) continue;
      if (dx && dy && (blocked(cx + dx, cy) || blocked(cx, cy + dy))) continue;
      const ni = idx(nx, ny);
      if (closed[ni]) continue;
      const ng = gs[cur]! + cost;
      if (ng < gs[ni]!) { gs[ni] = ng; from[ni] = cur; push(ng + hfn(nx, ny), ni); }
    }
  }
  if (from[gi] === -1) return null;
  const out: Pt[] = [];
  for (let c = gi; c !== si; c = from[c]!) out.push({ x: c % w, y: Math.floor(c / w) });
  return out.reverse();
}

/** Small LRU cache with expiry so several zombies heading to the same spot reuse one search. */
export class PathCache {
  private map = new Map<string, { at: number; path: Pt[] | null }>();
  computed = 0;
  constructor(private w: number, private h: number, private blocked: Blocked, private ttlMs = 2000, private size = 64) {}
  get(s: Pt, g: Pt, now: number): Pt[] | null {
    const k = `${s.x},${s.y}>${g.x},${g.y}`;
    const hit = this.map.get(k);
    if (hit && now - hit.at < this.ttlMs) { this.map.delete(k); this.map.set(k, hit); return hit.path ? hit.path.slice() : null; }
    const path = findPath(this.w, this.h, this.blocked, s, g);
    this.computed++;
    this.map.set(k, { at: now, path });
    if (this.map.size > this.size) { const first = this.map.keys().next().value; if (first !== undefined) this.map.delete(first); }
    return path ? path.slice() : null;
  }
}
