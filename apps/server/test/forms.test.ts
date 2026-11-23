import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import {
  FORMS,
  FORM_ITEMS,
  SPECIES,
  RAID,
  baseSpeciesId,
  evolutionChoices,
  getSpecies,
} from '@pokeranch/shared';
import { db, sql } from '../src/db/client';
import { formItems, pokedexEntries, pokemonInstances } from '../src/db/schema';
import { addFormItem } from '../src/lib/economy';
import { redis } from '../src/lib/redis';
import { upsertUser } from '../src/modules/auth/service';
import {
  attachForm,
  detachForm,
  evolve,
  fuse,
  getFormItems,
  release,
} from '../src/modules/collection/service';
import { raidBeastOf, raidTier, rollRaidDrop } from '../src/modules/raid/service';

afterAll(async () => {
  await sql.end();
  redis.disconnect();
});
const newUser = async () => (await upsertUser(`test:${randomUUID()}`, 'Forme', null)).id;
const give = async (u: string, speciesId: number, level = 50, extra: object = {}) =>
  (
    await db
      .insert(pokemonInstances)
      .values({ userId: u, speciesId, level, ...extra })
      .returning()
  )[0]!;
const stock = async (u: string, item: string) =>
  (
    await db
      .select()
      .from(formItems)
      .where(and(eq(formItems.userId, u), eq(formItems.item, item)))
  )[0]?.quantity ?? 0;
const give1 = (u: string, item: string) => db.transaction((tx) => addFormItem(tx, u, item, 1));

describe('forms: data', () => {
  it('forms are species of their own, kept out of the Pokédex', () => {
    expect(SPECIES).toHaveLength(1025);
    expect(FORMS.length).toBeGreaterThan(70);
    const ids = new Set(SPECIES.map((s) => s.id));
    for (const f of FORMS) {
      expect(ids.has(f.id), f.name).toBe(false);
      expect(getSpecies(f.id).name).toBe(f.name);
      expect(ids.has(f.formOf!), f.name).toBe(true);
      expect(baseSpeciesId(f.id)).toBe(f.formOf);
      // Every item-form is given by a known item
      if (f.formItem)
        expect(
          FORM_ITEMS.some((i) => i.slug === f.formItem),
          f.name,
        ).toBe(true);
    }
    // Arceus has its 17 type forms, Mega Charizard its two
    expect(FORMS.filter((f) => f.formOf === 493)).toHaveLength(17);
    expect(FORMS.filter((f) => f.formOf === 6 && f.formLabel!.startsWith('Méga'))).toHaveLength(2);
  });

  it('Rocabot offers Lougaroc in its three forms', () => {
    const names = evolutionChoices(744, 50).map((id) => getSpecies(id).name);
    expect(names).toEqual(expect.arrayContaining(['Lougaroc', 'Lougaroc Nuit', 'Lougaroc Crépuscule']));
  });
});

describe('forms: evolution', () => {
  it('Rocabot becomes Lougaroc Nuit by choice; the Pokédex records Lougaroc, not the form', async () => {
    const u = await newUser();
    const rock = await give(u, 744, 50);
    const night = FORMS.find((f) => f.formLabel === 'Nuit')!;
    const r = await evolve(u, rock.id, night.id, randomUUID());
    expect(r.instance.speciesId).toBe(night.id);
    const dex = await db.select().from(pokedexEntries).where(eq(pokedexEntries.userId, u));
    expect(dex.map((d) => d.speciesId)).toContain(745);
    expect(dex.map((d) => d.speciesId)).not.toContain(night.id);
  });
});

describe('forms: items', () => {
  it('an item changes the form of the right Pokémon only, and detaching gives the item back', async () => {
    const u = await newUser();
    const arceus = await give(u, 493);
    const pikachu = await give(u, 25);
    await expect(attachForm(u, arceus.id, 'flame-plate')).rejects.toThrow(/pas cet objet/);
    await give1(u, 'flame-plate');
    await expect(attachForm(u, pikachu.id, 'flame-plate')).rejects.toThrow(/ne fait rien/);
    expect(await stock(u, 'flame-plate')).toBe(1);
    const r = await attachForm(u, arceus.id, 'flame-plate');
    const fire = FORMS.find((f) => f.formOf === 493 && f.formLabel === 'Feu')!;
    expect(r.instance.speciesId).toBe(fire.id);
    expect(getSpecies(fire.id).types).toEqual(['fire']);
    expect(await stock(u, 'flame-plate')).toBe(0);
    expect(await getFormItems(u)).toEqual([]);
    const back = await detachForm(u, arceus.id);
    expect(back.instance.speciesId).toBe(493);
    expect(await stock(u, 'flame-plate')).toBe(1);
    await expect(detachForm(u, arceus.id)).rejects.toThrow(/aucun objet/);
  });

  it('an item that gives several forms to a species needs the form to be chosen', async () => {
    const u = await newUser();
    const kyurem = await give(u, 646);
    await give1(u, 'dna-splicers');
    await expect(attachForm(u, kyurem.id, 'dna-splicers')).rejects.toThrow(/Choisis la forme/);
    const black = FORMS.find((f) => f.formOf === 646 && f.formLabel === 'Noir')!;
    const white = FORMS.find((f) => f.formOf === 646 && f.formLabel === 'Blanc')!;
    await expect(attachForm(u, kyurem.id, 'dna-splicers', 999999)).rejects.toThrow(/ne donne pas/);
    const r = await attachForm(u, kyurem.id, 'dna-splicers', white.id);
    expect(r.instance.speciesId).toBe(white.id);
    expect(white.id).not.toBe(black.id);
    // the same item gives the other form after detaching
    await detachForm(u, kyurem.id);
    expect((await attachForm(u, kyurem.id, 'dna-splicers', black.id)).instance.speciesId).toBe(black.id);
  });

  it('nobody can use another player’s Pokémon', async () => {
    const a = await newUser();
    const b = await newUser();
    const mine = await give(a, 493);
    await give1(b, 'flame-plate');
    await expect(attachForm(b, mine.id, 'flame-plate')).rejects.toThrow();
  });

  it('a Pokémon wearing an item gives it back when released or fused away', async () => {
    const u = await newUser();
    const [a, b, c] = [await give(u, 487), await give(u, 487), await give(u, 487)];
    await give1(u, 'griseous-orb');
    await give1(u, 'griseous-orb');
    await attachForm(u, a.id, 'griseous-orb');
    await attachForm(u, b.id, 'griseous-orb');
    expect(await stock(u, 'griseous-orb')).toBe(0);
    await release(u, [a.id], randomUUID());
    expect(await stock(u, 'griseous-orb')).toBe(1);
    // b (Originel) and c (Altéré) are different species: they do not fuse. Two Originel do:
    await attachForm(u, c.id, 'griseous-orb');
    await expect(fuse(u, [b.id, c.id, (await give(u, 487)).id], randomUUID())).rejects.toThrow(/identiques/);
  });

  it('Mega Stones exist and give the Mega form', async () => {
    const u = await newUser();
    const zard = await give(u, 6);
    await give1(u, 'charizardite-x');
    const r = await attachForm(u, zard.id, 'charizardite-x');
    expect(getSpecies(r.instance.speciesId).name).toBe('Méga-Dracaufeu X');
    expect(getSpecies(r.instance.speciesId).types).toEqual(['fire', 'dragon']);
  });
});

describe('forms: Raid drops', () => {
  it('drops are rare, tied to the damage tier, and guaranteed by the pity counter', () => {
    const tiers = RAID.tiers;
    expect(tiers[0]!.drop).toBe(0);
    expect(tiers.at(-1)!.drop).toBeLessThanOrEqual(0.05);
    expect(rollRaidDrop(0, 0, () => 0)).toEqual({ item: null, pity: 0 });
    expect(rollRaidDrop(2, 0, () => 0.99)).toEqual({ item: null, pity: 1 });
    expect(rollRaidDrop(2, 0, () => 0).item).toBe(FORM_ITEMS[0]!.slug);
    expect(rollRaidDrop(1, RAID.pity - 1, () => 0.99).item).not.toBeNull();
    expect(raidTier(0)).toBe(0);
    expect(raidTier(10)).toBe(1);
    expect(raidTier(27)).toBe(2);
    expect(raidTier(67)).toBe(4);
    expect(raidTier(90)).toBe(5);
    expect(raidTier(99)).toBe(tiers.length - 1);
    const drops = new Set<string>();
    for (let k = 0; k < 3000; k++) {
      let i = 0;
      const seq = [0, ((k * 0.6180339887) % 1) * 0.9999];
      drops.add(rollRaidDrop(4, 0, () => seq[i++ % 2]!).item!);
    }
    expect(drops.size).toBeGreaterThan(50);
  });
  it('the boss of the day rotates and is an Ultra-Chimère', () => {
    expect(RAID.beasts).toContain(raidBeastOf('2026-11-22'));
    expect(raidBeastOf('2026-11-22')).not.toBe(raidBeastOf('2026-11-23'));
  });
});

describe('forms: Fusion auto', () => {
  it('gives back the items of the copies it fuses away, and fuses forms like any species', async () => {
    const { fuseAuto } = await import('../src/modules/collection/service');
    const u = await newUser();
    const [a, b, c] = [await give(u, 493), await give(u, 493), await give(u, 493)];
    for (const m of [a, b, c]) {
      await give1(u, 'flame-plate');
      await attachForm(u, m!.id, 'flame-plate');
    }
    expect(await stock(u, 'flame-plate')).toBe(0);
    const r = await fuseAuto(u, randomUUID());
    expect(r.fusions).toBe(1);
    // three Arceus Feu → one Arceus Feu ★2 that keeps its plate; the two others gave theirs back
    expect(await stock(u, 'flame-plate')).toBe(2);
    const left = await db.select().from(pokemonInstances).where(eq(pokemonInstances.userId, u));
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ stars: 2 });
    expect(getSpecies(left[0]!.speciesId).formItem).toBe('flame-plate');
  });
});

describe('regional forms in the Pokédex', () => {
  it('have their own entries and count like any other Pokémon', async () => {
    const { registerCaught, getPokedex } = await import('../src/modules/pokedex/service');
    const { REGIONAL_FORMS, DEX_TOTAL, SPECIES } = await import('@pokeranch/shared');
    const u = await newUser();
    const regional = REGIONAL_FORMS[0]!.id;
    await db.transaction((tx) => registerCaught(tx, u, regional, true));
    await db.transaction((tx) => registerCaught(tx, u, 25, false));
    const dex = await getPokedex(u);
    expect(dex.total).toBe(DEX_TOTAL);
    expect(DEX_TOTAL).toBe(SPECIES.length + REGIONAL_FORMS.length);
    expect(dex.caughtCount).toBe(2); // Pikachu and the regional form: two Pokémon
    expect(dex.shinyCount).toBe(1);
    expect(dex.regional).toEqual({ total: REGIONAL_FORMS.length, caught: 1 });
    expect(dex.entries.some((e) => e.speciesId === regional && e.caught)).toBe(true);
  });
});
