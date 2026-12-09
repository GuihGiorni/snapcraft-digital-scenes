import { useEffect, useRef } from "react";
import type { GameBridge } from "./bridge";

/** Low internal resolution, scaled up by a whole number for crisp pixels. */
export const PIXEL_SCALE = 4;

/** Mounts Phaser in the browser only (dynamic import keeps it out of SSR). */
export function PhaserHost({ width, height, bridge }: { width: number; height: number; bridge: GameBridge }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let game: { destroy: (b: boolean) => void } | null = null;
    let cancelled = false;
    void Promise.all([import("phaser"), import("./scenes/WorldScene")]).then(([mod, { createWorldScene }]) => {
      const Phaser = mod.default;
      if (cancelled || !ref.current) return;
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: ref.current,
        width: Math.floor(width / PIXEL_SCALE),
        height: Math.floor(height / PIXEL_SCALE),
        pixelArt: true,
        roundPixels: true,
        backgroundColor: "#0d140f",
        // limit uses requestAnimationFrame with a delta accumulator: steady 30 FPS.
        // (setTimeout added its delay on top of frame work and settled near 27-28.)
        fps: { target: 30, limit: 30 },
        scale: { mode: Phaser.Scale.NONE },
        physics: { default: "arcade", arcade: { gravity: { x: 0, y: 0 } } },
        input: { keyboard: true, mouse: false, touch: false, gamepad: false },
        audio: { noAudio: true },
        scene: [createWorldScene(Phaser, bridge)],
      });
    });
    return () => {
      cancelled = true;
      game?.destroy(true);
    };
  }, [width, height, bridge]);
  return <div ref={ref} style={{ width, height }} className="[&_canvas]:!h-full [&_canvas]:!w-full [&_canvas]:[image-rendering:pixelated]" data-testid="phaser-host" />;
}
