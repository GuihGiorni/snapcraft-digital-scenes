type PhaserNS = typeof import("phaser");

export function createBootScene(Phaser: PhaserNS) {
  return class BootScene extends Phaser.Scene {
    constructor() {
      super("boot");
    }
    create() {
      const { width, height } = this.scale;
      const g = this.add.graphics();
      g.lineStyle(1, 0x1f3324, 1);
      for (let x = 0; x <= width; x += 16) g.lineBetween(x, 0, x, height);
      for (let y = 0; y <= height; y += 16) g.lineBetween(0, y, width, y);
      this.add
        .text(width / 2, height / 2, "AGUARDANDO\nMOTOR DO JOGO", { fontFamily: "monospace", fontSize: "12px", color: "#9bdc5a", align: "center" })
        .setOrigin(0.5);
    }
  };
}
