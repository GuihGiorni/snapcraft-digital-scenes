/** Tile indices in the generated 16x16 tileset. Order = position in the tileset texture. */
export const T = {
  GRASS: 0, GRASS2: 1, GRASS3: 2, DIRT: 3, ROAD: 4, ROAD_LINE_H: 5, ROAD_LINE_V: 6, ROAD_CRACK: 7,
  SIDEWALK: 8, FLOOR_WOOD: 9, FLOOR_TILE: 10, FLOOR_HOSP: 11, RUG: 12, STAIN: 13, PARKING: 14, GRAVEL: 15,
  ROOF_RED: 16, ROOF_RED_EDGE: 17, ROOF_BLUE: 18, ROOF_BLUE_EDGE: 19, ROOF_GRAY: 20, ROOF_GRAY_EDGE: 21,
  ROOF_WHITE: 22, ROOF_WHITE_EDGE: 23, ROOF_GREEN: 24, ROOF_GREEN_EDGE: 25,
  WALL_PLASTER: 26, WALL_PLASTER_WIN: 27, WALL_WHITE: 28, WALL_WHITE_WIN: 29, WALL_BRICK: 30, WALL_SHOP_WIN: 31,
  DOOR: 32, DOOR_LOCKED: 33, SIGN_RED_CROSS: 34, SIGN_GREEN_CROSS: 35, SIGN_CART: 36,
  FENCE_H: 37, FENCE_V: 38, STONE_WALL: 39, TREE: 40, PINE: 41, BUSH: 42,
  CAR_RED_L: 43, CAR_RED_R: 44, CAR_BLUE_L: 45, CAR_BLUE_R: 46, AMBULANCE_L: 47, AMBULANCE_R: 48,
  BARREL: 49, CRATE: 50, TRASH: 51, DEBRIS: 52, SANDBAG: 53, TENT_L: 54, TENT_R: 55, CAMPFIRE: 56,
  INT_WALL: 57, INT_WALL_TOP: 58, SHELF: 59, COUNTER: 60, BED_TOP: 61, BED_BOTTOM: 62, TABLE: 63, FRIDGE: 64,
  EXIT: 65, CART: 66, SOFA: 67, BROKEN_WIN: 68, HYDRANT: 69, LAMP: 70,
} as const;
export type TileId = (typeof T)[keyof typeof T];
export const TILE_COUNT = 71;
export const EMPTY = -1;

/** Object-layer tiles that are walkable (everything else on that layer blocks). */
export const WALKABLE_OBJECTS: ReadonlySet<number> = new Set([T.DOOR, T.EXIT, T.TRASH, T.STAIN, T.RUG, T.DEBRIS]);

export const SOLID_TILES: number[] = Array.from({ length: TILE_COUNT }, (_, i) => i).filter(
  (i) => i >= T.ROOF_RED && !WALKABLE_OBJECTS.has(i),
);
