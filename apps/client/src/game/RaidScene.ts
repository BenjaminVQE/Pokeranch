import Phaser from 'phaser';
import { MOVE_BY_SLUG, TOWER_BG, TYPE_BY_SLUG, getSpecies } from '@pokeranch/shared';
import type { RaidResultView } from '../api/types';
import { playCry, sfx } from '../audio/sfx';
import { backgroundUrl, spriteUrl } from '../lib/assets';
import { burst, ensureFxTextures, hex } from './fx';

export interface RaidSceneData {
  r: RaidResultView;
  speed: { value: number };
  onDone: () => void;
}

interface Ally {
  sprite: Phaser.GameObjects.Image;
  bar: Phaser.GameObjects.Rectangle;
  name: Phaser.GameObjects.Text;
  maxHp: number;
  home: { x: number; y: number };
}

const ALLY_BAR = 96;
const hpColor = (pct: number) => (pct > 0.5 ? 0x22c55e : pct > 0.2 ? 0xeab308 : 0xef4444);
const font = '"Press Start 2P"';

/** Replays a Raid: the four trainers' Pokémon on the left, the Ultra-Chimère on the right, like a normal battle. */
export class RaidScene extends Phaser.Scene {
  private d!: RaidSceneData;
  private allies: Ally[] = [];
  private boss: Phaser.GameObjects.Image | null = null;
  private bossBar!: Phaser.GameObjects.Rectangle;
  private score!: Phaser.GameObjects.Text;
  private text!: Phaser.GameObjects.Text;
  private dealt = 0;
  private lastMove = 'tackle';
  private finished = false;

  constructor() {
    super('raid');
  }

  init(d: RaidSceneData) {
    this.d = d;
    this.allies = [];
    this.boss = null;
    this.dealt = 0;
    this.finished = false;
  }

  preload() {
    this.load.image('bg-raid', backgroundUrl(TOWER_BG));
    const { r } = this.d;
    this.load.image(this.key(r.boss.speciesId, false), spriteUrl(r.boss.speciesId, false));
    for (const m of r.members)
      this.load.image(this.key(m.speciesId, m.shiny), spriteUrl(m.speciesId, m.shiny));
  }

  private key(id: number, shiny: boolean) {
    return `mon-${id}-${shiny ? 's' : 'n'}`;
  }
  private wait(ms: number) {
    return new Promise<void>((r) => this.time.delayedCall(ms / this.d.speed.value, r));
  }
  private tween(cfg: Phaser.Types.Tweens.TweenBuilderConfig) {
    return new Promise<void>((r) =>
      this.tweens.add({
        ...cfg,
        duration: (cfg.duration as number) / this.d.speed.value,
        onComplete: () => r(),
      }),
    );
  }
  private say(t: string) {
    this.text.setText(t);
  }
  private get bossPos() {
    return { x: this.scale.width * 0.7, y: this.scale.height * 0.27 };
  }
  private get bossSize() {
    return Math.min(this.scale.width * 0.36, this.scale.height * 0.4, 290);
  }
  private get allySize() {
    return Math.min(this.scale.width * 0.17, this.scale.height * 0.22, 130);
  }

  create() {
    ensureFxTextures(this);
    const w = this.scale.width;
    const h = this.scale.height;
    const bg = this.add.image(w / 2, h, 'bg-raid').setOrigin(0.5, 1);
    bg.setScale(Math.max(w / bg.width, h / bg.height));
    // A purple veil: the rift's light
    this.add.rectangle(0, 0, w, h, 0x4c1d95, 0.28).setOrigin(0);
    this.tweens.add({
      targets: bg,
      scale: bg.scale * 1.03,
      duration: 9000,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    const { r } = this.d;
    // Boss
    const bp = this.bossPos;
    this.add.ellipse(
      bp.x,
      bp.y + this.bossSize * 0.4,
      this.bossSize * 1.1,
      this.bossSize * 0.22,
      0x000000,
      0.3,
    );
    // Dynamax: a red aura and a bigger body
    const aura = this.add
      .image(bp.x, bp.y, 'glow')
      .setTint(0xf43f5e)
      .setAlpha(0.55)
      .setBlendMode('ADD')
      .setScale(5);
    this.tweens.add({ targets: aura, alpha: 0.3, duration: 1200, yoyo: true, repeat: -1 });
    this.boss = this.add
      .image(bp.x, bp.y, this.key(r.boss.speciesId, false))
      .setDisplaySize(this.bossSize, this.bossSize);
    const bs = this.boss.scaleX;
    this.boss.setScale(0);
    this.tweens.add({ targets: this.boss, scale: bs, duration: 600, ease: 'Back.easeOut' });
    this.tweens.add({
      targets: this.boss,
      y: bp.y - 8,
      duration: 1600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    playCry(r.boss.speciesId, 0.4);

    // Boss box (top left, like the enemy's box in a normal battle)
    const box = this.add.container(16, 16);
    box.add([
      this.add.rectangle(0, 0, 260, 76, 0xf8fafc).setOrigin(0).setStrokeStyle(4, 0x334155),
      this.add.text(10, 8, getSpecies(r.boss.speciesId).name, {
        fontFamily: font,
        fontSize: '11px',
        color: '#1e293b',
      }),
      this.add.rectangle(10, 30, 240, 12, 0x475569).setOrigin(0),
    ]);
    this.bossBar = this.add.rectangle(12, 32, 236, 8, 0xa855f7).setOrigin(0);
    this.score = this.add.text(10, 50, '0 dégâts', { fontFamily: font, fontSize: '10px', color: '#6d28d9' });
    box.add([this.bossBar, this.score]);

    // The four trainers' Pokémon, staggered on the left
    r.members.forEach((m, i) => {
      const x = w * (0.1 + 0.13 * i);
      const y = h * (0.42 + 0.055 * i);
      this.add.ellipse(x, y + this.allySize * 0.4, this.allySize * 1.1, this.allySize * 0.22, 0x000000, 0.3);
      const sprite = this.add
        .image(x, y, this.key(m.speciesId, m.shiny))
        .setDisplaySize(this.allySize, this.allySize)
        .setFlipX(true);
      const sc = sprite.scaleX;
      sprite.setScale(0);
      this.tweens.add({ targets: sprite, scale: sc, duration: 350, delay: 150 * i, ease: 'Back.easeOut' });
      const name = this.add
        .text(x, y + this.allySize * 0.55, m.pseudo, {
          fontFamily: font,
          fontSize: '9px',
          color: '#ffffff',
          stroke: '#000',
          strokeThickness: 4,
        })
        .setOrigin(0.5, 0);
      this.add.rectangle(x - ALLY_BAR / 2, y + this.allySize * 0.55 + 16, ALLY_BAR, 8, 0x475569).setOrigin(0);
      const bar = this.add
        .rectangle(x - ALLY_BAR / 2, y + this.allySize * 0.55 + 16, ALLY_BAR, 8, 0x22c55e)
        .setOrigin(0);
      this.allies.push({ sprite, bar, name, maxHp: r.result.hp.max[i]!, home: { x, y } });
    });

    const boxW = Math.min(w - 24, 720);
    this.add.rectangle(w / 2, h - 52, boxW, 84, 0xffffff).setStrokeStyle(6, 0x334155);
    this.text = this.add.text(w / 2 - boxW / 2 + 20, h - 80, '', {
      fontFamily: font,
      fontSize: '13px',
      color: '#1e293b',
      wordWrap: { width: boxW - 40 },
      lineSpacing: 10,
    });
    void this.run();
  }

  private actor(who: number | 'boss') {
    return who === 'boss' ? this.boss : this.allies[who]?.sprite;
  }
  private nameOf(who: number | 'boss') {
    return who === 'boss'
      ? getSpecies(this.d.r.boss.speciesId).name
      : getSpecies(this.d.r.members[who]!.speciesId).name;
  }

  private popup(x: number, y: number, dmg: number, crit: boolean, foe: boolean) {
    const num = this.add
      .text(x, y, `-${dmg.toLocaleString('fr-FR')}`, {
        fontFamily: font,
        fontSize: crit ? '22px' : '16px',
        color: foe ? '#f87171' : crit ? '#fde047' : '#ffffff',
        stroke: '#000',
        strokeThickness: 5,
      })
      .setOrigin(0.5);
    this.tweens.add({
      targets: num,
      y: y - 40,
      alpha: 0,
      duration: 800 / this.d.speed.value,
      onComplete: () => num.destroy(),
    });
  }

  private async run() {
    this.say(`${getSpecies(this.d.r.boss.speciesId).name} surgit de la faille !`);
    await this.wait(1100);
    for (const e of this.d.r.result.events) {
      if (!this.scene.isActive()) return;
      await this.play(e);
    }
    this.say('La faille se referme…');
    sfx.fanfare();
    await this.wait(1200);
    if (!this.finished) {
      this.finished = true;
      this.d.onDone();
    }
  }

  private async play(e: RaidSceneData['r']['result']['events'][number]) {
    const { r } = this.d;
    switch (e.t) {
      case 'turn':
        this.say(`Tour ${e.n} / ${r.result.events.filter((x) => x.t === 'turn').length}`);
        await this.wait(450);
        break;
      case 'weather':
        this.say(
          {
            sun: 'Le soleil brille intensément !',
            rain: 'Il commence à pleuvoir !',
            sand: 'Une tempête de sable se lève !',
            hail: 'Il commence à grêler !',
          }[e.weather],
        );
        sfx.reveal(1);
        await this.wait(1000);
        break;
      case 'residual': {
        const a = this.allies[e.member]!;
        const pct = Math.max(0, e.hp / a.maxHp);
        void this.tween({ targets: a.bar, displayWidth: Math.max(0.001, ALLY_BAR * pct), duration: 300 });
        a.bar.setFillStyle(hpColor(pct));
        this.tweens.add({
          targets: a.sprite,
          alpha: 0.3,
          duration: 80 / this.d.speed.value,
          yoyo: true,
          repeat: 1,
        });
        await this.wait(350);
        break;
      }
      case 'move': {
        this.say(`${this.nameOf(e.from)} utilise ${MOVE_BY_SLUG[e.move]?.name ?? e.move} !`);
        sfx.click();
        this.lastMove = e.move;
        const s = this.actor(e.from);
        if (s) {
          const dir = e.from === 'boss' ? -1 : 1;
          await this.tween({
            targets: s,
            x: s.x + 40 * dir,
            y: s.y + (e.from === 'boss' ? 20 : -20),
            duration: 120,
            yoyo: true,
            ease: 'Quad.easeOut',
          });
        }
        await this.wait(120);
        break;
      }
      case 'miss':
        this.say(`${this.nameOf(e.from)} rate son attaque !`);
        await this.wait(550);
        break;
      case 'hit': {
        const mv = MOVE_BY_SLUG[this.lastMove];
        const color = mv ? hex(TYPE_BY_SLUG[mv.type].color) : 0xffffff;
        const target = this.actor(e.to);
        if (target) {
          burst(this, target.x, target.y, [color, 0xffffff], e.eff >= 2 ? 40 : 22, e.eff >= 2 ? 500 : 320);
          if (e.dmg > 0) {
            sfx.shake(e.eff >= 2 ? 3 : 0);
            this.tweens.add({
              targets: target,
              alpha: 0.2,
              duration: 70 / this.d.speed.value,
              yoyo: true,
              repeat: 2,
            });
            if (e.eff >= 2 || e.crit || e.from === 'boss') this.cameras.main.shake(180, 0.008);
            this.popup(target.x, target.y - target.displayHeight / 2, e.dmg, e.crit, e.to !== 'boss');
          }
        }
        if (e.to === 'boss') {
          this.dealt += e.dmg;
          const pct = Math.max(0, (r.result.bossMax - this.dealt) / r.result.bossMax);
          void this.tween({ targets: this.bossBar, displayWidth: Math.max(0.001, 236 * pct), duration: 350 });
          this.score.setText(`${this.dealt.toLocaleString('fr-FR')} dégâts`);
        } else {
          const a = this.allies[e.to]!;
          const pct = Math.max(0, e.hp / a.maxHp);
          void this.tween({ targets: a.bar, displayWidth: Math.max(0.001, ALLY_BAR * pct), duration: 350 });
          a.bar.setFillStyle(hpColor(pct));
        }
        await this.wait(400);
        const msgs: string[] = [];
        if (e.crit && e.dmg > 0) msgs.push('Coup critique !');
        if (e.eff >= 2) msgs.push('C’est super efficace !');
        else if (e.eff > 0 && e.eff < 1) msgs.push('Ce n’est pas très efficace…');
        for (const m of msgs) {
          this.say(m);
          await this.wait(500);
        }
        break;
      }
      case 'heal': {
        const a = this.allies[e.member]!;
        burst(this, a.sprite.x, a.sprite.y, [0x4ade80, 0xffffff], 14, 180);
        void this.tween({
          targets: a.bar,
          displayWidth: Math.max(0.001, ALLY_BAR * (e.hp / a.maxHp)),
          duration: 350,
        });
        a.bar.setFillStyle(hpColor(e.hp / a.maxHp));
        this.say(`${this.nameOf(e.member)} récupère des PV grâce à son talent !`);
        await this.wait(650);
        break;
      }
      case 'endure': {
        const a = this.allies[e.member]!;
        burst(this, a.sprite.x, a.sprite.y, [0xfde047, 0xffffff], 20, 220);
        this.say(`${this.nameOf(e.member)} tient bon grâce à Fermeté !`);
        await this.wait(800);
        break;
      }
      case 'ko': {
        const a = this.allies[e.member]!;
        playCry(r.members[e.member]!.speciesId, 0.3);
        this.say(`${this.nameOf(e.member)} est K.O. !`);
        await this.tween({
          targets: a.sprite,
          y: a.sprite.y + 50,
          alpha: 0,
          duration: 450,
          ease: 'Quad.easeIn',
        });
        await this.wait(300);
        break;
      }
    }
  }
}
