import type Phaser from "phaser";
import type { GameMap } from "../world/maps";
import { isBlocked } from "../world/maps";
import type { Weather } from "../world/weather";
import { newBrain, think, type Brain } from "./brain";
import { HORDE, INITIAL_WAVE, MAX_ACTIVE_ZOMBIES, spawnAllowance, ZOMBIE_KINDS, ZOMBIE_STATS, type ZombieKind, type ZombieStats } from "./config";
import type { NoiseSystem } from "./noise";
import { PathCache, type Pt } from "./pathfinding";
import { canSee, sightRange, type SightEnv } from "./perception";
import { buildZombieCanvas, Z_FRAMES } from "./sprites";

const TS = 16;
const FEET = 4;
const PATH_BUDGET_PER_FRAME = 2;

interface Zombie {
  id: number;
  kind: ZombieKind;
  stats: ZombieStats;
  hp: number;
  sprite: Phaser.Physics.Arcade.Sprite;
  brain: Brain;
  sees: boolean;
  path: Pt[];
  pathGoal: string;
  repathAt: number;
  unreachable: boolean;
  thinkAt: number;
  lastThink: number;
  facing: number;
  attackCd: number;
  dead: boolean;
  knockT: number;
  knockVx: number;
  knockVy: number;
  stuckAt: number;
  stuckX: number;
  stuckY: number;
}

export type ZombieEvent =
  | { type: "zombie_detected"; zombie: ZombieKind }
  | { type: "zombie_killed"; zombie: ZombieKind }
  | { type: "kai_chased"; count: number }
  | { type: "kai_escaped" }
  | { type: "horde_near"; count: number };

export interface PlayerInfo { x: number; y: number; feetY: number; alive: boolean }

/** Owns every zombie: spawning, cap, staggered AI, A* with cache and budget, attacks and debug drawing. */
export class ZombieManager {
  private list: Zombie[] = [];
  private nextId = 1;
  private group: Phaser.Physics.Arcade.Group;
  private colliders: Phaser.Physics.Arcade.Collider[] = [];
  private map: GameMap | null = null;
  private paths: PathCache | null = null;
  private active = false;
  private debug: Phaser.GameObjects.Graphics;
  private initialDone = false;
  private chaseStart = 0;
  private chasedSent = false;
  private chaseEpisode = false;
  private zeroSince = 0;
  private hordeCooldownUntil = 0;
  ai = true;
  showFov = false;
  showPaths = false;
  onHitPlayer: (dmg: number, fromX: number, fromY: number, kind: ZombieKind) => void = () => {};

  constructor(private scene: Phaser.Scene, private emit: (e: ZombieEvent) => void) {
    for (const k of ZOMBIE_KINDS) this.makeAnims(k);
    this.group = scene.physics.add.group();
    this.debug = scene.add.graphics().setDepth(49);
  }

  private makeAnims(kind: ZombieKind) {
    const tx = this.scene.textures;
    const key = `z-${kind}`;
    if (!tx.exists(key)) {
      const t = tx.addCanvas(key, buildZombieCanvas(kind))!;
      const S = Z_FRAMES.size;
      for (let i = 0; i < Z_FRAMES.cols * Z_FRAMES.rows; i++) t.add(i, 0, (i % Z_FRAMES.cols) * S, Math.floor(i / Z_FRAMES.cols) * S, S, S);
    }
    const a = this.scene.anims;
    const fr = (row: number, cols: number[]) => cols.map((c) => ({ key, frame: row * Z_FRAMES.cols + c }));
    const rate = kind === "corredor" ? 10 : kind === "tanque" ? 4 : 5;
    if (!a.exists(`${key}-down`)) {
      a.create({ key: `${key}-down`, frames: fr(0, [0, 1, 2, 3]), frameRate: rate, repeat: -1 });
      a.create({ key: `${key}-up`, frames: fr(1, [0, 1, 2, 3]), frameRate: rate, repeat: -1 });
      a.create({ key: `${key}-side`, frames: fr(2, [0, 1, 2, 3]), frameRate: rate, repeat: -1 });
      a.create({ key: `${key}-idle`, frames: fr(0, [0, 0, 2]), frameRate: 2, repeat: -1 });
      a.create({ key: `${key}-attack`, frames: fr(3, [0, 1, 2, 3]), frameRate: 12, repeat: 0 });
      a.create({ key: `${key}-die`, frames: fr(4, [0, 1, 2, 3]), frameRate: 7, repeat: 0 });
    }
  }

  get count() { return this.list.filter((z) => !z.dead).length; }
  get chasing() { return this.list.filter((z) => !z.dead && (z.brain.state === "CHASE" || z.brain.state === "ATTACK")).length; }
  /** Feet positions of living zombies (city coordinates) for KAI's survival brain. */
  threats(): { x: number; y: number; chasing: boolean }[] {
    const out: { x: number; y: number; chasing: boolean }[] = [];
    for (const z of this.list) if (!z.dead) out.push({ x: z.sprite.x, y: z.sprite.y + FEET, chasing: z.brain.state === "CHASE" || z.brain.state === "ATTACK" });
    return out;
  }
  get isActive() { return this.active; }
  get pathsComputed() { return this.paths?.computed ?? 0; }

  /** Zombies live in the city; on other maps they are hidden and paused. */
  setMap(map: GameMap, layer: Phaser.Tilemaps.TilemapLayer | null) {
    this.colliders.forEach((c) => c.destroy());
    this.colliders = [];
    const city = map.key === "cidade";
    if (city) {
      this.map = map;
      this.paths = new PathCache(map.w, map.h, (x, y) => isBlocked(map, x, y));
      if (layer) this.colliders.push(this.scene.physics.add.collider(this.group, layer));
      this.colliders.push(this.scene.physics.add.collider(this.group, this.group));
    } else if (this.active && this.chaseEpisode) {
      this.endEpisode();
    }
    this.active = city;
    for (const z of this.list) { z.sprite.setVisible(city); if (z.sprite.body) (z.sprite.body as Phaser.Physics.Arcade.Body).enable = city && !z.dead; }
    if (!city) this.debug.clear();
  }

  spawnInitial(player: Pt) {
    if (this.initialDone) return;
    this.initialDone = true;
    for (const k of ZOMBIE_KINDS) for (let i = 0; i < INITIAL_WAVE[k]; i++) this.spawn(k, player, 12, 40);
  }

  /** Random walkable spot between minD and maxD tiles from the player, spread from other zombies. */
  private pickSpawn(player: Pt, minD: number, maxD: number): Pt | null {
    const m = this.map;
    if (!m) return null;
    const pt = { x: Math.floor(player.x / TS), y: Math.floor(player.y / TS) };
    for (let i = 0; i < 80; i++) {
      const a = Math.random() * Math.PI * 2, d = minD + Math.random() * (maxD - minD);
      const x = Math.round(pt.x + Math.cos(a) * d), y = Math.round(pt.y + Math.sin(a) * d);
      if (x < 2 || y < 2 || x >= m.w - 2 || y >= m.h - 2 || isBlocked(m, x, y)) continue;
      if (this.list.some((z) => !z.dead && Math.hypot(z.sprite.x / TS - x, z.sprite.y / TS - y) < 3)) continue;
      return { x, y };
    }
    return null;
  }

  spawn(kind: ZombieKind, player: Pt, minD = 8, maxD = 13): boolean {
    if (!this.map || spawnAllowance(this.count, 1) === 0) return false;
    const t = this.pickSpawn(player, minD, maxD);
    if (!t) return false;
    const stats = ZOMBIE_STATS[kind];
    const s = this.scene.physics.add.sprite(t.x * TS + 8, t.y * TS + 8 - FEET, `z-${kind}`, 0);
    this.group.add(s);
    s.setScale(stats.scale);
    const body = s.body as Phaser.Physics.Arcade.Body;
    body.setSize(8, 5).setOffset(4, 10);
    body.setCollideWorldBounds(true);
    s.setVisible(this.active);
    body.enable = this.active;
    s.anims.play(`z-${kind}-idle`);
    const now = this.scene.time.now;
    this.list.push({
      id: this.nextId++, kind, stats, hp: stats.hp, sprite: s, brain: newBrain(t), sees: false, path: [], pathGoal: "", repathAt: 0, unreachable: false,
      thinkAt: now + Math.random() * 400, lastThink: now, facing: Math.random() * Math.PI * 2, attackCd: 0, dead: false,
      knockT: 0, knockVx: 0, knockVy: 0, stuckAt: now + 1000, stuckX: s.x, stuckY: s.y,
    });
    return true;
  }

  horde(player: Pt): number {
    let n = 0;
    for (const k of HORDE) if (this.spawn(k, player, 13, 18)) n++;
    return n;
  }

  clear() {
    for (const z of this.list) z.sprite.destroy();
    this.list = [];
    this.debug.clear();
    if (this.chaseEpisode) this.endEpisode();
  }

  private endEpisode() {
    this.chaseEpisode = false; this.chasedSent = false;
    this.emit({ type: "kai_escaped" });
  }

  /** KAI's shove: hits every zombie in a small arc in front of him. Returns hits. */
  shove(px: number, py: number, dirX: number, dirY: number): number {
    if (!this.active) return 0;
    const cx = px + dirX * 9, cy = py + dirY * 9;
    let hits = 0;
    for (const z of this.list) {
      if (z.dead) continue;
      const d = Math.hypot(z.sprite.x - cx, z.sprite.y - cy);
      if (d > 14 * Math.max(1, z.stats.scale)) continue;
      hits++;
      z.hp -= 1;
      const a = Math.atan2(z.sprite.y - py, z.sprite.x - px);
      const f = 130 * z.stats.knockback + 20;
      z.knockVx = Math.cos(a) * f; z.knockVy = Math.sin(a) * f; z.knockT = 0.18;
      z.attackCd = Math.max(z.attackCd, 0.6);
      z.sprite.setTint(0xffffff).setTintMode(1); // 1 = Phaser.TintModes.FILL
      this.scene.time.delayedCall(90, () => { if (z.sprite.active) z.sprite.clearTint().setTintMode(0); });
      // Being hit makes it notice KAI.
      z.brain = { ...z.brain, state: "CHASE", lastKnown: { x: Math.floor(px / TS), y: Math.floor((py + 6) / TS) }, lost: 0 };
      if (z.hp <= 0) this.kill(z);
    }
    return hits;
  }

  private kill(z: Zombie) {
    z.dead = true;
    z.sprite.setVelocity(0, 0);
    (z.sprite.body as Phaser.Physics.Arcade.Body).enable = false;
    z.sprite.anims.play(`z-${z.kind}-die`);
    z.sprite.setDepth(1.5);
    this.emit({ type: "zombie_killed", zombie: z.kind });
    this.scene.tweens.add({ targets: z.sprite, alpha: 0, delay: 4000, duration: 800, onComplete: () => {
      z.sprite.destroy();
      this.list = this.list.filter((o) => o !== z);
    } });
  }

  private pickNear(c: Pt, r: number): Pt | null {
    const m = this.map;
    if (!m) return null;
    for (let i = 0; i < 12; i++) {
      const x = c.x + Math.round((Math.random() * 2 - 1) * r), y = c.y + Math.round((Math.random() * 2 - 1) * r);
      if (!isBlocked(m, x, y)) return { x, y };
    }
    return null;
  }

  update(dt: number, player: PlayerInfo, env: SightEnv & { weather: Weather }, noise: NoiseSystem) {
    if (!this.active || !this.map) return;
    const now = this.scene.time.now;
    const m = this.map;
    const ptile = { x: Math.floor(player.x / TS), y: Math.floor(player.feetY / TS) };
    let budget = PATH_BUDGET_PER_FRAME;
    let near = 0;
    // Zombies off camera keep thinking and moving, but skip animation work nobody sees.
    const v = this.scene.cameras.main.worldView, PAD = 24;
    const onScreen = (x: number, y: number) => x > v.x - PAD && x < v.right + PAD && y > v.y - PAD && y < v.bottom + PAD;

    for (const z of this.list) {
      if (z.dead) continue;
      const s = z.sprite;
      const fx = s.x, fy = s.y + FEET;
      const tile = { x: Math.floor(fx / TS), y: Math.floor(fy / TS) };
      const dist = Math.hypot(player.x - fx, player.feetY - fy);
      if (dist < TS * 10) near++;
      z.attackCd -= dt;
      const seen = onScreen(s.x, s.y);
      if (!seen) { if (!s.anims.isPaused) s.anims.pause(); }
      else if (s.anims.isPaused) s.anims.resume();

      // Think (staggered; far zombies think less often).
      if (this.ai && now >= z.thinkAt) {
        const tdt = (now - z.lastThink) / 1000;
        z.lastThink = now;
        z.thinkAt = now + (dist < TS * 20 ? 200 : 800);
        z.sees = player.alive && canSee(m, { x: fx, y: fy, facing: z.facing }, z.stats, { x: player.x, y: player.feetY }, env);
        const heard = noise.loudestFor(fx, fy, z.stats.hearing, env.weather);
        const g0 = z.brain.goal;
        const samePlan = !!g0 && z.pathGoal === `${g0.x},${g0.y}`;
        const atGoal = !g0 || (tile.x === g0.x && tile.y === g0.y) || (samePlan && (z.unreachable || z.path.length === 0));
        const r = think(z.brain, { sees: z.sees, target: ptile, distPx: dist, heard: heard ? { x: Math.floor(heard.x / TS), y: Math.floor(heard.y / TS) } : null, atGoal, tile },
          { stats: z.stats, dt: tdt, rnd: Math.random, pickNear: (c, rr) => this.pickNear(c, rr) });
        if (r.event === "detected") this.emit({ type: "zombie_detected", zombie: z.kind });
        z.brain = r.brain;
      }

      // Knockback overrides movement.
      if (z.knockT > 0) { z.knockT -= dt; s.setVelocity(z.knockVx, z.knockVy); continue; }
      if (!this.ai) { s.setVelocity(0, 0); s.anims.play(`z-${z.kind}-idle`, true); continue; }

      const st = z.brain.state;
      if (st === "ATTACK") {
        s.setVelocity(0, 0);
        z.facing = Math.atan2(player.feetY - fy, player.x - fx);
        s.setFlipX(Math.cos(z.facing) < 0);
        if (z.attackCd <= 0 && dist <= z.stats.attackRange + 2 && player.alive) {
          z.attackCd = z.stats.attackCooldown;
          s.anims.play(`z-${z.kind}-attack`, true);
          this.scene.time.delayedCall(180, () => {
            if (z.dead) return;
            const d2 = Math.hypot(player.x - z.sprite.x, player.feetY - z.sprite.y - FEET);
            if (d2 <= z.stats.attackRange + 4) this.onHitPlayer(z.stats.damage, z.sprite.x, z.sprite.y, z.kind);
          });
        } else if (!s.anims.isPlaying || s.anims.currentAnim?.key !== `z-${z.kind}-attack`) s.anims.play(`z-${z.kind}-idle`, true);
        s.setDepth(2 + fy / 1000);
        continue;
      }

      // Path planning with a per-frame budget and cache.
      const goal = z.brain.goal;
      const gkey = goal ? `${goal.x},${goal.y}` : "";
      const chasing = st === "CHASE";
      const pathStale = gkey !== z.pathGoal || (goal && now >= z.repathAt && (z.unreachable || z.path.length === 0 || chasing));
      if (pathStale) {
        if (!goal) { z.path = []; z.pathGoal = ""; z.unreachable = false; }
        else if (budget > 0 && this.paths) {
          budget--;
          const p = this.paths.get(tile, goal, now);
          z.path = p ?? []; z.unreachable = !p; z.pathGoal = gkey;
          z.repathAt = now + (chasing ? 700 : 3000) + Math.random() * 200;
        }
      }

      // Steering: straight at KAI when close and visible, otherwise follow the path.
      let tx: number | null = null, ty: number | null = null;
      if (chasing && z.sees && dist < TS * 2.5) { tx = player.x; ty = player.feetY; }
      else {
        while (z.path.length) {
          const wp = z.path[0]!;
          const cx = wp.x * TS + 8, cy = wp.y * TS + 8;
          if (Math.hypot(cx - fx, cy - fy) < 3) z.path.shift();
          else { tx = cx; ty = cy; break; }
        }
      }
      const speed = chasing ? z.stats.chaseSpeed : st === "INVESTIGATE" ? (z.stats.walkSpeed + z.stats.chaseSpeed) / 2 : z.stats.walkSpeed;
      if (tx !== null && ty !== null && st !== "IDLE") {
        const a = Math.atan2(ty - fy, tx - fx);
        z.facing = a;
        s.setVelocity(Math.cos(a) * speed, Math.sin(a) * speed);
        const vx = Math.cos(a), vy = Math.sin(a);
        const dir = Math.abs(vx) > Math.abs(vy) ? "side" : vy < 0 ? "up" : "down";
        s.setFlipX(vx < 0);
        if (seen) { s.anims.play(`z-${z.kind}-${dir}`, true); s.anims.timeScale = chasing ? 1.4 : 1; }
        // Stuck detection: barely moved in a second -> repath now and nudge sideways.
        if (now >= z.stuckAt) {
          if (Math.hypot(s.x - z.stuckX, s.y - z.stuckY) < 3) {
            z.repathAt = 0;
            const na = a + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2;
            z.knockVx = Math.cos(na) * 30; z.knockVy = Math.sin(na) * 30; z.knockT = 0.25;
          }
          z.stuckAt = now + 1000; z.stuckX = s.x; z.stuckY = s.y;
        }
      } else {
        s.setVelocity(0, 0);
        if (seen) s.anims.play(`z-${z.kind}-idle`, true);
        z.stuckAt = now + 1000; z.stuckX = s.x; z.stuckY = s.y;
      }
      if (seen) s.setDepth(2 + fy / 1000);
    }

    this.trackEpisodes(now, near);
    this.drawDebug(env);
  }

  private trackEpisodes(now: number, near: number) {
    const c = this.chasing;
    if (c > 0) {
      this.zeroSince = 0;
      if (!this.chaseEpisode) { this.chaseEpisode = true; this.chaseStart = now; this.chasedSent = false; }
      if (!this.chasedSent && now - this.chaseStart > 3000) { this.chasedSent = true; this.emit({ type: "kai_chased", count: c }); }
    } else if (this.chaseEpisode) {
      if (!this.zeroSince) this.zeroSince = now;
      if (now - this.zeroSince > 1000) this.endEpisode();
    }
    if (near >= 4 && now >= this.hordeCooldownUntil) {
      this.hordeCooldownUntil = now + 45000;
      this.emit({ type: "horde_near", count: near });
    }
  }

  /** KAI fell: everyone loses the target. */
  forgetPlayer() {
    for (const z of this.list) if (z.brain.state === "CHASE" || z.brain.state === "ATTACK") z.brain = { ...z.brain, state: "SEARCH", timer: 3, goal: null };
  }

  private drawDebug(env: SightEnv) {
    const g = this.debug;
    g.clear();
    if (!this.showFov && !this.showPaths) return;
    const COLORS: Record<string, number> = { IDLE: 0x9aa0a0, WANDER: 0x9be04a, INVESTIGATE: 0xf0c040, CHASE: 0xff4a3a, ATTACK: 0xff00aa, SEARCH: 0x40b0ff, RETURN: 0xb080ff };
    for (const z of this.list) {
      if (z.dead) continue;
      const x = z.sprite.x, y = z.sprite.y + FEET;
      const col = COLORS[z.brain.state] ?? 0xffffff;
      if (this.showFov) {
        const r = sightRange(z.stats, env), half = (z.stats.fov * Math.PI) / 360;
        g.fillStyle(col, 0.14).slice(x, y, r, z.facing - half, z.facing + half, false).fillPath();
        g.lineStyle(1, col, 0.6).strokeCircle(x, y, 2);
      }
      if (this.showPaths && z.path.length) {
        g.lineStyle(1, col, 0.9).beginPath().moveTo(x, y);
        for (const p of z.path) g.lineTo(p.x * TS + 8, p.y * TS + 8);
        g.strokePath();
      }
    }
  }

  get cap() { return MAX_ACTIVE_ZOMBIES; }
}
