import type { ZombieStats } from "./config";
import type { Pt } from "./pathfinding";

export const ZOMBIE_STATES = ["IDLE", "WANDER", "INVESTIGATE", "CHASE", "ATTACK", "SEARCH", "RETURN"] as const;
export type ZState = (typeof ZOMBIE_STATES)[number];

export interface Brain { state: ZState; timer: number; lost: number; home: Pt; goal: Pt | null; lastKnown: Pt | null }
export interface Sense { sees: boolean; target: Pt; distPx: number; heard: Pt | null; atGoal: boolean; tile: Pt }
export interface ThinkCtx { stats: ZombieStats; dt: number; rnd: () => number; pickNear: (c: Pt, r: number) => Pt | null }
export type BrainEvent = "detected" | "lost";

export function newBrain(home: Pt): Brain {
  return { state: "IDLE", timer: 1, lost: 0, home, goal: null, lastKnown: null };
}

const LEASH = 9;

/** Pure state machine step. No language model: rules only. */
export function think(b: Brain, s: Sense, c: ThinkCtx): { brain: Brain; event?: BrainEvent } {
  const n: Brain = { ...b, timer: b.timer - c.dt };
  if (s.sees) {
    n.lastKnown = s.target; n.lost = 0; n.goal = s.target;
    n.state = s.distPx <= c.stats.attackRange ? "ATTACK" : "CHASE";
    return b.state === "CHASE" || b.state === "ATTACK" ? { brain: n } : { brain: n, event: "detected" };
  }
  if (b.state === "CHASE" || b.state === "ATTACK") {
    n.state = "CHASE"; n.lost = b.lost + c.dt; n.goal = n.lastKnown;
    if (n.lost >= c.stats.loseAfter || (s.atGoal && n.lost > 1.5)) {
      n.state = "SEARCH"; n.timer = 5 + c.rnd() * 3; n.goal = null;
      return { brain: n, event: "lost" };
    }
    return { brain: n };
  }
  if (s.heard) {
    n.state = "INVESTIGATE"; n.goal = s.heard; n.lastKnown = s.heard; n.timer = 10;
    return { brain: n };
  }
  switch (b.state) {
    case "IDLE":
      if (n.timer <= 0) { n.state = "WANDER"; n.goal = c.pickNear(b.home, 5); n.timer = 12; }
      break;
    case "WANDER":
      if (s.atGoal || n.timer <= 0 || !n.goal) { n.state = "IDLE"; n.goal = null; n.timer = 1.5 + c.rnd() * 3; }
      else if (Math.max(Math.abs(s.tile.x - b.home.x), Math.abs(s.tile.y - b.home.y)) > LEASH) { n.state = "RETURN"; n.goal = b.home; n.timer = 30; }
      break;
    case "INVESTIGATE":
      if (s.atGoal || n.timer <= 0) { n.state = "SEARCH"; n.timer = 4 + c.rnd() * 2; n.goal = null; }
      break;
    case "SEARCH":
      if (n.timer <= 0) { n.state = "RETURN"; n.goal = b.home; n.timer = 30; }
      else if (!n.goal || s.atGoal) n.goal = c.pickNear(n.lastKnown ?? s.tile, 3);
      break;
    case "RETURN":
      if (s.atGoal || n.timer <= 0) { n.state = "IDLE"; n.goal = null; n.timer = 1 + c.rnd() * 3; }
      break;
  }
  return { brain: n };
}
