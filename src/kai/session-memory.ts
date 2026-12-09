import { EVENT_LABELS, type GameEvent, type Viewer } from "./types";

export const MAX_MEMORY = 15;

export function addMemory(list: string[], fact: string): string[] {
  const f = fact.trim().slice(0, 200);
  if (!f) return list;
  return [...list.filter((x) => x !== f), f].slice(-MAX_MEMORY);
}

export function memoryFromEvent(e: GameEvent): string {
  return `${EVENT_LABELS[e.type]}${e.viewer ? ` — ${e.viewer}` : ""}${e.detail ? ` (${e.detail})` : ""}`;
}

/** Updates the viewer's help/sabotage count when an event names them. */
export function applyViewerEvent(viewers: Viewer[], e: GameEvent): Viewer[] {
  if (!e.viewer || (e.type !== "viewer_help" && e.type !== "viewer_sabotage")) return viewers;
  const name = e.viewer;
  const existing = viewers.find((v) => v.name.toLowerCase() === name.toLowerCase());
  const base = existing ?? { name, helps: 0, sabotages: 0 };
  const next = e.type === "viewer_help" ? { ...base, helps: base.helps + 1 } : { ...base, sabotages: base.sabotages + 1 };
  return existing ? viewers.map((v) => (v === existing ? next : v)) : [...viewers, next].slice(-10);
}
