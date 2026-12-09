import type { GameCommand, GameSnapshot, WorldEvent } from "./types";

/** Plain link between the React page that hosts the game and the Phaser scene. */
export class GameBridge {
  private cmdListeners = new Set<(c: GameCommand) => void>();
  onSnapshot: ((s: GameSnapshot) => void) | null = null;
  onWorldEvent: ((e: WorldEvent) => void) | null = null;
  command(c: GameCommand) { this.cmdListeners.forEach((l) => l(c)); }
  onCommand(l: (c: GameCommand) => void) { this.cmdListeners.add(l); return () => { this.cmdListeners.delete(l); }; }
  publish(s: GameSnapshot) { this.onSnapshot?.(s); }
  emit(e: WorldEvent) { this.onWorldEvent?.(e); }
}
