import type { GameBridge } from "../bridge";
import type { GameSnapshot } from "../types";
import { darknessAt, duskWarmthAt, formatClock, GAME_MINUTES_PER_SECOND, nextPhaseStart, phaseAt } from "../world/clock";
import { buildMap, doorAt, locationAt, type GameMap, type MapKey } from "../world/maps";
import { EMPTY, SOLID_TILES, T } from "../world/tileIds";
import { buildKaiCanvas, buildTilesetCanvas, KAI_FRAMES, TS } from "../world/tileset";
import { rollWeather, weatherLook, type Weather } from "../world/weather";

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
      this.keys = this.input.keyboard!.addKeys("W,A,S,D,UP,DOWN,LEFT,RIGHT") as Record<string, Phaser.Input.Keyboard.Key>;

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
        if (c.cmd === "reset") this.loadMap("cidade");
        else if (c.cmd === "next_phase") this.minutes = nextPhaseStart(this.minutes);
        else if (c.cmd === "weather") { this.weather = c.weather; this.weatherTimer = 120; }
        else if (c.cmd === "colliders") { this.showColliders = c.on; this.drawColliders(); }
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
      const m = (this.map = buildMap(key));
      const tm = (this.tilemap = this.make.tilemap({ tileWidth: TS, tileHeight: TS, width: m.w, height: m.h }));
      const ts = tm.addTilesetImage("tiles", "tiles", TS, TS, 0, 0)!;
      const ground = tm.createBlankLayer("ground", ts)!.setDepth(0);
      ground.putTilesAt(m.ground, 0, 0);
      const obj = (this.objects = tm.createBlankLayer("objects", ts)!.setDepth(1));
      m.objects.forEach((row, y) => row.forEach((v, x) => {
        if (v === EMPTY) return;
        obj.putTileAt(v, x, y);
        if (v === T.LAMP || v === T.CAMPFIRE) this.glows.push(this.add.image(x * TS + 8, y * TS + 4, "glow").setDepth(102).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0));
      }));
      obj.setCollision(SOLID_TILES);
      this.collider = this.physics.add.collider(this.player, obj);
      const pw = m.w * TS, ph = m.h * TS;
      this.physics.world.setBounds(0, 0, pw, ph);
      // Small interiors are centred in the view instead of sticking to the top-left corner.
      const { width: vw, height: vh } = this.scale;
      this.cameras.main.setBounds(pw < vw ? (pw - vw) / 2 : 0, ph < vh ? (ph - vh) / 2 : 0, Math.max(pw, vw), Math.max(ph, vh));
      const s = spawn ?? m.spawn;
      this.player.setPosition(s.x * TS + 8, s.y * TS + 4).setVelocity(0, 0);
      this.cameras.main.startFollow(this.player, true, 1, 1);
      this.lockDoor = true;
      this.drawColliders();
      this.publish();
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
      if (!this.transitioning) {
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
      this.player.setVelocity((vx / len) * SPEED, (vy / len) * SPEED);
      this.moving = vx !== 0 || vy !== 0;
      if (this.moving) this.facing = rawX !== 0 ? (rawX < 0 ? "left" : "right") : vy < 0 ? "up" : "down";
      const f = ROW[this.facing] === 2 ? "side" : this.facing;
      this.player.setFlipX(this.facing === "left");
      this.player.anims.play(`${this.moving ? "walk" : "idle"}-${f}`, true);
      if (this.showColliders) {
        this.drawColliders();
        const b = this.player.body!;
        this.debugG.lineStyle(1, 0x9be04a, 1).strokeRect(b.x, b.y, b.width, b.height);
      }

      // Doors
      const ft = this.feetTile();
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
        scene: { mapWidth: this.map.w, mapHeight: this.map.h, fps: Math.round(this.game.loop.actualFps), colliders: this.showColliders },
      };
      bridge.publish(snap);
    }
  };
}
