export const ITEMS = ["comida", "agua", "kit"] as const;
export type Item = (typeof ITEMS)[number];
export const ITEM_LABELS: Record<Item, string> = { comida: "Comida", agua: "Água", kit: "Kit médico" };
export type Inventory = Record<Item, number>;

export const INV_MAX = 6;
/** Need points gained per real second (0 = satisfied, 100 = desperate). */
export const HUNGER_PER_SEC = 0.18;
export const THIRST_PER_SEC = 0.26;
export const FOOD_RELIEF = 45;
export const WATER_RELIEF = 50;
export const MEDKIT_HEAL = 40;

export interface Needs { health: number; hunger: number; thirst: number }

export const emptyInventory = (): Inventory => ({ comida: 0, agua: 0, kit: 0 });

export function tickNeeds(n: Needs, dt: number): Needs {
  return { health: n.health, hunger: Math.min(100, n.hunger + HUNGER_PER_SEC * dt), thirst: Math.min(100, n.thirst + THIRST_PER_SEC * dt) };
}

/** Consumes one item if there is one. Food lowers hunger, water lowers thirst, a medkit restores health. */
export function useItem(n: Needs, inv: Inventory, item: Item, maxHealth: number): { needs: Needs; inv: Inventory; used: boolean } {
  if (inv[item] <= 0) return { needs: n, inv, used: false };
  const next = { ...n };
  if (item === "comida") next.hunger = Math.max(0, n.hunger - FOOD_RELIEF);
  else if (item === "agua") next.thirst = Math.max(0, n.thirst - WATER_RELIEF);
  else next.health = Math.min(maxHealth, n.health + MEDKIT_HEAL);
  return { needs: next, inv: { ...inv, [item]: inv[item] - 1 }, used: true };
}

export function addItem(inv: Inventory, item: Item, qty: number): { inv: Inventory; added: number } {
  const added = Math.max(0, Math.min(qty, INV_MAX - inv[item]));
  return { inv: { ...inv, [item]: inv[item] + added }, added };
}
