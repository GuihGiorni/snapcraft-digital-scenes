import type { Inventory, Item } from "./needs";

export const GOALS = ["FLEE", "HEAL", "SEEK_MEDKIT", "DRINK", "SEEK_WATER", "EAT", "SEEK_FOOD", "COLLECT", "SHELTER", "EXPLORE"] as const;
export type Goal = (typeof GOALS)[number];
export const GOAL_LABELS: Record<Goal, string> = {
  FLEE: "FUGINDO", HEAL: "USANDO KIT MÉDICO", SEEK_MEDKIT: "PROCURANDO KIT MÉDICO", DRINK: "BEBENDO ÁGUA", SEEK_WATER: "PROCURANDO ÁGUA",
  EAT: "COMENDO", SEEK_FOOD: "BUSCANDO COMIDA", COLLECT: "COLETANDO RECURSOS", SHELTER: "BUSCANDO ABRIGO", EXPLORE: "EXPLORANDO",
};
/** Lower number = more urgent. */
export const GOAL_PRIORITY: Record<Goal, number> = { FLEE: 0, HEAL: 1, SEEK_MEDKIT: 1, DRINK: 2, SEEK_WATER: 2, EAT: 3, SEEK_FOOD: 3, COLLECT: 4, SHELTER: 5, EXPLORE: 6 };
export const ACTION_ITEM: Partial<Record<Goal, Item>> = { HEAL: "kit", DRINK: "agua", EAT: "comida" };

export const HEALTH_CRITICAL = 35;
export const THIRST_CRITICAL = 65;
export const HUNGER_CRITICAL = 65;
export const LOW_STOCK = 2;

export interface Threat { dist: number; chasing: boolean }
export interface SpotOption { id: string; item: Item; distTiles: number; safe: boolean }
export interface DecideInput { health: number; hunger: number; thirst: number; inv: Inventory; threats: Threat[]; spots: SpotOption[] }
export interface Decision { goal: Goal; reason: string; spotId?: string }

/** Immediate danger: a chaser close by, anything at arm's length, or a group closing in. */
export function inDanger(threats: Threat[]): boolean {
  return threats.some((t) => (t.chasing && t.dist < 8) || t.dist < 3) || threats.filter((t) => t.dist < 8).length >= 3;
}

function nearestSafe(spots: SpotOption[], item: Item): SpotOption | undefined {
  return spots.filter((s) => s.item === item && s.safe).sort((a, b) => a.distTiles - b.distTiles)[0];
}

/** Priority rules, no language model: danger, health, thirst, hunger, stocking up, exploring. */
export function decide(i: DecideInput): Decision {
  if (inDanger(i.threats)) {
    // A quick bandage is worth it while nothing is within arm's reach.
    if (i.health <= HEALTH_CRITICAL && i.inv.kit > 0 && !i.threats.some((t) => t.dist < 2.5)) return { goal: "HEAL", reason: "Saúde crítica, curando antes de seguir fugindo" };
    const near = i.threats.filter((t) => t.dist < 8).length, ch = i.threats.filter((t) => t.chasing && t.dist < 12).length;
    return { goal: "FLEE", reason: `${near} zumbi(s) perto, ${ch} perseguindo` };
  }
  const need = (crit: boolean, item: Item, use: Goal, seek: Goal, what: string): Decision | null => {
    if (!crit) return null;
    if (i.inv[item] > 0) return { goal: use, reason: `${what} crítica, tem no inventário` };
    const s = nearestSafe(i.spots, item);
    if (s) return { goal: seek, reason: `${what} crítica, ponto seguro a ${Math.round(s.distTiles)} blocos`, spotId: s.id };
    return { goal: "SHELTER", reason: `${what} crítica, nenhum ponto seguro disponível agora` };
  };
  const r = need(i.health <= HEALTH_CRITICAL, "kit", "HEAL", "SEEK_MEDKIT", "Saúde")
    ?? need(i.thirst >= THIRST_CRITICAL, "agua", "DRINK", "SEEK_WATER", "Sede")
    ?? need(i.hunger >= HUNGER_CRITICAL, "comida", "EAT", "SEEK_FOOD", "Fome");
  if (r) return r;
  const low = (["agua", "comida", "kit"] as const)
    .filter((it) => i.inv[it] < LOW_STOCK)
    .map((it) => nearestSafe(i.spots, it))
    .filter((s): s is SpotOption => !!s)
    .sort((a, b) => a.distTiles - b.distTiles)[0];
  if (low) return { goal: "COLLECT", reason: `Estoque baixo de ${low.item === "kit" ? "kits" : low.item}, oportunidade segura`, spotId: low.id };
  return { goal: "EXPLORE", reason: "Necessidades sob controle" };
}

/** Hysteresis so KAI does not flip between goals every tick. */
export function shouldSwitch(cur: Decision, next: Decision, heldMs: number, curDone: boolean): boolean {
  if (cur.goal === next.goal && cur.spotId === next.spotId) return false;
  if (curDone || next.goal === "FLEE") return true;
  if (GOAL_PRIORITY[next.goal] < GOAL_PRIORITY[cur.goal]) return true;
  return heldMs >= 2500;
}
