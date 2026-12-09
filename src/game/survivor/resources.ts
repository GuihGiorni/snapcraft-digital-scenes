import type { MapKey } from "../world/maps";
import { addItem, type Inventory, type Item } from "./needs";

export interface ResourceSpot { id: string; map: MapKey; x: number; y: number; item: Item; max: number; left: number; emptiedDay: number | null }

/** Loot spots stand on walkable tiles next to the furniture they come from. */
const DEFS: Omit<ResourceSpot, "left" | "emptiedDay">[] = [
  { id: "casa-geladeira", map: "casa", x: 11, y: 3, item: "agua", max: 2 },
  { id: "casa-balcao", map: "casa", x: 12, y: 3, item: "comida", max: 2 },
  { id: "casa-estante", map: "casa", x: 4, y: 3, item: "kit", max: 1 },
  { id: "mercado-freezer-a", map: "mercado", x: 3, y: 3, item: "agua", max: 3 },
  { id: "mercado-freezer-b", map: "mercado", x: 17, y: 3, item: "agua", max: 3 },
  { id: "mercado-corredor-a", map: "mercado", x: 6, y: 5, item: "comida", max: 3 },
  { id: "mercado-corredor-b", map: "mercado", x: 16, y: 5, item: "comida", max: 3 },
  { id: "mercado-caixa", map: "mercado", x: 16, y: 11, item: "kit", max: 1 },
];
export const SPOT_DEFS = DEFS;

export const createSpots = (): ResourceSpot[] => DEFS.map((d) => ({ ...d, left: d.max, emptiedDay: null }));

/** Takes as much as the inventory can hold. A spot left empty remembers the day it ran out. */
export function collect(spot: ResourceSpot, inv: Inventory, day: number): { spot: ResourceSpot; inv: Inventory; taken: number } {
  if (spot.left <= 0) return { spot, inv, taken: 0 };
  const r = addItem(inv, spot.item, spot.left);
  if (r.added === 0) return { spot, inv, taken: 0 };
  const left = spot.left - r.added;
  return { spot: { ...spot, left, emptiedDay: left === 0 ? day : spot.emptiedDay }, inv: r.inv, taken: r.added };
}

/** Restock rule: a spot emptied on one day is full again once a later day begins. */
export function restock(spots: ResourceSpot[], day: number): { spots: ResourceSpot[]; refilled: number } {
  let refilled = 0;
  const out = spots.map((s) => {
    if (s.left === 0 && s.emptiedDay !== null && day > s.emptiedDay) { refilled++; return { ...s, left: s.max, emptiedDay: null }; }
    return s;
  });
  return { spots: out, refilled };
}
