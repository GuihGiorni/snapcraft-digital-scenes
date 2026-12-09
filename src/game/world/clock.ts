export const CYCLE_SECONDS = 480; // full day in ~8 real minutes
export const GAME_MINUTES_PER_SECOND = 1440 / CYCLE_SECONDS;

export type DayPhase = "manha" | "tarde" | "anoitecer" | "noite";
export const PHASE_LABELS: Record<DayPhase, string> = { manha: "Manhã", tarde: "Tarde", anoitecer: "Anoitecer", noite: "Noite" };
/** Start minute of each phase, in order. */
export const PHASE_START: Record<DayPhase, number> = { manha: 360, tarde: 720, anoitecer: 1020, noite: 1200 };

export function phaseAt(min: number): DayPhase {
  const m = ((min % 1440) + 1440) % 1440;
  if (m >= 360 && m < 720) return "manha";
  if (m >= 720 && m < 1020) return "tarde";
  if (m >= 1020 && m < 1200) return "anoitecer";
  return "noite";
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 0 = full daylight, 1 = darkest night. Changes gradually around dusk and dawn. */
export function darknessAt(min: number): number {
  const m = ((min % 1440) + 1440) % 1440;
  if (m < 300) return 1;
  if (m < 420) return 1 - smooth(300, 420, m); // dawn 5:00–7:00
  if (m < 1020) return 0;
  if (m < 1230) return smooth(1020, 1230, m); // dusk 17:00–20:30
  return 1;
}

/** Warm orange tint strength at sunrise/sunset (0..1). */
export function duskWarmthAt(min: number): number {
  const m = ((min % 1440) + 1440) % 1440;
  const bump = (c: number, w: number) => Math.max(0, 1 - Math.abs(m - c) / w);
  return Math.max(bump(1110, 110), bump(390, 60) * 0.6);
}

export function formatClock(min: number): string {
  const m = Math.floor(((min % 1440) + 1440) % 1440);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Minute at which the phase after the current one starts. */
export function nextPhaseStart(min: number): number {
  const order: DayPhase[] = ["manha", "tarde", "anoitecer", "noite"];
  const i = order.indexOf(phaseAt(min));
  const next = order[(i + 1) % 4] ?? "manha";
  const day = Math.floor(min / 1440);
  const target = day * 1440 + PHASE_START[next];
  return target > min ? target : target + 1440;
}
