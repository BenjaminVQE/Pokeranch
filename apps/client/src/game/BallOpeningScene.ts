import Phaser from 'phaser';
import {
  BALLS,
  GACHA,
  RARITY_COLOR,
  RARITY_LABEL,
  RARITY_ORDER,
  getSpecies,
  type BallType,
} from '@pokeranch/shared';
import type { Pull } from '../api/types';
import { playCry, sfx } from '../audio/sfx';
import { artworkUrl, itemUrl } from '../lib/assets';
import { burst, ensureFxTextures, hex } from './fx';

export interface BallOpeningData {
  ball: BallType;
  pulls: Pull[];
  onDone: () => void;
}

const RAINBOW = [0xff4d4d, 0xffa64d, 0xfff04d, 0x4dff88, 0x4dc3ff, 0xb84dff];
const FONT = '"Press Start 2P"';

/**
 * Replays Ball openings decided by the server. Purely visual: the rarity, species and shiny
 * status are already known; this scene only builds up suspense before revealing them.
 * Tapping during an animation fast-forwards it (×3).
 */
export class BallOpeningScene extends Phaser.Scene {
  private d!: BallOpeningData;
  private index = 0;
  private layer!: Phaser.GameObjects.Container;
  private dim!: Phaser.GameObjects.Rectangle;
  private busy = false;
  private waitingTap = false;

  constructor() {
    super('ball-opening');
  }

  init(data: BallOpeningData) {
    this.d = data;
    this.index = 0;
  }

  preload() {
    this.load.image('ball', itemUrl(BALLS[this.d.ball].itemSlug));
    // Only the first artwork: the others are loaded one at a time when their turn comes (a batch of hundreds of Balls
    // would otherwise download hundreds of images, even the ones the player skips)
    const first = this.d.pulls[0];
    if (first) this.load.image(this.artKey(first), artworkUrl(first.speciesId, first.shiny));
  }

  private artLoads = new Map<string, Promise<void>>();

  /** Loads the artwork of a pull if it is not there yet (an error resolves too: the reveal goes on without it) */
  private loadArt(p: Pull | undefined): Promise<void> {
    if (!p) return Promise.resolve();
    const key = this.artKey(p);
    if (this.textures.exists(key)) return Promise.resolve();
    let pending = this.artLoads.get(key);
    if (!pending) {
      pending = new Promise<void>((resolve) => {
        const done = () => {
          this.load.off(`filecomplete-image-${key}`, done);
          this.load.off('loaderror', onError);
          resolve();
        };
        const onError = (f: Phaser.Loader.File) => f.key === key && done();
        this.load.once(`filecomplete-image-${key}`, done);
        this.load.on('loaderror', onError);
      });
      this.artLoads.set(key, pending);
      this.load.image(key, artworkUrl(p.speciesId, p.shiny));
      this.load.start();
    }
    return pending;
  }

  private artKey(p: Pull) {
    return `art-${p.speciesId}-${p.shiny ? 's' : 'n'}`;
  }

  private get cx() {
    return this.scale.width / 2;
  }
  private get cy() {
    return this.scale.height / 2 - 30;
  }
  private get floorY() {
    return this.scale.height * 0.62;
  }

  // ---- small async helpers (respect the fast-forward time scale)
  private wait(ms: number) {
    return new Promise<void>((r) => this.time.delayedCall(ms, r));
  }
  private tween(cfg: Phaser.Types.Tweens.TweenBuilderConfig) {
    return new Promise<void>((r) => this.tweens.add({ ...cfg, onComplete: () => r() }));
  }
  private setSpeed(v: number) {
    this.time.timeScale = v;
    this.tweens.timeScale = v;
  }

  create() {
    ensureFxTextures(this);
    this.textures.get('ball').setFilter(Phaser.Textures.FilterMode.NEAREST);
    const w = this.scale.width;
    const h = this.scale.height;
    this.cameras.main.setBackgroundColor('rgba(6,9,22,0.94)');

    // Ambient: spotlight on the floor + slow floating motes
    this.add.image(this.cx, this.floorY, 'glow').setTint(0x3b82f6).setAlpha(0.25).setScale(3.2, 0.9);
    this.add
      .image(this.cx, this.cy, 'glow')
      .setTint(0x1e3a8a)
      .setAlpha(0.35)
      .setScale(Math.max(w, h) / 160);
    this.add.particles(0, 0, 'spark', {
      x: { min: 0, max: w },
      y: h + 10,
      speedY: { min: -40, max: -15 },
      speedX: { min: -8, max: 8 },
      scale: { min: 0.08, max: 0.25 },
      alpha: { start: 0.5, end: 0 },
      lifespan: 9000,
      frequency: 260,
      tint: [0x93c5fd, 0xffffff],
      blendMode: 'ADD',
    });
    this.dim = this.add.rectangle(0, 0, w, h, 0x000000, 0).setOrigin(0);
    this.layer = this.add.container(0, 0);

    this.input.on('pointerdown', () => {
      if (this.busy) this.setSpeed(3);
      else if (this.waitingTap) this.next();
    });
    void this.playPull();
  }

  private next() {
    this.waitingTap = false;
    this.index++;
    if (this.index >= this.d.pulls.length) {
      this.d.onDone();
      return;
    }
    this.tweens.add({
      targets: this.layer,
      alpha: 0,
      duration: 180,
      onComplete: () => {
        this.layer.removeAll(true);
        this.layer.setAlpha(1);
        this.tweens.killAll();
        this.time.removeAllEvents();
        void this.playPull();
      },
    });
  }

  private async playPull() {
    this.busy = true;
    this.setSpeed(1);
    const pull = this.d.pulls[this.index]!;
    // This pull's artwork (needed at the reveal) and the next one's, ahead of time
    const artReady = this.loadArt(pull);
    void this.loadArt(this.d.pulls[this.index + 1]);
    const rank = RARITY_ORDER.indexOf(pull.rarity);
    const color = hex(RARITY_COLOR[pull.rarity]);
    const { cx } = this;
    const L = this.layer;

    if (this.d.pulls.length > 1)
      L.add(
        this.add
          .text(cx, 36, `${this.index + 1} / ${this.d.pulls.length}`, {
            fontFamily: FONT,
            fontSize: '14px',
            color: '#cbd5e1',
          })
          .setOrigin(0.5),
      );

    // ---- 1. The Ball falls spinning, squashes on landing, raises some dust and bounces
    const restY = this.floorY - 40;
    const shadow = this.add.ellipse(cx, this.floorY, 30, 8, 0x000000, 0.45);
    const glow = this.add
      .image(cx, restY, 'glow')
      .setTint(0xffffff)
      .setAlpha(0)
      .setScale(0.6)
      .setBlendMode('ADD');
    const ball = this.add.image(cx, -80, 'ball').setScale(5);
    const button = this.add.circle(cx, restY + 2, 9, 0xffffff, 0).setBlendMode('ADD');
    L.add([shadow, glow, ball, button]);

    sfx.drop();
    void this.tween({ targets: shadow, width: 130, height: 26, duration: 650, ease: 'Quad.easeIn' });
    await this.tween({ targets: ball, y: restY, angle: 720, duration: 650, ease: 'Quad.easeIn' });
    ball.angle = 0;
    sfx.bounce(0);
    burst(this, cx, this.floorY - 6, [0x94a3b8, 0xcbd5e1], 14, 160);
    await this.tween({ targets: ball, scaleX: 5.8, scaleY: 4.2, duration: 70, yoyo: true });
    await this.tween({ targets: ball, y: restY - 46, duration: 180, ease: 'Quad.easeOut', yoyo: true });
    sfx.bounce(1);
    await this.tween({ targets: ball, y: restY - 14, duration: 110, ease: 'Quad.easeOut', yoyo: true });
    sfx.bounce(2);

    // ---- 2. Suspense: each wobble teases a rarer colour, ending on the real one
    const shakes = GACHA.shakes[pull.rarity];
    for (let i = 0; i < shakes; i++) {
      await this.wait(i === 0 ? 380 : 520);
      const teaseRank = Math.round((rank * (i + 1)) / shakes);
      const tease = hex(RARITY_COLOR[RARITY_ORDER[teaseRank]!]);
      sfx.shake(i + teaseRank);
      glow.setTint(tease);
      button.setFillStyle(tease, 1);
      void this.tween({ targets: button, fillAlpha: 0.15, duration: 420 });
      void this.tween({
        targets: glow,
        alpha: 0.55 + i * 0.15,
        scale: 1.2 + teaseRank * 0.45,
        duration: 300,
        ease: 'Sine.easeOut',
      });
      void this.tween({ targets: this.dim, fillAlpha: 0.15 + i * 0.12, duration: 300 });
      burst(this, cx, restY, [tease, 0xffffff], 6 + teaseRank * 4, 140 + teaseRank * 40);
      if (i === shakes - 1 && rank >= 3) this.cameras.main.shake(220, 0.004 + (rank - 3) * 0.003);
      const amp = 16 + i * 8 + teaseRank * 2;
      await this.tween({ targets: ball, angle: -amp, x: cx - 8, duration: 90, ease: 'Sine.easeOut' });
      await this.tween({ targets: ball, angle: amp, x: cx + 8, duration: 150, ease: 'Sine.easeInOut' });
      await this.tween({ targets: ball, angle: 0, x: cx, duration: 90, ease: 'Sine.easeIn' });
    }

    // ---- 2b. Legendary / mythical: dramatic pause, the Ball trembles, heartbeats
    if (rank >= 4) {
      for (let k = 0; k < 2; k++) {
        sfx.heartbeat();
        void this.tween({ targets: glow, scale: glow.scale * 1.25, duration: 160, yoyo: true });
        await this.tween({ targets: ball, x: cx + 3, duration: 40, yoyo: true, repeat: 5 });
        await this.wait(260);
      }
    }
    await this.wait(250);

    // ---- 3. Opening: light pillar, flash, shockwave, confetti
    sfx.beam(rank);
    const beam = this.add
      .image(cx, restY, 'beam')
      .setOrigin(0.5, 1)
      .setTint(rank >= 5 ? 0xffe066 : color)
      .setBlendMode('ADD')
      .setScale(0.2 + rank * 0.12, 0);
    L.addAt(beam, 1);
    await this.tween({ targets: ball, y: restY - 26, duration: 140, ease: 'Quad.easeOut' });
    void this.tween({ targets: beam, scaleY: (restY + 40) / 512, duration: 260, ease: 'Quad.easeOut' });
    sfx.ballOpen();
    sfx.pop();
    const c = Phaser.Display.Color.IntegerToColor(color);
    this.cameras.main.flash(rank >= 3 ? 600 : 250, c.red, c.green, c.blue);
    if (rank >= 2) this.cameras.main.shake(300 + rank * 80, 0.004 + rank * 0.002);
    const ring = this.add.circle(cx, restY, 12).setStrokeStyle(6, color, 1);
    L.add(ring);
    void this.tween({
      targets: ring,
      radius: 260 + rank * 60,
      alpha: 0,
      duration: 650,
      ease: 'Quad.easeOut',
    });
    burst(
      this,
      cx,
      restY,
      pull.rarity === 'mythical' ? RAINBOW : [color, 0xffffff],
      30 + rank * 20,
      400 + rank * 120,
    );
    if (rank >= 2)
      this.confetti(
        cx,
        restY,
        pull.rarity === 'mythical' ? RAINBOW : [color, 0xffffff, 0xfde047],
        20 + rank * 15,
      );
    void this.tween({ targets: ball, scale: 9, alpha: 0, duration: 220 });
    void this.tween({ targets: [glow, button, shadow], alpha: 0, duration: 300 });
    void this.tween({ targets: beam, alpha: 0, duration: 900, delay: 350 });
    void this.tween({ targets: this.dim, fillAlpha: 0.2, duration: 400 });

    // ---- 4. Reveal: white silhouette rises from the beam, then colour bursts in
    const size = Math.min(this.scale.width * 0.7, this.scale.height * 0.42, 360);
    const { cy } = this;
    const halo = this.add
      .image(cx, cy, 'glow')
      .setTint(color)
      .setAlpha(0)
      .setBlendMode('ADD')
      .setScale((size * 1.6) / 256);
    const rays = this.add
      .image(cx, cy, 'rays')
      .setTint(color)
      .setAlpha(0)
      .setBlendMode('ADD')
      .setScale((size * 1.7) / 1400);
    const rays2 = this.add
      .image(cx, cy, 'rays')
      .setTint(0xffffff)
      .setAlpha(0)
      .setBlendMode('ADD')
      .setScale((size * 1.3) / 1400);
    await artReady;
    const art = this.add.image(cx, restY, this.artKey(pull)).setDisplaySize(size, size);
    const artScale = art.scaleX;
    art.setScale(0).setTintFill(0xffffff);
    L.add([halo, rays, rays2, art]);
    this.tweens.add({ targets: rays, angle: 360, duration: 16000, repeat: -1 });
    this.tweens.add({ targets: rays2, angle: -360, duration: 22000, repeat: -1 });
    this.tweens.add({
      targets: halo,
      scale: halo.scale * 1.12,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    void this.tween({ targets: halo, alpha: 0.35 + rank * 0.08, duration: 400 });
    void this.tween({ targets: rays, alpha: 0.18 + rank * 0.06, duration: 500 });
    void this.tween({ targets: rays2, alpha: 0.06 + rank * 0.03, duration: 500 });
    if (pull.rarity === 'mythical') {
      let k = 0;
      this.time.addEvent({
        delay: 140,
        loop: true,
        callback: () => {
          if (!rays.active) return;
          rays.setTint(RAINBOW[k % RAINBOW.length]!);
          halo.setTint(RAINBOW[(k + 3) % RAINBOW.length]!);
          k++;
        },
      });
    }
    await this.tween({ targets: art, scale: artScale, y: cy, duration: 480, ease: 'Back.easeOut' });
    await this.wait(rank >= 3 ? 380 : 180);
    this.cameras.main.flash(300, 255, 255, 255);
    art.clearTint();
    burst(this, cx, cy, [color, 0xffffff], 24, 300);
    sfx.reveal(rank);
    this.time.delayedCall(150, () => playCry(pull.speciesId));
    if (rank >= 3) this.time.delayedCall(350, () => (rank >= 4 ? sfx.fanfare() : sfx.jingle()));
    this.tweens.add({
      targets: art,
      y: cy - 8,
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Legendary: golden rain from the top
    if (rank === 5) L.add(this.goldRain());
    if (pull.shiny) this.shinyFx(cx, cy, size);

    // ---- 5. Texts: rarity ribbon, name, NEW stamp
    await this.texts(pull, rank, color, size);

    const hint = this.add
      .text(
        cx,
        this.scale.height - 34,
        this.index + 1 < this.d.pulls.length ? '▶ Touchez pour continuer' : '▶ Touchez pour terminer',
        {
          fontFamily: FONT,
          fontSize: '11px',
          color: '#94a3b8',
        },
      )
      .setOrigin(0.5)
      .setAlpha(0);
    L.add(hint);
    await this.tween({ targets: hint, alpha: 1, duration: 300 });
    this.tweens.add({ targets: hint, alpha: 0.4, duration: 600, yoyo: true, repeat: -1 });
    this.setSpeed(1);
    this.busy = false;
    this.waitingTap = true;
  }

  private async texts(pull: Pull, rank: number, color: number, size: number) {
    const { cx, cy } = this;
    const L = this.layer;
    const species = getSpecies(pull.speciesId);
    const textY = cy + size / 2 + 22;

    // Ribbon with the rarity (one star per rarity tier), slides in
    const label = RARITY_LABEL[pull.rarity];
    const starCount = rank + 1;
    const starW = 18;
    const ribbonW = Math.min(this.scale.width - 32, 70 + starCount * starW + label.length * 13);
    const ribbonY = textY + 40;
    const ribbonParts: Phaser.GameObjects.GameObject[] = [];
    const ribbon = this.add.rectangle(0, 0, ribbonW, 32, color, 0.92).setStrokeStyle(3, 0xffffff, 0.8);
    const contentW = starCount * starW + 10 + label.length * 12;
    let x = -contentW / 2 + starW / 2;
    const stars: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < starCount; i++, x += starW) {
      stars.push(this.add.image(x, 0, 'star').setTint(0xffffff).setScale(0.55));
    }
    const ribbonText = this.add
      .text(x - starW / 2 + 10, 0, label, {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#ffffff',
        stroke: '#000',
        strokeThickness: 4,
      })
      .setOrigin(0, 0.5);
    const ribbonBox = this.add.container(cx - this.scale.width, ribbonY, [ribbon, ...stars, ribbonText]);
    ribbonParts.push(ribbonBox);
    L.add(ribbonParts);
    void this.tween({ targets: ribbonBox, x: cx, duration: 380, ease: 'Back.easeOut' });
    stars.forEach((st, i) =>
      this.tweens.add({ targets: st, angle: 360, duration: 3000, repeat: -1, delay: i * 120 }),
    );

    const name = this.add
      .text(cx, textY, species.name, {
        fontFamily: FONT,
        fontSize: '24px',
        color: '#ffffff',
        stroke: '#000',
        strokeThickness: 7,
      })
      .setOrigin(0.5)
      .setScale(0);
    L.add(name);
    await this.tween({ targets: name, scale: 1, duration: 380, ease: 'Back.easeOut' });

    if (pull.shiny) {
      const shiny = this.add
        .text(cx, textY + 76, '✦ CHROMATIQUE ✦', {
          fontFamily: FONT,
          fontSize: '14px',
          color: '#ffe066',
          stroke: '#000',
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setScale(0);
      L.add(shiny);
      void this.tween({ targets: shiny, scale: 1, duration: 350, ease: 'Back.easeOut' });
      this.tweens.add({ targets: shiny, alpha: 0.55, duration: 380, yoyo: true, repeat: -1, delay: 350 });
    }

    if (pull.isNewSpecies || pull.isNewShiny) {
      await this.wait(150);
      const stamp = this.add
        .text(cx + size / 2 - 20, cy - size / 2 + 20, 'NOUVEAU !', {
          fontFamily: FONT,
          fontSize: '16px',
          color: '#fff',
          backgroundColor: '#dc2626',
          padding: { x: 10, y: 8 },
        })
        .setOrigin(0.5)
        .setAngle(14)
        .setScale(3.2)
        .setAlpha(0);
      L.add(stamp);
      await this.tween({ targets: stamp, scale: 1, alpha: 1, duration: 220, ease: 'Quad.easeIn' });
      sfx.stamp();
      this.cameras.main.shake(120, 0.006);
      burst(this, stamp.x, stamp.y, [0xffffff, 0xfca5a5], 14, 220);
      this.tweens.add({ targets: stamp, scale: 1.1, duration: 500, yoyo: true, repeat: -1, delay: 300 });
    }
  }

  private confetti(x: number, y: number, tint: number[], count: number) {
    const em = this.add.particles(x, y, 'confetti', {
      speed: { min: 250, max: 650 },
      angle: { min: 200, max: 340 },
      gravityY: 700,
      rotate: { start: 0, end: 720 },
      scale: { min: 0.6, max: 1.2 },
      lifespan: 1800,
      tint,
      emitting: false,
    });
    em.explode(count);
    this.layer.add(em);
    this.time.delayedCall(2000, () => em.destroy());
  }

  private goldRain() {
    return this.add.particles(0, -10, 'spark', {
      x: { min: 0, max: this.scale.width },
      speedY: { min: 120, max: 260 },
      scale: { start: 0.35, end: 0.05 },
      alpha: { start: 1, end: 0.2 },
      lifespan: 3500,
      frequency: 40,
      tint: [0xffd84d, 0xfff3b0, 0xf59e0b],
      blendMode: 'ADD',
    });
  }

  private shinyFx(cx: number, cy: number, size: number) {
    this.time.delayedCall(300, () => sfx.shiny());
    const em = this.add.particles(0, 0, 'star', {
      x: { min: cx - size / 2, max: cx + size / 2 },
      y: { min: cy - size / 2, max: cy + size / 2 },
      scale: { start: 0, end: 0.9, ease: 'Sine.easeOut' },
      alpha: { start: 1, end: 0 },
      rotate: { min: 0, max: 90 },
      lifespan: 700,
      frequency: 60,
      tint: [0xfff7a8, 0xffffff, 0xffd84d],
      blendMode: 'ADD',
    });
    this.layer.add(em);
  }
}
