import type { Weather } from "../world/weather";

export interface Noise { x: number; y: number; radius: number; intensity: number; ttl: number }

/** Rain and storms mask sounds, so zombies hear less far. */
export function hearingFactor(w: Weather): number {
  return w === "tempestade" ? 0.6 : w === "chuva" ? 0.8 : 1;
}

/** Central noise system: anything can emit a noise with a radius (px) and intensity (0..1). */
export class NoiseSystem {
  private list: Noise[] = [];
  emit(x: number, y: number, radius: number, intensity: number, ttl = 0.4) {
    this.list.push({ x, y, radius, intensity, ttl });
    if (this.list.length > 32) this.list.shift();
  }
  update(dt: number) {
    for (const n of this.list) n.ttl -= dt;
    this.list = this.list.filter((n) => n.ttl > 0);
  }
  clear() { this.list = []; }
  get active(): readonly Noise[] { return this.list; }
  /** Loudest noise this listener can hear, or null. */
  loudestFor(x: number, y: number, hearing: number, weather: Weather): Noise | null {
    let best: Noise | null = null, bestScore = 0;
    const f = hearing * hearingFactor(weather);
    for (const n of this.list) {
      const r = n.radius * f;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d > r) continue;
      const score = n.intensity * (1 - d / r) + 0.001;
      if (score > bestScore) { bestScore = score; best = n; }
    }
    return best;
  }
}
