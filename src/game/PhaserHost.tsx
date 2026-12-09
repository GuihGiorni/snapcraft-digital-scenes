import { useEffect, useRef } from "react";

/** Mounts Phaser in the browser only. No game logic yet: the engine arrives in the next phase. */
export function PhaserHost({ width, height }: { width: number; height: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let game: { destroy: (b: boolean) => void } | null = null;
    let cancelled = false;
    void import("./scenes/BootScene").then(async ({ createBootScene }) => {
      const Phaser = (await import("phaser")).default;
      if (cancelled || !ref.current) return;
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: ref.current,
        width: 270,
        height: Math.round((270 * height) / width),
        pixelArt: true,
        backgroundColor: "#0d140f",
        fps: { target: 30, forceSetTimeOut: true },
        scale: { mode: Phaser.Scale.NONE },
        scene: [createBootScene(Phaser)],
      });
    });
    return () => {
      cancelled = true;
      game?.destroy(true);
    };
  }, [width, height]);
  return <div ref={ref} style={{ width, height }} className="[&_canvas]:!h-full [&_canvas]:!w-full" data-testid="phaser-host" />;
}
