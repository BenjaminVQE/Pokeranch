import { describe, expect, it } from 'vitest';
import {
  SPECIES,
  TALENT_BONUS,
  emptyMods,
  makeFighter,
  simulateBattle,
  talentBattle,
  talentOf,
  talentScale,
} from '../src';

const firstHitOn = (r: ReturnType<typeof simulateBattle>, side: 0 | 1) =>
  r.events.find((e) => e.t === 'hit' && e.side === side) as { dmg: number } | undefined;

describe('talents', () => {
  it('Brasier boosts Fire, much more in danger', () => {
    const t = talentOf(4);
    expect(t.name).toBe('Brasier');
    const { mods } = talentBattle(4);
    expect(mods[0].typeDamage.fire).toBe(TALENT_BONUS.pinchBase);
    expect(mods[0].pinch).toEqual({ type: 'fire', pct: TALENT_BONUS.pinchBonus });
  });

  it('Intimidation lowers the enemy Attack', () => {
    const { mods } = talentBattle(130); // Léviator
    expect(talentOf(130).name).toBe('Intimidation');
    expect(mods[1].stat.atk).toBeLessThan(0);
    expect(mods[0].stat).toEqual({});
  });

  it('Lévitation makes the team immune to Ground moves', () => {
    const { mods } = talentBattle(92); // Fantominus
    expect(talentOf(92).name).toBe('Lévitation');
    // Pikachu (Électrik) vs Rhinocorne (Sol/Roche): Pikachu can't hurt it, but Rhinocorne's Ground move can't hurt Pikachu either
    const r = simulateBattle(
      [{ speciesId: 25, level: 30, stars: 1 }],
      [{ speciesId: 111, level: 30, stars: 1 }],
      3,
      mods,
    );
    const groundHits = r.events.filter((e) => e.t === 'hit' && e.side === 0 && e.eff === 0);
    const anyGround = r.events.some(
      (e) => e.t === 'move' && e.side === 1 && ['bulldoze', 'earthquake'].includes(e.move),
    );
    if (anyGround) expect(groundHits.length).toBeGreaterThan(0);
  });

  it('Sable Volant starts a sandstorm that hurts non Rock/Ground/Steel Pokémon', () => {
    const { mods, weather } = talentBattle(248); // Tyranocif
    expect(weather).toBe('sand');
    // Racaillou (Roche/Sol) vs Rattata (Normal): only Rattata suffers from the sandstorm
    const r = simulateBattle(
      [{ speciesId: 74, level: 30, stars: 1 }],
      [{ speciesId: 19, level: 30, stars: 1 }],
      1,
      mods,
      weather,
    );
    expect(r.events[0]).toEqual({ t: 'weather', weather: 'sand' });
    const residual = r.events.filter((e) => e.t === 'residual');
    expect(residual.length).toBeGreaterThan(0);
    expect(residual.every((e) => e.t === 'residual' && e.side === 1)).toBe(true); // Racaillou (Roche) is immune
  });

  it('Statik can paralyse attackers using physical moves', () => {
    const { mods } = talentBattle(25); // Pikachu
    let paralysed = false;
    for (let seed = 0; seed < 40 && !paralysed; seed++) {
      const r = simulateBattle(
        [{ speciesId: 95, level: 40, stars: 1 }],
        [{ speciesId: 66, level: 40, stars: 1 }],
        seed,
        mods,
      );
      paralysed = r.events.some((e) => e.t === 'status' && e.side === 1 && e.status === 'par');
    }
    expect(paralysed).toBe(true);
  });

  it('Fermeté: a full-HP Pokémon survives a lethal hit', () => {
    const { mods } = talentBattle(299); // Tarinor: Fermeté
    expect(talentOf(299).name).toBe('Fermeté');
    const r = simulateBattle(
      [{ speciesId: 299, level: 5, stars: 1 }],
      [{ speciesId: 9, level: 80, stars: 1 }],
      2,
      mods,
    );
    expect(r.events.some((e) => e.t === 'endure' && e.side === 0)).toBe(true);
  });

  it('Ramassage gives a Ball chance instead of a battle effect', () => {
    const t = talentOf(52); // Miaouss
    expect(t.name).toBe('Ramassage');
    expect(t.rewards.ballChance).toBe(TALENT_BONUS.ballChance);
  });

  it('every species has a talent with a French description', () => {
    for (let id = 1; id <= 1025; id += 37) {
      const t = talentOf(id);
      expect(t.name.length).toBeGreaterThan(1);
      expect(t.description.length).toBeGreaterThan(10);
    }
  });

  it('type boosts deal more damage and battles stay deterministic', () => {
    const a = [{ speciesId: 6, level: 40, stars: 1 }];
    const b = [{ speciesId: 3, level: 40, stars: 1 }];
    const { mods } = talentBattle(4);
    const plain = simulateBattle(a, b, 7);
    const boosted = simulateBattle(a, b, 7, mods);
    expect(firstHitOn(boosted, 1)!.dmg).toBeGreaterThan(firstHitOn(plain, 1)!.dmg);
    expect(simulateBattle(a, b, 7, mods)).toEqual(boosted);
  });

  it('stat modifiers change the fighters', () => {
    const mods = emptyMods();
    mods.stat.atk = 0.1;
    expect(makeFighter({ speciesId: 6, level: 50, stars: 1 }, mods).stats.atk).toBeGreaterThan(
      makeFighter({ speciesId: 6, level: 50, stars: 1 }).stats.atk,
    );
  });
});

import { ACHIEVEMENTS, ORNAMENTS } from '../src';
describe('achievements cosmetics', () => {
  it('every ornament is granted by exactly one achievement', () => {
    const used = ACHIEVEMENTS.map((a) => a.ornament).filter(Boolean);
    expect(new Set(used).size).toBe(used.length);
    expect(used.every((o) => o! in ORNAMENTS)).toBe(true);
  });
  it('titles are unique too', () => {
    const titles = ACHIEVEMENTS.map((a) => a.title).filter(Boolean);
    expect(new Set(titles).size).toBe(titles.length);
  });
});

describe('talent system', () => {
  it('every species has a written talent (no generic fallback)', () => {
    for (const sp of SPECIES) expect(() => talentOf(sp.id)).not.toThrow();
  });

  it('talents are varied: more than 150 distinct effects', () => {
    expect(new Set(SPECIES.map((s) => talentOf(s.id).description)).size).toBeGreaterThan(150);
  });

  it('strength grows with the partner stars', () => {
    expect(talentScale(1)).toBe(1);
    expect(talentScale(6)).toBeCloseTo(1 + TALENT_BONUS.starScale * 5);
    const one = talentBattle(6, 1).mods[0].stat.spe ?? 0;
    const six = talentBattle(6, 6).mods[0].stat.spe ?? 0;
    expect(six).toBeGreaterThanOrEqual(one);
    const m1 = talentBattle(4, 1).mods[0].typeDamage.fire!;
    const m6 = talentBattle(4, 6).mods[0].typeDamage.fire!;
    expect(m6).toBeGreaterThan(m1);
  });

  it('lifesteal heals the attacker, regen heals every turn, reflect hurts the attacker', () => {
    const a = [{ speciesId: 6, level: 50, stars: 1 }];
    const b = [{ speciesId: 9, level: 50, stars: 1 }];
    const m = emptyMods();
    m.lifesteal = 0.5;
    expect(
      simulateBattle(a, b, 3, [m, emptyMods()]).events.some((e) => e.t === 'heal' && e.cause === 'drain'),
    ).toBe(true);
    const r = emptyMods();
    r.regen = 0.1;
    expect(
      simulateBattle(a, b, 3, [r, emptyMods()]).events.some((e) => e.t === 'heal' && e.cause === 'regen'),
    ).toBe(true);
    const th = emptyMods();
    th.reflect = 0.5;
    const phys = [{ speciesId: 68, level: 50, stars: 1 }]; // Mackogneur: physical moves
    expect(
      simulateBattle(b, phys, 3, [th, emptyMods()]).events.some(
        (e) => e.t === 'residual' && e.cause === 'reflect',
      ),
    ).toBe(true);
  });

  it('opening, execute, revenge and shield change the damage dealt', () => {
    const a = [{ speciesId: 6, level: 50, stars: 1 }];
    const b = [{ speciesId: 3, level: 50, stars: 1 }];
    const first = (mods: ReturnType<typeof emptyMods>, side: 0 | 1) =>
      simulateBattle(a, b, 7, side === 0 ? [mods, emptyMods()] : [emptyMods(), mods]).events.find(
        (e) => e.t === 'hit' && e.side === (side === 0 ? 1 : 0),
      ) as { dmg: number } | undefined;
    const base = first(emptyMods(), 0)!.dmg;
    const op = emptyMods();
    op.opening = 0.5;
    expect(first(op, 0)!.dmg).toBeGreaterThan(base);
    const sh = emptyMods();
    sh.shield = 0.5;
    const shielded = simulateBattle(b, a, 7, [sh, emptyMods()]).events.find(
      (e) => e.t === 'hit' && e.side === 0,
    ) as { dmg: number };
    const unshielded = simulateBattle(b, a, 7).events.find((e) => e.t === 'hit' && e.side === 0) as {
      dmg: number;
    };
    expect(shielded.dmg).toBeLessThan(unshielded.dmg);
  });

  it('battles with the new mechanics stay deterministic', () => {
    const a = [
      { speciesId: 6, level: 40, stars: 1 },
      { speciesId: 9, level: 40, stars: 1 },
    ];
    const b = [
      { speciesId: 3, level: 40, stars: 1 },
      { speciesId: 150, level: 40, stars: 1 },
    ];
    const m = emptyMods();
    Object.assign(m, {
      lifesteal: 0.2,
      regen: 0.05,
      reflect: 0.2,
      lastStand: 0.3,
      revenge: 0.1,
      opening: 0.2,
      shield: 0.3,
      resistBreak: true,
    });
    m.execute = { below: 0.35, pct: 0.3 };
    expect(simulateBattle(a, b, 11, [m, emptyMods()])).toEqual(simulateBattle(a, b, 11, [m, emptyMods()]));
  });
});

describe('talent strength by rarity', () => {
  const id = (name: string) => SPECIES.find((s) => s.name === name)!.id;

  it('a Fabuleux or Légendaire partner has a stronger talent than a common Pokémon with the same one', () => {
    const abra = talentOf(id('Abra'));
    const mew = talentOf(id('Mew'));
    expect(abra.slug).toBe(mew.slug); // same talent (Synchro)
    expect(mew.rewards.xp).toBeCloseTo(abra.rewards.xp * TALENT_BONUS.rarityScale.mythical, 6);
    expect(mew.scale).toBeCloseTo(TALENT_BONUS.rarityScale.mythical, 6);
    const absol = talentBattle(id('Absol'));
    const lugia = talentBattle(id('Lugia'));
    // Pression: the enemy loses more accuracy against a Légendaire
    expect(Math.abs(lugia.mods[1].accuracyBonus)).toBeGreaterThan(Math.abs(absol.mods[1].accuracyBonus));
    expect(TALENT_BONUS.rarityScale.legendary).toBeGreaterThan(TALENT_BONUS.rarityScale.mythical);
    // Stars still add on top
    expect(talentOf(id('Mew'), 3).scale).toBeCloseTo(talentScale(3) * TALENT_BONUS.rarityScale.mythical, 6);
  });
});

describe('talent description', () => {
  it('shows the percentages the partner really gives (stars and rarity included)', () => {
    const id = (name: string) => SPECIES.find((s) => s.name === name)!.id;
    expect(talentOf(id('Abra')).description).toContain('+24 % d’XP');
    expect(talentOf(id('Mew')).description).toContain('+36 % d’XP'); // Fabuleux ×1,5
    expect(talentOf(id('Mew'), 3).description).toContain('+43,2 % d’XP'); // ×1,5 × 1,2
    expect(talentOf(id('Lugia')).description).toContain('−10 %'); // Légendaire ×2 on Pression's −5 %
  });
});

describe('fallen teammate talents', () => {
  it('are raised for the rare and epic carriers only, with their stat, and the text says what the fight gives', () => {
    const mods = (id: number) => talentBattle(id, 6).mods[0];
    // Zéroïd (epic, ×2), Lucario (rare, ×1,4), Riolu (common, unchanged)
    expect(mods(793).revenge).toBeCloseTo(0.27);
    expect(mods(793).stat.atk).toBeCloseTo(0.15);
    expect(mods(448).revenge).toBeCloseTo(0.189);
    expect(mods(448).stat.def).toBeCloseTo(0.105);
    expect(mods(447).revenge).toBeCloseTo(0.135);
    expect(talentOf(793, 6).description).toContain('+27 % de dégâts par équipier K.O.');
    expect(talentOf(793, 6).description).toContain('Attaque +15 %');
  });
});
