import Phaser from 'phaser';
import { getSpecies } from '@pokeranch/shared';
import { playCry, sfx } from '../audio/sfx';
import { artworkUrl } from '../lib/assets';
import { burst, ensureFxTextures } from './fx';

export interface EvolutionData {
  from: number;
  to: number;
  shiny: boolean;
  onDone: () => void;
}

/** Classic evolution: white silhouettes alternating faster and faster, then the reveal. */
export class EvolutionScene extends Phaser.Scene {
  private d!: EvolutionData;
  private done = false;

  constructor() {
    super('evolution');
  }

  init(d: EvolutionData) {
    this.d = d;
    this.done = false;
  }

  preload() {
    this.load.image('evo-from', artworkUrl(this.d.from, this.d.shiny));
    this.load.image('evo-to', artworkUrl(this.d.to, this.d.shiny));
  }

  create() {
    ensureFxTextures(this);
    this.cameras.main.setBackgroundColor('rgba(8,12,28,0.95)');
    const cx = this.scale.width / 2;
    const cy = this.scale.height / 2 - 40;
    const size = Math.min(this.scale.width * 0.7, this.scale.height * 0.45, 340);
    const from = this.add.image(cx, cy, 'evo-from').setDisplaySize(size, size);
    const to = this.add.image(cx, cy, 'evo-to').setDisplaySize(size, size).setVisible(false);
    const fromName = getSpecies(this.d.from).name;
    const toName = getSpecies(this.d.to).name;

    const box = this.add
      .rectangle(cx, this.scale.height - 90, Math.min(this.scale.width - 32, 640), 96, 0xffffff)
      .setStrokeStyle(6, 0x334155);
    const text = this.add.text(box.x - box.width / 2 + 24, box.y - 30, `Hein ? ${fromName} évolue !`, {
      fontFamily: '"Press Start 2P"',
      fontSize: '14px',
      color: '#1e293b',
      wordWrap: { width: box.width - 48 },
      lineSpacing: 10,
    });

    playCry(this.d.from);
    const rays = this.add
      .image(cx, cy, 'rays')
      .setAlpha(0)
      .setBlendMode('ADD')
      .setScale((size * 1.8) / 1400)
      .setDepth(-1);

    this.time.delayedCall(1200, () => {
      from.setTintFill(0xffffff);
      to.setTintFill(0xffffff);
      this.tweens.add({ targets: rays, alpha: 0.3, angle: 360, duration: 5000 });
      let interval = 520;
      let showTo = false;
      const flip = () => {
        showTo = !showTo;
        from.setVisible(!showTo);
        to.setVisible(showTo);
        sfx.evolveTick(Math.max(0, (520 - interval) / 40));
        interval *= 0.84;
        if (interval > 45) this.time.delayedCall(interval, flip);
        else this.reveal(from, to, rays, text, fromName, toName, cx, cy);
      };
      flip();
    });

    this.input.on('pointerdown', () => {
      if (this.done) this.d.onDone();
    });
  }

  private reveal(
    from: Phaser.GameObjects.Image,
    to: Phaser.GameObjects.Image,
    rays: Phaser.GameObjects.Image,
    text: Phaser.GameObjects.Text,
    fromName: string,
    toName: string,
    cx: number,
    cy: number,
  ) {
    from.setVisible(false);
    to.setVisible(true);
    this.cameras.main.flash(700, 255, 255, 255);
    this.cameras.main.shake(300, 0.006);
    this.time.delayedCall(250, () => {
      to.clearTint();
      const s = to.scaleX;
      to.setScale(s * 0.6);
      this.tweens.add({ targets: to, scale: s, duration: 600, ease: 'Back.easeOut' });
      burst(this, cx, cy, this.d.shiny ? [0xffe066, 0xffffff] : [0x93c5fd, 0xffffff], 80, 700);
      this.tweens.add({ targets: rays, alpha: 0.18, duration: 400 });
      this.tweens.add({ targets: rays, angle: '+=360', duration: 16000, repeat: -1 });
      sfx.fanfare();
      this.time.delayedCall(300, () => playCry(this.d.to));
      text.setText(`Félicitations ! Votre ${fromName} a évolué en ${toName} !`);
      this.time.delayedCall(900, () => (this.done = true));
    });
  }
}
