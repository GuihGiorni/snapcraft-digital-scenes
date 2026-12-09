export const ZOMBIE_KINDS = ["comum", "corredor", "tanque"] as const;
export type ZombieKind = (typeof ZOMBIE_KINDS)[number];

export interface ZombieStats {
  label: string;
  hp: number;
  /** px per second */
  walkSpeed: number;
  chaseSpeed: number;
  /** sight distance in tiles (before night/fog modifiers) */
  sight: number;
  /** field of view in degrees */
  fov: number;
  /** multiplier on noise radius */
  hearing: number;
  /** seconds without seeing KAI before giving up the chase */
  loseAfter: number;
  attackRange: number;
  damage: number;
  attackCooldown: number;
  /** 0..1, how much a shove pushes it */
  knockback: number;
  scale: number;
}

/** KAI walks at 62 px/s, so every zombie type can be outrun. */
export const ZOMBIE_STATS: Record<ZombieKind, ZombieStats> = {
  comum: { label: "Zumbi comum", hp: 3, walkSpeed: 12, chaseSpeed: 27, sight: 6, fov: 110, hearing: 1, loseAfter: 4, attackRange: 13, damage: 8, attackCooldown: 1.4, knockback: 1, scale: 1 },
  corredor: { label: "Corredor", hp: 2, walkSpeed: 22, chaseSpeed: 52, sight: 9, fov: 150, hearing: 1.4, loseAfter: 8, attackRange: 13, damage: 6, attackCooldown: 0.9, knockback: 1, scale: 1 },
  tanque: { label: "Tanque", hp: 9, walkSpeed: 10, chaseSpeed: 21, sight: 5, fov: 100, hearing: 0.8, loseAfter: 5, attackRange: 16, damage: 20, attackCooldown: 2.2, knockback: 0.2, scale: 1.25 },
};

export const MAX_ACTIVE_ZOMBIES = 12;
export const INITIAL_WAVE: Record<ZombieKind, number> = { comum: 6, corredor: 2, tanque: 1 };
export const HORDE: ZombieKind[] = ["comum", "comum", "comum", "comum", "corredor"];
export const KAI_MAX_HEALTH = 100;

/** How many of each kind can still be added without passing the cap. */
export function spawnAllowance(active: number, wanted: number, cap = MAX_ACTIVE_ZOMBIES): number {
  return Math.max(0, Math.min(wanted, cap - active));
}
