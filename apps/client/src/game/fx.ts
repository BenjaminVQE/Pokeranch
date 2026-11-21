import Phaser from 'phaser';

export const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;

/** Procedural textures shared by scenes (particles, light rays). */
export function ensureFxTextures(scene: Phaser.Scene) {
  if (!scene.textures.exists('spark')) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0xffffff, 1).fillCircle(8, 8, 8);
    g.generateTexture('spark', 16, 16);
    g.clear();
    // 4-point sparkle star
    g.fillStyle(0xffffff, 1);
    g.fillPoints(
      [
        { x: 16, y: 0 },
        { x: 19, y: 13 },
        { x: 32, y: 16 },
        { x: 19, y: 19 },
        { x: 16, y: 32 },
        { x: 13, y: 19 },
        { x: 0, y: 16 },
        { x: 13, y: 13 },
      ],
      true,
    );
    g.generateTexture('star', 32, 32);
    g.clear();
    const R = 700;
    g.fillStyle(0xffffff, 1);
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI * 2;
      const a1 = a0 + Math.PI / 32;
      g.fillTriangle(
        R,
        R,
        R + Math.cos(a0) * R,
        R + Math.sin(a0) * R,
        R + Math.cos(a1) * R,
        R + Math.sin(a1) * R,
      );
    }
    g.generateTexture('rays', R * 2, R * 2);
    g.clear();
    // Confetti piece
    g.fillStyle(0xffffff, 1).fillRect(0, 0, 10, 6);
    g.generateTexture('confetti', 10, 6);
    g.destroy();
  }
  if (!scene.textures.exists('glow')) {
    // Soft radial glow (white center fading to transparent)
    const size = 256;
    const glow = scene.textures.createCanvas('glow', size, size)!;
    const ctx = glow.getContext();
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    glow.refresh();
    // Vertical light pillar, bright in the middle, fading on the sides and top
    const bw = 128;
    const bh = 512;
    const beam = scene.textures.createCanvas('beam', bw, bh)!;
    const bctx = beam.getContext();
    const hg = bctx.createLinearGradient(0, 0, bw, 0);
    hg.addColorStop(0, 'rgba(255,255,255,0)');
    hg.addColorStop(0.5, 'rgba(255,255,255,1)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    bctx.fillStyle = hg;
    bctx.fillRect(0, 0, bw, bh);
    bctx.globalCompositeOperation = 'destination-in';
    const vg = bctx.createLinearGradient(0, 0, 0, bh);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.6, 'rgba(0,0,0,1)');
    vg.addColorStop(1, 'rgba(0,0,0,1)');
    bctx.fillStyle = vg;
    bctx.fillRect(0, 0, bw, bh);
    beam.refresh();
  }
}

export function burst(
  scene: Phaser.Scene,
  x: number,
  y: number,
  tint: number | number[],
  count = 40,
  speed = 500,
) {
  const em = scene.add.particles(x, y, 'spark', {
    speed: { min: speed * 0.3, max: speed },
    angle: { min: 0, max: 360 },
    scale: { start: 0.9, end: 0 },
    lifespan: { min: 400, max: 1000 },
    tint,
    blendMode: 'ADD',
    emitting: false,
  });
  em.explode(count);
  scene.time.delayedCall(1200, () => em.destroy());
}
