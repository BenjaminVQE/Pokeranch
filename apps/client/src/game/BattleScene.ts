import EXTENT from './spriteExtent.json';
import Phaser from 'phaser';
import {
  GYMS,
  MOVE_BY_SLUG,
  TOWER_BG,
  TYPE_BY_SLUG,
  ZONE_BY_ID,
  getSpecies,
  type BattleEvent,
} from '@pokeranch/shared';
import type { BattleResponse } from '../api/types';
import { playCry, sfx } from '../audio/sfx';
import { backgroundUrl, spriteUrl } from '../lib/assets';
import { burst, ensureFxTextures, hex } from './fx';
import { STATUS_LABEL, statusIconUrl, type StatusIconId } from '../lib/statusIcons';
import { SUPPORTS, type ResidualCause, type Status, type Weather } from '@pokeranch/shared';

const WEATHER_START: Record<Weather, string> = {
  sun: 'Le soleil brille intensément !',
  rain: 'Il commence à pleuvoir !',
  sand: 'Une tempête de sable se lève !',
  hail: 'Il commence à grêler !',
};
const STATUS_TEXT: Record<Status, string> = { par: 'paralysé', brn: 'brûlé', psn: 'empoisonné' };
const STATUS_COLOR: Record<Status, number> = { par: 0xfacc15, brn: 0xf97316, psn: 0xa855f7 };
const RESIDUAL_TEXT: Record<ResidualCause, (n: string) => string> = {
  seed: (n) => `Vampigraine draine ${n} !`,
  rocks: (n) => `Des pierres pointues blessent ${n} !`,
  reflect: (n) => `${n} est blessé par le contre-coup !`,
  recoil: (n) => `${n} est blessé par le contrecoup de Lutte !`,
  psn: (n) => `${n} souffre du poison !`,
  brn: (n) => `${n} souffre de sa brûlure !`,
  par: (n) => `${n} est paralysé !`,
  sand: (n) => `La tempête de sable frappe ${n} !`,
  hail: (n) => `La grêle frappe ${n} !`,
  sun: (n) => n,
  rain: (n) => n,
};

export interface BattleSceneData {
  battle: BattleResponse;
  intro: string;
  enemyName: string;
  speed: { value: number };
  onDone: () => void;
}

interface SideView {
  sprite: Phaser.GameObjects.Image | null;
  box: Phaser.GameObjects.Container;
  name: Phaser.GameObjects.Text;
  level: Phaser.GameObjects.Text;
  bar: Phaser.GameObjects.Rectangle;
  hpText: Phaser.GameObjects.Text | null;
  balls: Phaser.GameObjects.Arc[];
  /** Status badge beside the health box */
  badge: Phaser.GameObjects.Image | null;
  slot: number;
  maxHp: number;
  hp: number;
}

/** Widest health bar; on a narrow screen it shrinks (see `barW`) so that the player's box stays clear of the Pokémon */
const BAR_W = 180;
const hpColor = (pct: number) => (pct > 0.5 ? 0x22c55e : pct > 0.2 ? 0xeab308 : 0xef4444);

/** Replays the server's battle log. Never computes anything that matters. */
export class BattleScene extends Phaser.Scene {
  private d!: BattleSceneData;
  private views: SideView[] = [];
  private text!: Phaser.GameObjects.Text;
  private queue: BattleEvent[] = [];
  private finished = false;

  constructor() {
    super('battle');
  }

  init(d: BattleSceneData) {
    this.d = d;
    this.queue = [...d.battle.result.events];
    this.finished = false;
    this.views = [];
  }

  /** Background of the place where the battle happens */
  private get bgKey() {
    const b = this.d.battle;
    if (b.mode === 'grass') return ZONE_BY_ID[b.ref]?.bg ?? 'route';
    if (b.mode === 'gym') return GYMS[Number(b.ref)]?.bg ?? 'hd-elite4drake';
    return TOWER_BG;
  }

  preload() {
    for (const id of Object.keys(STATUS_LABEL) as StatusIconId[])
      this.load.svg(`status-${id}`, statusIconUrl(id), { width: 96, height: 96 });
    this.load.image(`bg-${this.bgKey}`, backgroundUrl(this.bgKey));
    for (const m of [...this.d.battle.player, ...this.d.battle.enemy])
      this.load.image(this.key(m.speciesId, !!m.shiny), spriteUrl(m.speciesId, !!m.shiny));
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

  private get barW() {
    return Math.max(110, Math.min(BAR_W, this.scale.width * 0.58 - 64));
  }

  private pos(side: number) {
    const w = this.scale.width;
    const h = this.scale.height;
    return side === 0 ? { x: w * 0.27, y: h * 0.6 } : { x: w * 0.73, y: h * 0.3 };
  }

  private get size() {
    return Math.min(this.scale.width * 0.3, this.scale.height * 0.32, 230);
  }

  /**
   * Size of a Pokémon's sprite square. The sprites are all cropped to fill their frame, so the real body size is
   * lost: it comes back from the species height (decimetres, power curve capped at ~10 m) and the visible extent of
   * the sprite (spriteExtent.json), so that Rayquaza really towers over Pikachu or Superdofin.
   */
  private monSize(speciesId: number) {
    const dm = Math.max(1, getSpecies(speciesId).height);
    const body = Math.min(1.5, Math.max(0.2, (dm / 40) ** 0.45));
    const extent = (EXTENT as Record<string, number>)[speciesId] || 0.9;
    return Math.min(this.size * 1.6, (this.size * body) / extent);
  }

  create() {
    ensureFxTextures(this);
    const w = this.scale.width;
    const h = this.scale.height;
    // Terrain: "cover" fit anchored at the bottom; pixel-art backgrounds stay crisp
    const key = `bg-${this.bgKey}`;
    if (!this.bgKey.startsWith('hd-')) this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    const bg = this.add.image(w / 2, h, key).setOrigin(0.5, 1);
    bg.setScale(Math.max(w / bg.width, h / bg.height));
    // Slow "breathing" zoom so the scene feels alive
    this.tweens.add({
      targets: bg,
      scale: bg.scale * 1.03,
      duration: 9000,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    // Soft shadows under the Pokémon
    for (const side of [0, 1]) {
      const p = this.pos(side);
      this.add.ellipse(p.x, p.y + this.size * 0.4, this.size * 1.1, this.size * 0.22, 0x000000, 0.3);
    }
    this.views = [this.makeBox(0), this.makeBox(1)];

    const boxW = Math.min(w - 24, 720);
    this.add.rectangle(w / 2, h - 52, boxW, 84, 0xffffff).setStrokeStyle(6, 0x334155);
    this.text = this.add.text(w / 2 - boxW / 2 + 20, h - 80, '', {
      fontFamily: '"Press Start 2P"',
      fontSize: '13px',
      color: '#1e293b',
      wordWrap: { width: boxW - 40 },
      lineSpacing: 10,
    });
    void this.run();
  }

  private makeBox(side: number): SideView {
    const w = this.scale.width;
    const h = this.scale.height;
    const x = side === 1 ? 16 : w - this.barW - 56;
    const y = side === 1 ? 16 : h * 0.6 + 10;
    const box = this.add.container(x, y);
    const bg = this.add
      .rectangle(0, 0, this.barW + 40, side === 0 ? 74 : 60, 0xf8fafc)
      .setOrigin(0)
      .setStrokeStyle(4, 0x334155);
    const name = this.add.text(10, 8, '', {
      fontFamily: '"Press Start 2P"',
      fontSize: '11px',
      color: '#1e293b',
    });
    const level = this.add
      .text(this.barW + 30, 9, '', { fontFamily: '"Press Start 2P"', fontSize: '9px', color: '#1e293b' })
      .setOrigin(1, 0);
    this.add.existing(bg);
    const barBg = this.add.rectangle(10, 32, this.barW + 20, 12, 0x475569).setOrigin(0);
    const bar = this.add.rectangle(12, 34, this.barW + 16, 8, 0x22c55e).setOrigin(0);
    const hpText =
      side === 0
        ? this.add
            .text(this.barW + 30, 50, '', {
              fontFamily: '"Press Start 2P"',
              fontSize: '10px',
              color: '#1e293b',
            })
            .setOrigin(1, 0)
        : null;
    box.add([bg, name, level, barBg, bar, ...(hpText ? [hpText] : [])]);
    box.setAlpha(0);
    const team = side === 0 ? this.d.battle.player : this.d.battle.enemy;
    const balls = team.map((_, i) =>
      this.add.circle(x + 14 + i * 16, y + (side === 0 ? 86 : 72), 6, 0xef4444).setStrokeStyle(2, 0xffffff),
    );
    return { sprite: null, box, name, level, bar, hpText, balls, badge: null, slot: 0, maxHp: 1, hp: 1 };
  }

  /** A long name (Méga-Rayquaza, Sylveroy Cavalier du Froid…) shrinks to stay clear of the level */
  private fitName(v: SideView) {
    const room = this.barW + 30 - v.level.width - 14;
    let size = 11;
    v.name.setFontSize(size);
    while (v.name.width > room && size > 6) {
      size -= 1;
      v.name.setFontSize(size);
    }
    // (the smallest size is still too long: the end is cut)
    let txt = v.name.text;
    while (v.name.width > room && txt.length > 3) {
      txt = txt.slice(0, -1);
      v.name.setText(`${txt}…`);
    }
  }

  /** Shows (or removes) the status badge next to a Pokémon's health box */
  private setBadge(side: number, id: StatusIconId | null) {
    const v = this.views[side]!;
    v.badge?.destroy();
    v.badge = null;
    if (!id) return;
    // (the opponent's box is on the left of the screen, ours on the right: the badge stands inward)
    const x = side === 1 ? this.barW + 40 + 22 : -22;
    v.badge = this.add.image(x, side === 1 ? 30 : 37, `status-${id}`).setDisplaySize(34, 34);
    v.box.add(v.badge);
  }

  private mon(side: number, slot: number) {
    return (side === 0 ? this.d.battle.player : this.d.battle.enemy)[slot]!;
  }

  /** Weather layer drawn over the background for the whole battle */
  private showWeather(w: Weather) {
    const W = this.scale.width;
    const H = this.scale.height;
    if (w === 'sun') {
      const glow = this.add
        .image(W * 0.85, 0, 'glow')
        .setTint(0xfff3b0)
        .setAlpha(0.7)
        .setBlendMode('ADD')
        .setScale(4)
        .setDepth(1);
      this.tweens.add({ targets: glow, alpha: 0.45, duration: 1600, yoyo: true, repeat: -1 });
      this.add.rectangle(0, 0, W, H, 0xffd36b, 0.12).setOrigin(0).setDepth(1);
      return;
    }
    const cfg = {
      rain: {
        tint: [0x93c5fd, 0xdbeafe],
        speedY: 900,
        speedX: -120,
        scaleX: 0.08,
        scaleY: 0.9,
        freq: 12,
        overlay: 0x1e3a8a,
      },
      sand: {
        tint: [0xd6b26b, 0xf5deb3],
        speedY: 120,
        speedX: 700,
        scaleX: 0.25,
        scaleY: 0.25,
        freq: 10,
        overlay: 0x92400e,
      },
      hail: {
        tint: [0xffffff, 0xe0f2fe],
        speedY: 500,
        speedX: -60,
        scaleX: 0.3,
        scaleY: 0.3,
        freq: 30,
        overlay: 0x7dd3fc,
      },
    }[w];
    this.add.rectangle(0, 0, W, H, cfg.overlay, 0.12).setOrigin(0).setDepth(1);
    this.add
      .particles(0, 0, 'spark', {
        x: { min: -W * 0.2, max: W * 1.1 },
        y: -20,
        speedY: cfg.speedY,
        speedX: cfg.speedX,
        scaleX: cfg.scaleX,
        scaleY: cfg.scaleY,
        alpha: { start: 0.8, end: 0.3 },
        lifespan: 2200,
        frequency: cfg.freq,
        tint: cfg.tint,
      })
      .setDepth(1);
  }

  private say(t: string) {
    this.text.setText(t);
  }

  private setHp(v: SideView, hp: number, animate: boolean) {
    const pct = Math.max(0, hp / v.maxHp);
    v.hp = hp;
    if (animate)
      void this.tween({
        targets: v.bar,
        displayWidth: Math.max(0.001, (this.barW + 16) * pct),
        duration: 450,
        ease: 'Sine.easeOut',
      });
    else v.bar.displayWidth = (this.barW + 16) * pct;
    v.bar.setFillStyle(hpColor(pct));
    v.hpText?.setText(`${Math.max(0, hp)} / ${v.maxHp}`);
  }

  private async run() {
    this.say(this.d.intro);
    await this.wait(450);
    const partner = this.d.battle.partner;
    if (partner) {
      this.say(
        `Le talent ${partner.talent.name} de ${getSpecies(partner.speciesId).name} renforce ton équipe !`,
      );
      sfx.reveal(1);
      await this.wait(700);
    }
    for (const e of this.queue) {
      if (!this.scene.isActive()) return;
      await this.play(e);
    }
  }

  private async play(e: BattleEvent) {
    const r = this.d.battle.result;
    switch (e.t) {
      case 'send': {
        const v = this.views[e.side]!;
        const m = this.mon(e.side, e.slot);
        const sp = getSpecies(m.speciesId);
        v.slot = e.slot;
        this.setBadge(e.side, null);
        v.maxHp = r.hp[e.side]!.max[e.slot]!;
        v.name.setText(sp.name + (m.shiny ? ' ✦' : ''));
        v.level.setText(`Niv. ${m.level}`);
        this.fitName(v);
        this.setHp(v, v.maxHp, false);
        v.box.setAlpha(1);
        const p = this.pos(e.side);
        v.sprite?.destroy();
        // Feet stay on the shadow whatever the size
        const d = this.monSize(m.speciesId);
        const s = this.add
          .image(p.x, p.y + (this.size - d) / 2, this.key(m.speciesId, !!m.shiny))
          .setDisplaySize(d, d);
        if (e.side === 0) s.setFlipX(true);
        const scale = s.scaleX;
        s.setScale(0);
        v.sprite = s;
        burst(this, p.x, p.y, [0xffffff, 0xfde68a], 20, 250);
        this.say(
          e.side === 0
            ? `Go ! ${sp.name} !`
            : this.d.battle.mode === 'grass'
              ? `Un ${sp.name} sauvage apparaît !`
              : `${this.d.enemyName} envoie ${sp.name} !`,
        );
        playCry(m.speciesId, 0.35);
        await this.tween({ targets: s, scale, duration: 350, ease: 'Back.easeOut' });
        await this.wait(500);
        break;
      }
      case 'move': {
        const v = this.views[e.side]!;
        const m = this.mon(e.side, v.slot);
        const mv = MOVE_BY_SLUG[e.move];
        this.say(`${getSpecies(m.speciesId).name} utilise ${mv?.name ?? e.move} !`);
        sfx.click();
        if (v.sprite) {
          const dx = e.side === 0 ? 40 : -40;
          const dy = e.side === 0 ? -20 : 20;
          await this.tween({
            targets: v.sprite,
            x: v.sprite.x + dx,
            y: v.sprite.y + dy,
            duration: 120,
            yoyo: true,
            ease: 'Quad.easeOut',
          });
        }
        this.lastMove = e.move;
        await this.wait(150);
        break;
      }
      case 'miss': {
        this.say(
          `${getSpecies(this.mon(e.side, this.views[e.side]!.slot).speciesId).name} rate son attaque !`,
        );
        await this.wait(700);
        break;
      }
      case 'hit': {
        const v = this.views[e.side]!;
        const mv = MOVE_BY_SLUG[this.lastMove];
        const color = mv ? hex(TYPE_BY_SLUG[mv.type].color) : 0xffffff;
        if (v.sprite) {
          burst(
            this,
            v.sprite.x,
            v.sprite.y,
            [color, 0xffffff],
            e.eff >= 2 ? 40 : 22,
            e.eff >= 2 ? 500 : 320,
          );
          if (e.dmg > 0) {
            sfx.shake(e.eff >= 2 ? 3 : 0);
            this.tweens.add({
              targets: v.sprite,
              alpha: 0.2,
              duration: 70 / this.d.speed.value,
              yoyo: true,
              repeat: 2,
            });
            if (e.eff >= 2 || e.crit) this.cameras.main.shake(180, 0.008);
            const num = this.add
              .text(v.sprite.x, v.sprite.y - v.sprite.displayHeight / 2, `-${e.dmg}`, {
                fontFamily: '"Press Start 2P"',
                fontSize: e.crit ? '22px' : '16px',
                color: e.crit ? '#fde047' : '#ffffff',
                stroke: '#000',
                strokeThickness: 5,
              })
              .setOrigin(0.5);
            this.tweens.add({
              targets: num,
              y: num.y - 40,
              alpha: 0,
              duration: 800 / this.d.speed.value,
              onComplete: () => num.destroy(),
            });
          }
        }
        this.setHp(v, e.hp, true);
        await this.wait(450);
        const target = getSpecies(this.mon(e.side, v.slot).speciesId).name;
        const msgs: string[] = [];
        if (e.crit && e.dmg > 0) msgs.push('Coup critique !');
        if (e.eff === 0) msgs.push(`Ça n’affecte pas ${target}…`);
        else if (e.eff >= 2) msgs.push('C’est super efficace !');
        else if (e.eff < 1) msgs.push('Ce n’est pas très efficace…');
        for (const msg of msgs) {
          this.say(msg);
          await this.wait(650);
        }
        break;
      }
      case 'ko': {
        const v = this.views[e.side]!;
        const m = this.mon(e.side, e.slot);
        playCry(m.speciesId, 0.3);
        v.balls[e.slot]?.setFillStyle(0x64748b);
        this.say(`${getSpecies(m.speciesId).name} est K.O. !`);
        if (v.sprite)
          await this.tween({
            targets: v.sprite,
            y: v.sprite.y + 60,
            alpha: 0,
            duration: 450,
            ease: 'Quad.easeIn',
          });
        await this.wait(400);
        break;
      }
      case 'weather': {
        this.showWeather(e.weather);
        this.say(WEATHER_START[e.weather]);
        await this.wait(1100);
        break;
      }
      case 'endure': {
        const name = getSpecies(this.mon(e.side, this.views[e.side]!.slot).speciesId).name;
        const v = this.views[e.side]!;
        if (v.sprite) burst(this, v.sprite.x, v.sprite.y, [0xfde047, 0xffffff], 20, 220);
        this.say(`${name} tient bon grâce à Fermeté !`);
        await this.wait(800);
        break;
      }
      case 'status': {
        const v = this.views[e.side]!;
        const name = getSpecies(this.mon(e.side, v.slot).speciesId).name;
        const color = STATUS_COLOR[e.status];
        if (v.sprite) {
          burst(this, v.sprite.x, v.sprite.y, [color, 0xffffff], 22, 260);
          v.sprite.setTint(color);
          this.time.delayedCall(350 / this.d.speed.value, () => v.sprite?.clearTint());
        }
        this.setBadge(e.side, e.status);
        this.say(`${name} est ${e.bad ? 'gravement ' : ''}${STATUS_TEXT[e.status]} !`);
        await this.wait(800);
        break;
      }
      case 'asleep': {
        const v = this.views[e.side]!;
        const name = getSpecies(this.mon(e.side, v.slot).speciesId).name;
        this.setBadge(e.side, e.woke ? null : 'sleep');
        this.say(e.woke ? `${name} se réveille !` : `${name} dort…`);
        await this.wait(700);
        break;
      }
      case 'support': {
        const v = this.views[e.side]!;
        const name = getSpecies(this.mon(e.side, v.slot).speciesId).name;
        if (v.sprite) burst(this, v.sprite.x, v.sprite.y, [0x93c5fd, 0xffffff], 16, 200);
        sfx.click();
        this.say(`${name} utilise ${SUPPORTS[e.support].name} !${e.missed ? ' Mais cela échoue…' : ''}`);
        if (SUPPORTS[e.support].sleep && !e.missed) this.setBadge(1 - e.side, 'sleep');
        await this.wait(900);
        break;
      }
      case 'fullpara': {
        const v = this.views[e.side]!;
        const name = getSpecies(this.mon(e.side, v.slot).speciesId).name;
        if (v.sprite)
          this.tweens.add({
            targets: v.sprite,
            x: v.sprite.x + 6,
            duration: 40 / this.d.speed.value,
            yoyo: true,
            repeat: 3,
          });
        this.say(`${name} est paralysé ! Il ne peut pas attaquer !`);
        await this.wait(800);
        break;
      }
      case 'residual': {
        const v = this.views[e.side]!;
        const name = getSpecies(this.mon(e.side, v.slot).speciesId).name;
        if (v.sprite)
          this.tweens.add({
            targets: v.sprite,
            alpha: 0.3,
            duration: 80 / this.d.speed.value,
            yoyo: true,
            repeat: 1,
          });
        this.setHp(v, e.hp, true);
        this.say(RESIDUAL_TEXT[e.cause](name));
        await this.wait(700);
        break;
      }
      case 'heal': {
        const v = this.views[e.side]!;
        const name = getSpecies(this.mon(e.side, v.slot).speciesId).name;
        if (v.sprite) burst(this, v.sprite.x, v.sprite.y, [0x4ade80, 0xffffff], 14, 180);
        this.setHp(v, e.hp, true);
        this.say(
          e.cause === 'seed'
            ? `${name} récupère les PV drainés !`
            : e.cause === 'recover'
              ? `${name} se soigne !`
              : e.cause === 'drain'
                ? `${name} récupère des PV en frappant !`
                : e.cause === 'regen'
                  ? `${name} récupère un peu de PV !`
                  : `${name} puise dans ses dernières forces !`,
        );
        await this.wait(650);
        break;
      }
      case 'end': {
        const won = e.winner === 0;
        if (won) sfx.fanfare();
        else sfx.error();
        this.say(won ? 'Tu as gagné !' : 'Tu as perdu…');
        await this.wait(1200);
        if (!this.finished) {
          this.finished = true;
          this.d.onDone();
        }
        break;
      }
    }
  }

  private lastMove = 'tackle';
}
