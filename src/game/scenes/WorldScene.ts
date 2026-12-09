import type { GameBridge } from "../bridge";
import type { GameSnapshot, WorldEvent } from "../types";
import { darknessAt, duskWarmthAt, formatClock, GAME_MINUTES_PER_SECOND, nextPhaseStart, phaseAt } from "../world/clock";
import { buildMap, doorAt, locationAt, type GameMap, type MapKey } from "../world/maps";
import { EMPTY, SOLID_TILES, T } from "../world/tileIds";
import { buildKaiCanvas, buildTilesetCanvas, KAI_FRAMES, TS } from "../world/tileset";
import { rollWeather, weatherLook, type Weather } from "../world/weather";
import { KAI_MAX_HEALTH } from "../zombies/config";
import { NoiseSystem } from "../zombies/noise";
import { buildPropsCanvas, PROP_H, PROPS } from "../zombies/sprites";
import { ZombieManager, type ZombieEvent } from "../zombies/ZombieManager";
import { Autopilot } from "../survivor/autopilot";
import { GOAL_LABELS, type Decision } from "../survivor/decide";
import { addItem, emptyInventory, ITEMS, tickNeeds, useItem, type Inventory, type Item } from "../survivor/needs";
import { collect, createSpots, restock, type ResourceSpot } from "../survivor/resources";

const LOOT_COLOR: Record<Item, string> = { comida: "#e8963a", agua: "#4aa8e8", kit: "#e04848" };

/** Object tiles drawn as standalone sprites, sorted by their base Y so KAI can walk behind them. */
const TALL: Record<number, number> = { [T.TREE]: PROPS.indexOf("tree"), [T.PINE]: PROPS.indexOf("pine"), [T.LAMP]: PROPS.indexOf("lamp") };
const depthAt = (feetY: number) => 2 + feetY / 1000;
const SHOVE_COOLDOWN = 0.45;

type PhaserNS = typeof import("phaser");
type Facing = "down" | "up" | "left" | "right";
const SPEED = 62;
const ROW: Record<Facing, number> = { down: 0, up: 1, left: 2, right: 2 };

export function createWorldScene(Phaser: PhaserNS, bridge: GameBridge) {
  return class WorldScene extends Phaser.Scene {
    private map!: GameMap;
    private tilemap: Phaser.Tilemaps.Tilemap | null = null;
    private objects: Phaser.Tilemaps.TilemapLayer | null = null;
    private collider: Phaser.Physics.Arcade.Collider | null = null;
    private player!: Phaser.Physics.Arcade.Sprite;
    private keys!: Record<string, Phaser.Input.Keyboard.Key>;
    private facing: Facing = "down";
    private moving = false;
    private minutes = 7 * 60;
    private weather: Weather = "limpo";
    private weatherTimer = 90;
    private lockDoor = true;
    private transitioning = false;
    private snapTimer = 0;
    private showColliders = false;
    private debugG!: Phaser.GameObjects.Graphics;
    private nightRect!: Phaser.GameObjects.Rectangle;
    private warmRect!: Phaser.GameObjects.Rectangle;
    private vignette!: Phaser.GameObjects.Image;
    private flash!: Phaser.GameObjects.Rectangle;
    private fog!: Phaser.GameObjects.TileSprite;
    private rain!: Phaser.GameObjects.Particles.ParticleEmitter;
    private glows: Phaser.GameObjects.Image[] = [];
    private lightningIn = 8;
    private offCmd: (() => void) | null = null;
    private props: Phaser.GameObjects.Image[] = [];
    private zm!: ZombieManager;
    private noise = new NoiseSystem();
    private health = KAI_MAX_HEALTH;
    private invuln = 0;
    private knockT = 0;
    private knockV = { x: 0, y: 0 };
    private shoveCd = 0;
    private stepNoise = 0;
    private dmgAcc = 0;
    private dmgTimer = 0;
    private down = false;
    private hpBar!: Phaser.GameObjects.Graphics;
    private swoosh!: Phaser.GameObjects.Graphics;
    private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
    private autonomy = false;
    private pilot = new Autopilot();
    private hunger = 0;
    private thirst = 0;
    private inv: Inventory = emptyInventory();
    private spots: ResourceSpot[] = createSpots();
    private lootImgs: Phaser.GameObjects.Image[] = [];
    private day = 1;

    constructor() { super("world"); }

    create() {
      this.makeTextures();
      const { width: W, height: H } = this.scale;
      for (const f of ["down", "up", "side"] as const) {
        const row = f === "down" ? 0 : f === "up" ? 1 : 2;
        const fr = (c: number) => ({ key: "kai", frame: row * KAI_FRAMES.cols + c });
        this.anims.create({ key: `idle-${f}`, frames: [fr(0), fr(0), fr(0), fr(1)], frameRate: 3, repeat: -1 });
        this.anims.create({ key: `walk-${f}`, frames: [fr(2), fr(3), fr(4), fr(5)], frameRate: 9, repeat: -1 });
      }
      this.player = this.physics.add.sprite(0, 0, "kai", 0).setDepth(5);
      this.player.body!.setSize(8, 5).setOffset(4, 10);
      this.player.setCollideWorldBounds(true);
      this.keys = this.input.keyboard!.addKeys("W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,ONE,TWO,THREE") as Record<string, Phaser.Input.Keyboard.Key>;
      this.zm = new ZombieManager(this, (e) => this.onZombieEvent(e));
      this.zm.onHitPlayer = (dmg, fx, fy) => this.hurt(dmg, fx, fy);
      this.swoosh = this.add.graphics().setDepth(48);
      this.sparks = this.add.particles(0, 0, "spark", { speed: { min: 30, max: 80 }, lifespan: 260, quantity: 6, scale: { start: 1, end: 0 }, emitting: false }).setDepth(47);
      this.hpBar = this.add.graphics().setScrollFactor(0).setDepth(120);

      this.debugG = this.add.graphics().setDepth(50);
      this.fog = this.add.tileSprite(0, 0, W, H, "fog").setOrigin(0).setScrollFactor(0).setDepth(90).setAlpha(0);
      this.rain = this.add.particles(0, 0, "drop", {
        x: { min: -20, max: W + 60 }, y: -6, speedY: { min: 230, max: 290 }, speedX: { min: -70, max: -50 },
        lifespan: 950, frequency: 1000 / 70, quantity: 1, alpha: { start: 0.75, end: 0.35 }, emitting: false,
      }).setScrollFactor(0).setDepth(91);
      this.nightRect = this.add.rectangle(0, 0, W, H, 0x0a1030, 0).setOrigin(0).setScrollFactor(0).setDepth(100);
      this.warmRect = this.add.rectangle(0, 0, W, H, 0xff7a2a, 0).setOrigin(0).setScrollFactor(0).setDepth(101);
      this.vignette = this.add.image(0, 0, "vignette").setScrollFactor(0).setDepth(103).setAlpha(0);
      this.flash = this.add.rectangle(0, 0, W, H, 0xe8f0ff, 0).setOrigin(0).setScrollFactor(0).setDepth(110);

      this.cameras.main.setRoundPixels(true);
      this.loadMap("cidade");
      this.offCmd = bridge.onCommand((c) => {
        if (c.cmd === "reset") { this.resetSurvival(); this.loadMap("cidade"); }
        else if (c.cmd === "next_phase") this.minutes = nextPhaseStart(this.minutes);
        else if (c.cmd === "weather") { this.weather = c.weather; this.weatherTimer = 120; }
        else if (c.cmd === "colliders") { this.showColliders = c.on; this.drawColliders(); }
        else if (c.cmd === "spawn_zombie") this.zm.spawn(c.kind, this.player);
        else if (c.cmd === "horde") this.zm.horde(this.player);
        else if (c.cmd === "clear_zombies") this.zm.clear();
        else if (c.cmd === "zombie_ai") this.zm.ai = c.on;
        else if (c.cmd === "show_fov") this.zm.showFov = c.on;
        else if (c.cmd === "show_paths") this.zm.showPaths = c.on;
        else if (c.cmd === "kai_attack") this.shove();
        else if (c.cmd === "autonomy") { this.autonomy = c.on; this.pilot.reset(); this.player.setVelocity(0, 0); }
        else if (c.cmd === "restore_needs") { this.health = KAI_MAX_HEALTH; this.hunger = 0; this.thirst = 0; }
        else if (c.cmd === "add_supplies") for (const it of ITEMS) this.inv = addItem(this.inv, it, 2).inv;
        else if (c.cmd === "noise") this.noise.emit(this.player.x, this.player.y + 6, 14 * TS, 1, 0.6);
        this.publish();
      });
      this.events.once("shutdown", () => this.offCmd?.());
      this.events.once("destroy", () => this.offCmd?.());
    }

    private makeTextures() {
      const tx = this.textures;
      if (!tx.exists("tiles")) tx.addCanvas("tiles", buildTilesetCanvas());
      if (!tx.exists("kai")) {
        const t = tx.addCanvas("kai", buildKaiCanvas())!;
        for (let i = 0; i < KAI_FRAMES.cols * KAI_FRAMES.rows; i++) t.add(i, 0, (i % KAI_FRAMES.cols) * TS, Math.floor(i / KAI_FRAMES.cols) * TS, TS, TS);
      }
      const mk = (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
        if (tx.exists(key)) return;
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
        draw(cv.getContext("2d")!); tx.addCanvas(key, cv);
      };
      if (!tx.exists("props")) {
        const t = tx.addCanvas("props", buildPropsCanvas())!;
        PROPS.forEach((_, i) => t.add(i, 0, i * TS, 0, TS, PROP_H));
      }
      for (const it of ITEMS) mk(`loot-${it}`, 7, 7, (c) => {
        c.fillStyle = "#0a0a0a"; c.fillRect(0, 0, 7, 7);
        c.fillStyle = LOOT_COLOR[it]; c.fillRect(1, 1, 5, 5);
        c.fillStyle = "#ffffff"; if (it === "kit") { c.fillRect(3, 2, 1, 3); c.fillRect(2, 3, 3, 1); } else c.fillRect(2, 2, 1, 1);
      });
      mk("spark", 2, 2, (c) => { c.fillStyle = "#f8e070"; c.fillRect(0, 0, 2, 2); });
      mk("drop", 1, 4, (c) => { c.fillStyle = "#a8c8e8"; c.fillRect(0, 0, 1, 4); });
      const { width: W, height: H } = this.scale;
      mk("vignette", W * 3, H * 3, (c) => {
        const g = c.createRadialGradient(W * 1.5, H * 1.5, 22, W * 1.5, H * 1.5, 105);
        g.addColorStop(0, "rgba(3,5,12,0)"); g.addColorStop(0.55, "rgba(3,5,12,0.55)"); g.addColorStop(1, "rgba(3,5,12,0.97)");
        c.fillStyle = g; c.fillRect(0, 0, W * 3, H * 3);
      });
      mk("glow", 48, 48, (c) => {
        const g = c.createRadialGradient(24, 24, 1, 24, 24, 24);
        g.addColorStop(0, "rgba(255,220,140,0.55)"); g.addColorStop(1, "rgba(255,200,120,0)");
        c.fillStyle = g; c.fillRect(0, 0, 48, 48);
      });
      mk("fog", 128, 128, (c) => {
        let s = 99;
        const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 34; i++) {
          const x = r() * 128, y = r() * 128, rad = 14 + r() * 26;
          for (const [dx, dy] of [[0, 0], [128, 0], [-128, 0], [0, 128], [0, -128]] as const) {
            const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
            g.addColorStop(0, "rgba(190,200,195,0.35)"); g.addColorStop(1, "rgba(190,200,195,0)");
            c.fillStyle = g; c.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
          }
        }
      });
    }

    private loadMap(key: MapKey, spawn?: { x: number; y: number }) {
      this.collider?.destroy();
      this.tilemap?.destroy();
      this.glows.forEach((g) => g.destroy());
      this.glows = [];
      this.props.forEach((p) => p.destroy());
      this.props = [];
      const m = (this.map = buildMap(key));
      const tm = (this.tilemap = this.make.tilemap({ tileWidth: TS, tileHeight: TS, width: m.w, height: m.h }));
      const ts = tm.addTilesetImage("tiles", "tiles", TS, TS, 0, 0)!;
      const ground = tm.createBlankLayer("ground", ts)!.setDepth(0);
      ground.putTilesAt(m.ground, 0, 0);
      const obj = (this.objects = tm.createBlankLayer("objects", ts)!.setDepth(1));
      m.objects.forEach((row, y) => row.forEach((v, x) => {
        if (v === EMPTY) return;
        const tile = obj.putTileAt(v, x, y);
        const tall = TALL[v];
        if (tall !== undefined) {
          tile.setVisible(false);
          this.props.push(this.add.image(x * TS + 8, y * TS + TS, "props", tall).setOrigin(0.5, 1).setDepth(depthAt(y * TS + TS - 2)));
        }
        if (v === T.LAMP || v === T.CAMPFIRE) this.glows.push(this.add.image(x * TS + 8, v === T.LAMP ? y * TS - 6 : y * TS + 4, "glow").setDepth(102).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0));
      }));
      obj.setCollision(SOLID_TILES);
      this.drawLoot();
      this.collider = this.physics.add.collider(this.player, obj);
      const pw = m.w * TS, ph = m.h * TS;
      this.physics.world.setBounds(0, 0, pw, ph);
      // Small interiors are centred in the view instead of sticking to the top-left corner.
      const { width: vw, height: vh } = this.scale;
      this.cameras.main.setBounds(pw < vw ? (pw - vw) / 2 : 0, ph < vh ? (ph - vh) / 2 : 0, Math.max(pw, vw), Math.max(ph, vh));
      const s = spawn ?? m.spawn;
      this.player.setPosition(s.x * TS + 8, s.y * TS + 4).setVelocity(0, 0);
      this.cameras.main.startFollow(this.player, true, 1, 1);
      this.zm.setMap(m, obj);
      if (key === "cidade") this.zm.spawnInitial(this.player);
      this.noise.clear();
      this.lockDoor = true;
      this.drawColliders();
      this.publish();
    }

    private drawLoot() {
      this.lootImgs.forEach((i) => i.destroy());
      this.lootImgs = [];
      if (!this.map) return;
      for (const sp of this.spots) {
        if (sp.map !== this.map.key || sp.left <= 0) continue;
        const img = this.add.image(sp.x * TS + 8, sp.y * TS + 9, `loot-${sp.item}`).setDepth(1.5);
        this.tweens.add({ targets: img, y: img.y - 2, duration: 600, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
        this.lootImgs.push(img);
      }
    }

    private resetSurvival() {
      this.health = KAI_MAX_HEALTH; this.hunger = 0; this.thirst = 0; this.inv = emptyInventory();
      this.spots = createSpots(); this.pilot.reset();
    }

    private consume(item: Item) {
      const r = useItem({ health: this.health, hunger: this.hunger, thirst: this.thirst }, this.inv, item, KAI_MAX_HEALTH);
      if (!r.used) return;
      this.health = r.needs.health; this.hunger = r.needs.hunger; this.thirst = r.needs.thirst; this.inv = r.inv;
      this.worldEvent({ type: "item_used", item, health: Math.round(this.health) });
    }

    private survival(dt: number, ft: { x: number; y: number }) {
      const n = tickNeeds({ health: this.health, hunger: this.hunger, thirst: this.thirst }, dt);
      this.hunger = n.hunger; this.thirst = n.thirst;
      const day = Math.floor(this.minutes / 1440) + 1;
      if (day !== this.day) {
        this.day = day;
        const r = restock(this.spots, day);
        if (r.refilled > 0) { this.spots = r.spots; this.drawLoot(); }
      }
      const i = this.spots.findIndex((sp) => sp.map === this.map.key && sp.x === ft.x && sp.y === ft.y && sp.left > 0);
      if (i >= 0) {
        const r = collect(this.spots[i]!, this.inv, day);
        if (r.taken > 0) {
          this.spots[i] = r.spot; this.inv = r.inv; this.drawLoot();
          this.worldEvent({ type: "resource_collected", item: r.spot.item, count: r.taken });
        }
      }
      // Manual use with 1/2/3 when the keyboard is in charge.
      if (!this.autonomy) {
        const k = this.keys, J = Phaser.Input.Keyboard.JustDown;
        if (k["ONE"] && J(k["ONE"])) this.consume("comida");
        if (k["TWO"] && J(k["TWO"])) this.consume("agua");
        if (k["THREE"] && J(k["THREE"])) this.consume("kit");
      }
    }

    private onDecision(d: Decision) {
      if (d.goal === "FLEE") this.worldEvent({ type: "kai_fleeing", goal: d.goal, reason: d.reason.slice(0, 160) });
      else this.worldEvent({ type: "goal_changed", goal: d.goal, reason: d.reason.slice(0, 160) });
    }

    private drawColliders() {
      this.debugG.clear();
      if (!this.showColliders || !this.objects) return;
      this.objects.renderDebug(this.debugG, { tileColor: null, collidingTileColor: new Phaser.Display.Color(255, 60, 60, 110), faceColor: null });
    }

    private feetTile() {
      return { x: Math.floor(this.player.x / TS), y: Math.floor((this.player.y + 6) / TS) };
    }

    override update(_t: number, dtMs: number) {
      const dt = Math.min(dtMs, 100) / 1000;
      const k = this.keys;
      let vx = 0, vy = 0;
      const canMove = !this.transitioning && !this.down && this.knockT <= 0;
      if (canMove && this.autonomy) {
        // Autonomy owns movement; the keyboard is ignored so both never fight.
        const city = this.zm.isActive;
        const all = this.zm.threats();
        const o = this.pilot.tick(
          { map: this.map, x: this.player.x, feetY: this.player.y + 6, now: this.time.now, threats: city ? all : [], cityThreats: all },
          { health: this.health, hunger: this.hunger, thirst: this.thirst }, this.inv, this.spots,
        );
        vx = o.vx; vy = o.vy;
        if (o.use) this.consume(o.use);
        if (o.changed) this.onDecision(o.changed);
      } else if (canMove) {
        if (k["A"]?.isDown || k["LEFT"]?.isDown) vx -= 1;
        if (k["D"]?.isDown || k["RIGHT"]?.isDown) vx += 1;
        if (k["W"]?.isDown || k["UP"]?.isDown) vy -= 1;
        if (k["S"]?.isDown || k["DOWN"]?.isDown) vy += 1;
      }
      const rawX = vx;
      // Door assist: walking straight up/down next to a doorway slides KAI into line with it.
      if (vy !== 0 && vx === 0) {
        const ft0 = this.feetTile();
        for (const dx of [0, -1, 1]) {
          const d = doorAt(this.map, ft0.x + dx, ft0.y + vy) ?? doorAt(this.map, ft0.x + dx, ft0.y + 2 * vy);
          if (!d) continue;
          const cx = d.x * TS + 8;
          if (Math.abs(cx - this.player.x) > 1 && Math.abs(cx - this.player.x) < 22) vx = Math.sign(cx - this.player.x) * 0.8;
          break;
        }
      }
      const len = Math.hypot(vx, vy) || 1;
      if (this.knockT > 0) { this.knockT -= dt; this.player.setVelocity(this.knockV.x, this.knockV.y); }
      else this.player.setVelocity((vx / len) * SPEED, (vy / len) * SPEED);
      this.moving = vx !== 0 || vy !== 0;
      if (this.moving) this.facing = rawX !== 0 ? (rawX < 0 ? "left" : "right") : vy < 0 ? "up" : "down";
      const f = ROW[this.facing] === 2 ? "side" : this.facing;
      this.player.setFlipX(this.facing === "left");
      this.player.anims.play(`${this.moving ? "walk" : "idle"}-${f}`, true);
      this.player.setDepth(depthAt(this.player.y + 7));
      this.combat(dt);
      if (this.showColliders) {
        this.drawColliders();
        const b = this.player.body!;
        this.debugG.lineStyle(1, 0x9be04a, 1).strokeRect(b.x, b.y, b.width, b.height);
      }

      // Doors
      const ft = this.feetTile();
      this.survival(dt, ft);
      const door = doorAt(this.map, ft.x, ft.y);
      if (!door) this.lockDoor = false;
      else if (!this.lockDoor && !this.transitioning) {
        this.transitioning = true;
        this.cameras.main.fadeOut(180, 0, 0, 0);
        this.cameras.main.once("camerafadeoutcomplete", () => {
          this.loadMap(door.to, door.spawn);
          this.cameras.main.fadeIn(200, 0, 0, 0);
          this.transitioning = false;
        });
      }

      // Clock and weather
      this.minutes += dt * GAME_MINUTES_PER_SECOND;
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) { this.weather = rollWeather(Math.random()); this.weatherTimer = 60 + Math.random() * 60; }
      this.applyAtmosphere(dt);

      this.snapTimer -= dt;
      if (this.snapTimer <= 0) { this.snapTimer = 0.5; this.publish(); }
    }

    private applyAtmosphere(dt: number) {
      const look = weatherLook(this.weather);
      const indoor = this.map.indoor;
      const dark = Math.min(1, indoor ? Math.max(0.22, darknessAt(this.minutes) * 0.85) : darknessAt(this.minutes) + look.extraDark * (1 - darknessAt(this.minutes)));
      this.nightRect.setAlpha(dark * 0.5);
      this.warmRect.setAlpha(indoor ? 0 : duskWarmthAt(this.minutes) * 0.16 * (look.extraDark > 0.1 ? 0.4 : 1));
      const cam = this.cameras.main;
      this.vignette.setPosition(this.player.x - cam.worldView.x, this.player.y - cam.worldView.y).setAlpha(Math.max(0, dark * 1.15 - 0.15));
      this.glows.forEach((g) => g.setAlpha(darknessAt(this.minutes)));
      const fogTarget = indoor ? 0 : look.fogAlpha;
      this.fog.setAlpha(this.fog.alpha + (fogTarget - this.fog.alpha) * Math.min(1, dt * 0.8));
      this.fog.tilePositionX = cam.scrollX * 0.6 + this.time.now * 0.006;
      this.fog.tilePositionY = cam.scrollY * 0.6;
      const rate = indoor ? 0 : look.rainPerSecond;
      if (rate > 0) {
        this.rain.frequency = 1000 / rate;
        if (!this.rain.emitting) this.rain.start();
      } else if (this.rain.emitting) this.rain.stop();
      if (look.lightning && !indoor) {
        this.lightningIn -= dt;
        if (this.lightningIn <= 0) {
          this.lightningIn = 5 + Math.random() * 8;
          this.flash.setAlpha(0.75);
          this.tweens.add({ targets: this.flash, alpha: 0, duration: 350, ease: "Quad.easeOut" });
          this.cameras.main.shake(120, 0.003);
        }
      }
    }

    private combat(dt: number) {
      this.shoveCd -= dt;
      this.invuln -= dt;
      if (this.keys["SPACE"] && Phaser.Input.Keyboard.JustDown(this.keys["SPACE"])) this.shove();
      // Footsteps make a little noise.
      this.stepNoise -= dt;
      if (this.moving && this.stepNoise <= 0) { this.stepNoise = 0.5; this.noise.emit(this.player.x, this.player.y + 6, 3.5 * TS, 0.3); }
      this.noise.update(dt);
      const dark = this.map.indoor ? 0 : darknessAt(this.minutes);
      this.zm.update(dt, { x: this.player.x, y: this.player.y, feetY: this.player.y + 6, alive: !this.down && !this.transitioning }, { darkness: dark, weather: this.weather }, this.noise);
      if (this.invuln > 0) this.player.setAlpha(Math.floor(this.invuln * 12) % 2 ? 0.45 : 1); else this.player.setAlpha(1);
      // Damage events are grouped so a fight does not flood the event channel.
      if (this.dmgAcc > 0) {
        this.dmgTimer -= dt;
        if (this.dmgTimer <= 0) { this.worldEvent({ type: "kai_damaged", damage: this.dmgAcc, health: this.health }); this.dmgAcc = 0; }
      }
      this.drawHp();
    }

    private shove() {
      if (this.shoveCd > 0 || this.down || this.transitioning) return;
      this.shoveCd = SHOVE_COOLDOWN;
      const dir = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }[this.facing];
      const [dx, dy] = dir as [number, number];
      const px = this.player.x, py = this.player.y + 4;
      const hits = this.zm.shove(px, py, dx, dy);
      this.noise.emit(px, py, 7 * TS, 0.7);
      const a = Math.atan2(dy, dx);
      this.swoosh.clear().lineStyle(2, 0xe8f0d0, 0.9).beginPath().arc(px, py, 11, a - 0.9, a + 0.9).strokePath();
      this.swoosh.setAlpha(1);
      this.tweens.add({ targets: this.swoosh, alpha: 0, duration: 160 });
      if (hits > 0) { this.sparks.explode(8, px + dx * 10, py + dy * 10); this.cameras.main.shake(60, 0.002); }
    }

    private hurt(dmg: number, fx: number, fy: number) {
      if (this.invuln > 0 || this.down || this.map.key !== "cidade") return;
      this.health = Math.max(0, this.health - dmg);
      this.invuln = 0.7;
      const a = Math.atan2(this.player.y - fy, this.player.x - fx);
      this.knockV = { x: Math.cos(a) * 110, y: Math.sin(a) * 110 };
      this.knockT = 0.14;
      this.player.setTint(0xff5050);
      this.time.delayedCall(140, () => this.player.clearTint());
      this.sparks.explode(6, this.player.x, this.player.y);
      this.cameras.main.shake(110, 0.004);
      if (this.dmgAcc === 0) this.dmgTimer = 1.5;
      this.dmgAcc += dmg;
      if (this.health <= 0) {
        this.down = true;
        this.worldEvent({ type: "kai_down", health: 0 });
        this.zm.forgetPlayer();
        this.player.setTint(0x666666);
        this.time.delayedCall(1800, () => {
          this.down = false; this.health = KAI_MAX_HEALTH; this.player.clearTint(); this.invuln = 2;
          this.loadMap("cidade");
        });
      }
    }

    private drawHp() {
      const g = this.hpBar;
      const { height: H } = this.scale;
      const w = 54, x = 4, y = H - 9;
      const f = this.health / KAI_MAX_HEALTH;
      g.clear().fillStyle(0x000000, 0.7).fillRect(x - 1, y - 1, w + 2, 6);
      g.fillStyle(f > 0.5 ? 0x9be04a : f > 0.25 ? 0xf0c040 : 0xe0443a, 1).fillRect(x, y, Math.round(w * f), 4);
    }

    private onZombieEvent(e: ZombieEvent) {
      if (e.type === "zombie_detected" || e.type === "zombie_killed") this.worldEvent({ type: e.type, zombie: e.zombie });
      else if (e.type === "kai_chased" || e.type === "horde_near") this.worldEvent({ type: e.type, count: e.count });
      else this.worldEvent({ type: e.type });
    }

    private worldEvent(e: Omit<WorldEvent, "at" | "location">) {
      const ft = this.feetTile();
      bridge.emit({ ...e, at: Date.now(), location: locationAt(this.map, ft.x, ft.y) });
    }

    private publish() {
      if (!this.map || !this.player) return;
      const ft = this.feetTile();
      const m = this.minutes;
      const snap: GameSnapshot = {
        position: { x: Math.round(this.player.x), y: Math.round(this.player.y), tileX: ft.x, tileY: ft.y },
        map: this.map.key,
        location: locationAt(this.map, ft.x, ft.y),
        indoor: this.map.indoor,
        clock: { minutes: Math.floor(m % 1440), time: formatClock(m), day: Math.floor(m / 1440) + 1, phase: phaseAt(m) },
        weather: this.weather,
        moving: this.moving,
        facing: this.facing,
        combat: { health: this.health, maxHealth: KAI_MAX_HEALTH, zombies: this.zm.count, chasing: this.zm.chasing, ai: this.zm.ai, fov: this.zm.showFov, paths: this.zm.showPaths, pathsComputed: this.zm.pathsComputed },
        survival: {
          autonomy: this.autonomy, hunger: Math.round(this.hunger), thirst: Math.round(this.thirst), inventory: { ...this.inv },
          goal: this.pilot.decision.goal, label: this.autonomy ? GOAL_LABELS[this.pilot.decision.goal] : "CONTROLE MANUAL",
          reason: this.autonomy ? this.pilot.decision.reason.slice(0, 160) : "Teclado no comando",
          target: this.autonomy && this.pilot.target ? (this.pilot.target.x < 0 ? `${this.pilot.target.map}` : `${this.pilot.target.map} (${this.pilot.target.x},${this.pilot.target.y})`) : null,
          spotsLeft: this.spots.filter((sp) => sp.left > 0).length,
        },
        scene: { mapWidth: this.map.w, mapHeight: this.map.h, fps: Math.round(this.game.loop.actualFps), colliders: this.showColliders },
      };
      bridge.publish(snap);
    }
  };
}
