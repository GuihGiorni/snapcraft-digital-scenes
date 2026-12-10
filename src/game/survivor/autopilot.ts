import { buildMap, isBlocked, type GameMap, type MapKey } from "../world/maps";
import { findPath, type Pt } from "../zombies/pathfinding";
import { ACTION_ITEM, decide, shouldSwitch, type Decision, type SpotOption, type Threat } from "./decide";
import type { Inventory, Item, Needs } from "./needs";
import type { ResourceSpot } from "./resources";

const TS = 16;
const BAN_MS = 30000;
let cityCache: GameMap | null = null;
const city = () => (cityCache ??= buildMap("cidade"));

/** x < 0 means "anywhere on that map". */
export interface Target { map: MapKey; x: number; y: number }
export interface ThreatPos { x: number; y: number; chasing: boolean }
export interface AutoView {
  map: GameMap; x: number; feetY: number; now: number;
  /** Zombies KAI can meet right now (empty indoors). */
  threats: ThreatPos[];
  /** Every zombie in the city, used to judge whether a building's door is safe. */
  cityThreats: ThreatPos[];
}
export interface AutoOut { vx: number; vy: number; use?: Item; changed?: Decision }

/** Turns survival decisions into movement: picks targets, runs A* sparingly, follows the path, detects stuck and gives up on bad targets. */
export class Autopilot {
  decision: Decision = { goal: "EXPLORE", reason: "Começando" };
  target: Target | null = null;
  pathsComputed = 0;
  private since = 0;
  private decideAt = 0;
  private path: Pt[] = [];
  private pathKey = "";
  private repathAt = 0;
  private prog = { x: 0, y: 0, at: 0 };
  private stuck = 0;
  private done = false;
  private fleeUntil = 0;
  private ban = new Map<string, number>();
  private now = 0;

  constructor(private rnd: () => number = Math.random) {}

  reset() {
    this.decision = { goal: "EXPLORE", reason: "Começando" };
    this.target = null; this.path = []; this.pathKey = ""; this.done = false; this.ban.clear(); this.decideAt = 0;
  }

  private banned(k: string, now: number) { const t = this.ban.get(k); return t !== undefined && t > now; }

  /** Point in city coordinates where a spot is reached from outside (the building door). */
  private cityPoint(s: { map: MapKey; x: number; y: number }): Pt {
    if (s.map === "cidade") return s;
    const d = city().doors.find((d) => d.to === s.map);
    return d ? { x: d.x, y: d.y } : { x: 0, y: 0 };
  }

  private spotOption(v: AutoView, tile: Pt, s: ResourceSpot): SpotOption {
    let dist: number;
    if (s.map === v.map.key) dist = Math.hypot(s.x - tile.x, s.y - tile.y);
    else if (v.map.key === "cidade") { const p = this.cityPoint(s); dist = Math.hypot(p.x - tile.x, p.y - tile.y) + 8; }
    else dist = 30;
    const p = this.cityPoint(s);
    const near = v.cityThreats.filter((t) => Math.hypot(t.x / TS - p.x, (t.y / TS) - p.y) < 6);
    // Inside the same building there is nothing between KAI and the spot.
    const safe = (s.map === v.map.key && v.map.indoor) || (near.length < 2 && !near.some((t) => t.chasing || Math.hypot(t.x / TS - p.x, t.y / TS - p.y) < 3));
    return { id: s.id, item: s.item, distTiles: dist, safe };
  }

  tick(v: AutoView, needs: Needs, inv: Inventory, spots: ResourceSpot[]): AutoOut {
    const out: AutoOut = { vx: 0, vy: 0 };
    this.now = v.now;
    for (const [key, until] of this.ban) if (until <= v.now) this.ban.delete(key);
    const tile = { x: Math.floor(v.x / TS), y: Math.floor(v.feetY / TS) };
    if (v.now >= this.decideAt) {
      this.decideAt = v.now + 250;
      const threats: Threat[] = v.threats.map((t) => ({ dist: Math.hypot(t.x - v.x, t.y - v.feetY) / TS, chasing: t.chasing }));
      const options = spots.filter((s) => s.left > 0 && !this.banned(`spot:${s.id}`, v.now)).map((s) => this.spotOption(v, tile, s));
      let d = decide({ health: needs.health, hunger: needs.hunger, thirst: needs.thirst, inv, threats, spots: options });
      // Keep running a little after the danger fades instead of turning back at once.
      if (d.goal === "FLEE") this.fleeUntil = v.now + 2000;
      else if (this.decision.goal === "FLEE" && v.now < this.fleeUntil) d = this.decision;
      const use = ACTION_ITEM[d.goal];
      if (use) { out.use = use; this.decideAt = v.now; return out; }
      if (shouldSwitch(this.decision, d, v.now - this.since, this.done)) {
        this.decision = d; this.since = v.now; this.target = null; this.path = []; this.pathKey = ""; this.done = false; this.stuck = 0;
        out.changed = d;
      } else if (d.goal === this.decision.goal) this.decision = { ...this.decision, reason: d.reason };
    }
    if (this.done) return out;
    if (!this.target) { this.target = this.pickTarget(v, tile, spots); this.done = false; }
    const t = this.target;
    if (!t) return out;
    // Arrived?
    if (t.map === v.map.key && (t.x < 0 || (t.x === tile.x && t.y === tile.y))) { this.arrive(); return out; }
    const goal = this.localGoal(v.map, t);
    if (!goal) { this.fail(t); return out; }
    const key = `${v.map.key}:${goal.x},${goal.y}`;
    if (key !== this.pathKey || v.now >= this.repathAt) {
      const p = findPath(v.map.w, v.map.h, (x, y) => isBlocked(v.map, x, y), tile, goal, 4000);
      this.pathsComputed++;
      this.pathKey = key;
      this.repathAt = v.now + (this.decision.goal === "FLEE" ? 700 : 2000);
      if (!p) { this.fail(t); return out; }
      this.path = p;
      if (this.prog.at === 0) this.prog = { x: v.x, y: v.feetY, at: v.now };
    }
    while (this.path.length) {
      const w = this.path[0]!;
      if (Math.abs(w.x * TS + 8 - v.x) <= 3 && Math.abs(w.y * TS + 8 - v.feetY) <= 3) this.path.shift(); else break;
    }
    const w = this.path[0];
    if (!w) { if (t.map === v.map.key) this.arrive(); return out; }
    const dx = w.x * TS + 8 - v.x, dy = w.y * TS + 8 - v.feetY;
    out.vx = Math.abs(dx) > 2 ? Math.sign(dx) : 0;
    out.vy = Math.abs(dy) > 2 ? Math.sign(dy) : 0;
    // Stuck detection: barely moved for a while -> repath, then give up on the target.
    if (v.now - this.prog.at > 1200) {
      if (Math.hypot(v.x - this.prog.x, v.feetY - this.prog.y) < 4) {
        this.stuck++; this.repathAt = 0;
        if (this.stuck >= 3) this.fail(t);
      } else this.stuck = 0;
      this.prog = { x: v.x, y: v.feetY, at: v.now };
    }
    return out;
  }

  private arrive() {
    this.path = [];
    if (this.decision.goal === "EXPLORE" || this.decision.goal === "FLEE") this.target = null; // pick a fresh point next frame
    else this.done = true;
  }

  private fail(t: Target) {
    const now = this.now;
    if (this.decision.spotId) this.ban.set(`spot:${this.decision.spotId}`, now + BAN_MS);
    else this.ban.set(`tile:${t.map}:${t.x},${t.y}`, now + BAN_MS);
    this.target = null; this.path = []; this.pathKey = ""; this.stuck = 0;
    // Spot and shelter goals wait for a new decision; roaming goals just pick another point.
    this.done = !!this.decision.spotId || this.decision.goal === "SHELTER";
  }

  /** Where to walk on the current map: the target itself, or the door that leads towards its map. */
  private localGoal(m: GameMap, t: Target): Pt | null {
    if (t.map === m.key) return t.x < 0 ? null : t;
    const d = m.doors.find((d) => d.to === t.map) ?? m.doors.find((d) => d.to === "cidade") ?? m.doors[0];
    return d ? { x: d.x, y: d.y } : null;
  }

  private pickTarget(v: AutoView, tile: Pt, spots: ResourceSpot[]): Target | null {
    const g = this.decision.goal;
    if (this.decision.spotId) {
      const s = spots.find((s) => s.id === this.decision.spotId);
      return s ? { map: s.map, x: s.x, y: s.y } : null;
    }
    if (g === "FLEE") return this.fleeTarget(v, tile);
    if (g === "SHELTER") {
      if (v.map.indoor) return { map: v.map.key, x: -1, y: -1 };
      const d = [...v.map.doors].sort((a, b) => Math.hypot(a.x - tile.x, a.y - tile.y) - Math.hypot(b.x - tile.x, b.y - tile.y))[0];
      return d ? { map: d.to, x: -1, y: -1 } : null;
    }
    if (v.map.indoor) return { map: "cidade", x: -1, y: -1 };
    for (let i = 0; i < 24; i++) {
      const a = this.rnd() * Math.PI * 2, r = 6 + this.rnd() * 9;
      const x = Math.round(tile.x + Math.cos(a) * r), y = Math.round(tile.y + Math.sin(a) * r);
      if (isBlocked(v.map, x, y) || this.banned(`tile:${v.map.key}:${x},${y}`, v.now)) continue;
      if (v.threats.some((t) => Math.hypot(t.x / TS - x, t.y / TS - y) < 6)) continue;
      return { map: v.map.key, x, y };
    }
    return null;
  }

  /** Scores spots around KAI by distance from the nearest zombie; building doors get a bonus because zombies stay outside. */
  private fleeTarget(v: AutoView, tile: Pt): Target | null {
    if (v.map.indoor) return { map: v.map.key, x: -1, y: -1 };
    const cands: { p: Pt; s: number }[] = [];
    const score = (x: number, y: number) => {
      let m = 20;
      for (const t of v.threats) m = Math.min(m, Math.hypot(t.x / TS - x, t.y / TS - y));
      // Map edges are dead ends.
      const edge = Math.min(x, y, v.map.w - 1 - x, v.map.h - 1 - y);
      return m - Math.max(0, 5 - edge);
    };
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      for (const r of [5, 8]) {
        const x = Math.round(tile.x + Math.cos(a) * r), y = Math.round(tile.y + Math.sin(a) * r);
        if (!isBlocked(v.map, x, y) && !this.banned(`tile:${v.map.key}:${x},${y}`, v.now)) cands.push({ p: { x, y }, s: score(x, y) });
      }
    }
    for (const d of v.map.doors) if (Math.hypot(d.x - tile.x, d.y - tile.y) < 14) cands.push({ p: { x: d.x, y: d.y }, s: score(d.x, d.y) + 8 });
    cands.sort((a, b) => b.s - a.s);
    for (const c of cands.slice(0, 3)) {
      if (findPath(v.map.w, v.map.h, (x, y) => isBlocked(v.map, x, y), tile, c.p, 1500)) {
        this.pathsComputed++;
        const door = v.map.doors.find((d) => d.x === c.p.x && d.y === c.p.y);
        return door ? { map: door.to, x: -1, y: -1 } : { map: v.map.key, ...c.p };
      }
    }
    return null;
  }
}
