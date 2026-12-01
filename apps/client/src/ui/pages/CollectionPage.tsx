import { confirmDialog } from '../../stores/confirm';
import { useQueryClient } from '@tanstack/react-query';
import {
  REGIONAL_FORMS,
  SPECIES,
  BATTLE,
  FUSION,
  SOCIAL,
  RARITIES,
  RARITY_COLOR,
  RARITY_LABEL,
  RARITY_ORDER,
  computePower,
  computeStats,
  getSpecies,
  evolutionChoices,
  speciesLine,
  FORMS,
  FORM_ITEM_BY_SLUG,
  baseSpeciesId,
  type Rarity,
  type StatKey,
  type TypeSlug,
} from '@pokeranch/shared';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { useAwakeningTuning, useCollection, useFormItems, usePatchPlayer } from '../../api/hooks';
import type { EvolveResult, FuseResult, Instance } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { TypeFilter, speciesHasTypes } from '../components/TypeFilter';
import { useUi } from '../../stores/ui';
import { useMarkSeenOnLeave } from '../../lib/useMarkSeenOnLeave';
import { ItemIcon, Modal, PokeSprite, TypeDots } from '../components/common';
import { IconLock, IconMedal, IconStar } from '../components/ActionIcons';
import { SpeciesDetail } from '../components/SpeciesDetail';
import { AwakeningPips, AwakeningRow } from '../components/Awakening';
import { AttackStyleIcon } from '../components/AttackStyle';
import { RankBadge, StarChip } from '../components/StarChip';
import { useProgressive } from '../components/PokemonPicker';
import { plain } from '../../lib/text';

interface Group {
  key: string;
  speciesId: number;
  stars: number;
  items: Instance[];
  unlocked: Instance[];
  shinyCount: number;
  isNew: boolean;
  hasFavorite: boolean;
  canFuse: boolean;
  power: number;
  /** Highest level in the group (the card shows the best copy) */
  maxLevel: number;
  /** Awakening rank of the best copy */
  awakening: number;
  /** Stats of the best copy */
  stats: Record<StatKey, number>;
}

type Sort = 'recent' | 'dex' | 'rarity' | 'stars' | 'power' | StatKey | 'level';
/** What can be filtered by a minimum / maximum, and sorted on */
type Metric = 'power' | 'level' | StatKey;
const METRICS: { key: Metric; label: string }[] = [
  { key: 'power', label: 'Puissance' },
  { key: 'level', label: 'Niveau' },
  { key: 'hp', label: 'PV' },
  { key: 'atk', label: 'Attaque' },
  { key: 'def', label: 'Défense' },
  { key: 'spa', label: 'Atq. Spé.' },
  { key: 'spd', label: 'Déf. Spé.' },
  { key: 'spe', label: 'Vitesse' },
];
const valueOf = (g: Group, m: Metric) => (m === 'power' ? g.power : m === 'level' ? g.maxLevel : g.stats[m]);
const metricLabel = (m: Metric) => METRICS.find((x) => x.key === m)!.label;
const isMetric = (s: string): s is Metric => METRICS.some((x) => x.key === s);

/**
 * Copies of the same Pokémon with the same stars share a card. Once a Pokémon has the stars to awaken, the awakening rank
 * sets copies apart too: they only stack with the ones of the same rank.
 */
function buildGroups(list: Instance[], minAwakeningStars: number): Group[] {
  const map = new Map<string, Instance[]>();
  for (const i of list) {
    const k = `${i.speciesId}-${i.stars}${i.stars >= minAwakeningStars ? `-r${i.awakening}` : ''}`;
    map.set(k, [...(map.get(k) ?? []), i]);
  }
  return [...map.entries()].map(([key, items]) => {
    const unlocked = items.filter((i) => !i.locked);
    const first = items[0]!;
    // The card shows the best copy of the group: its level gives the power and the stats (not the first one in the list)
    const maxLevel = Math.max(...items.map((i) => i.level));
    const awakening = Math.max(...items.filter((i) => i.level === maxLevel).map((i) => i.awakening));
    return {
      key,
      items,
      unlocked,
      speciesId: first.speciesId,
      stars: first.stars,
      shinyCount: items.filter((i) => i.isShiny).length,
      isNew: items.some((i) => i.isNew),
      hasFavorite: items.some((i) => i.favorite),
      canFuse: unlocked.length >= FUSION.copiesRequired && first.stars < FUSION.maxStars,
      power: computePower(first.speciesId, first.stars, maxLevel, awakening),
      maxLevel,
      awakening,
      stats: computeStats(first.speciesId, first.stars, maxLevel, awakening),
    };
  });
}

/**
 * The species a search finds, each with how close it is to what is typed (the smallest first): its name (or number)
 * exactly, then a name starting with it, then containing it, then the evolutions and pre-evolutions of those (the
 * nearest first).
 */
function searchRanks(q: string): Map<number, number> {
  const ranks = new Map<number, number>();
  const keep = (id: number, rank: number) => ranks.set(id, Math.min(rank, ranks.get(id) ?? Infinity));
  const matches = (s: { id: number; name: string }) => plain(s.name).includes(q) || String(s.id) === q;
  for (const species of [...SPECIES, ...FORMS, ...REGIONAL_FORMS]) {
    const line = speciesLine(species.id);
    if (matches(species)) {
      const name = plain(species.name);
      keep(species.id, name === q || String(species.id) === q ? 0 : name.startsWith(q) ? 1 : 2);
      // What it evolved from
      line.slice(1).forEach((from, i) => keep(from.id, 3 + i));
    }
    // What it evolves into is found from here: something in its own line matches
    const from = line.findIndex(matches);
    if (from > 0) keep(species.id, 2 + from);
  }
  return ranks;
}

/** Has a copy of the group the level for one of its evolutions, waiting for the player to choose? */
const waitsToEvolve = (g: Group) => g.items.some((i) => evolutionChoices(i.speciesId, i.level).length > 0);

/**
 * Choose 3 to fuse: one shiny when there is one (the result is a shiny with one more star), completed with ordinary
 * copies; a second shiny only when there are not enough ordinary copies.
 */
function pickForFusion(g: Group): Instance[] {
  const shinies = g.unlocked.filter((i) => i.isShiny);
  const plain = g.unlocked.filter((i) => !i.isShiny);
  const picked = [...shinies.slice(0, 1), ...plain, ...shinies.slice(1)];
  return picked.slice(0, FUSION.copiesRequired);
}

export function CollectionPage() {
  const { data: list } = useCollection();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [rarity, setRarity] = useState<Rarity | ''>('');
  // up to two types, like in the Pokédex: two of them find the double-type Pokémon
  const [types, setTypes] = useState<TypeSlug[]>([]);
  const [onlyEvolving, setOnlyEvolving] = useState(false);
  const [sort, setSort] = useState<Sort>('recent');
  const [onlyFusable, setOnlyFusable] = useState(false);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyShiny, setOnlyShiny] = useState(false);
  // Filter on a stat: at least / at most this value
  const [metric, setMetric] = useState<Metric>('power');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [autoBusy, setAutoBusy] = useState(false);
  const { toast, setEvolution } = useUi();

  useMarkSeenOnLeave('/api/collection/seen', 'collection');

  const awakeningTuning = useAwakeningTuning();
  const groups = useMemo(
    () => buildGroups(list ?? [], awakeningTuning.minStars),
    [list, awakeningTuning.minStars],
  );
  const shown = useMemo(() => {
    const q = plain(search);
    const ranks = q ? searchRanks(q) : new Map<number, number>();
    const rank = (g: Group) => ranks.get(g.speciesId) ?? 0;
    const out = groups.filter((g) => {
      const s = getSpecies(g.speciesId);
      return (
        // Searching a Pokémon also finds its evolutions and pre-evolutions
        (!q || ranks.has(g.speciesId)) &&
        (!rarity || s.rarity === rarity) &&
        speciesHasTypes(s, types) &&
        (!onlyEvolving || waitsToEvolve(g)) &&
        (!onlyFusable || g.canFuse) &&
        (!onlyFavorites || g.hasFavorite) &&
        (!onlyShiny || g.shinyCount > 0) &&
        (min === '' || valueOf(g, metric) >= Number(min)) &&
        (max === '' || valueOf(g, metric) <= Number(max))
      );
    });
    const r = (g: Group) => RARITY_ORDER.indexOf(getSpecies(g.speciesId).rarity);
    const recent = (g: Group) => Math.max(...g.items.map((i) => new Date(i.obtainedAt).getTime()));
    const cmp: Record<Sort, (a: Group, b: Group) => number> = {
      recent: (a, b) => recent(b) - recent(a),
      dex: (a, b) => a.speciesId - b.speciesId || b.stars - a.stars,
      rarity: (a, b) => r(b) - r(a) || b.stars - a.stars,
      stars: (a, b) => b.stars - a.stars || r(b) - r(a),
      power: (a, b) => b.power - a.power,
      level: (a, b) => b.maxLevel - a.maxLevel || b.power - a.power,
      hp: (a, b) => b.stats.hp - a.stats.hp,
      atk: (a, b) => b.stats.atk - a.stats.atk,
      def: (a, b) => b.stats.def - a.stats.def,
      spa: (a, b) => b.stats.spa - a.stats.spa,
      spd: (a, b) => b.stats.spd - a.stats.spd,
      spe: (a, b) => b.stats.spe - a.stats.spe,
    };
    // When searching, the closest to what is typed come first; the chosen sort orders those that are as close
    return out.sort((a, b) => rank(a) - rank(b) || cmp[sort](a, b));
  }, [
    groups,
    search,
    rarity,
    types,
    sort,
    onlyEvolving,
    onlyFusable,
    onlyFavorites,
    onlyShiny,
    metric,
    min,
    max,
  ]);
  const { visible: visibleGroups, sentinel } = useProgressive(shown, 60);
  // The values the player is sorting or filtering on are written on the cards (the level is already there)
  const cardMetrics = [
    ...new Set([isMetric(sort) ? sort : null, min !== '' || max !== '' ? metric : null]),
  ].filter((m): m is Metric => m !== null && m !== 'level');

  const fusable = groups.filter((g) => g.canFuse);
  // Awakening a Pokémon moves it to the card of its new rank: the open window follows the Pokémon of that card there
  // (the card whose copies are the ones we were looking at, not another rank of the same species)
  const lastIds = useRef<Set<string>>(new Set());
  const byKey = groups.find((g) => g.key === selected) ?? null;
  const moved =
    !byKey && selected && lastIds.current.size
      ? ([...groups]
          .map((g) => ({ g, n: g.items.filter((i) => lastIds.current.has(i.id)).length }))
          .filter((x) => x.n > 0)
          .sort((x, y) => y.n - x.n)[0]?.g ?? null)
      : null;
  const current = byKey ?? moved;
  useEffect(() => {
    if (current) lastIds.current = new Set(current.items.map((i) => i.id));
    if (moved) setSelected(moved.key);
  }, [current, moved]);

  /** Fuse every group that does not need a player choice (no shiny consumed, nothing locked): the server does it all in one request. */
  const autoFuse = async () => {
    setAutoBusy(true);
    try {
      const r = await api.post<{ fusions: number; best: number }>('/api/collection/fuse-auto', {
        idempotencyKey: newIdempotencyKey(),
      });
      if (r.fusions) {
        sfx.shiny();
        [0, 4, 7, 12, 16].forEach((n, i) => setTimeout(() => sfx.coin(n), i * 110));
      }
      toast(
        r.fusions
          ? `${r.fusions} fusion${r.fusions > 1 ? 's' : ''} !${r.best >= 2 ? ` (jusqu’à ${r.best} ★)` : ''}`
          : 'Aucune fusion automatique possible.',
        r.fusions ? 'success' : 'info',
      );
      await qc.invalidateQueries({ queryKey: ['collection'] });
      // Pokémon fused away may have been in the team or were the partner: the team and the partner are read again
      void qc.invalidateQueries({ queryKey: ['pve'] });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    } finally {
      setAutoBusy(false);
      void qc.invalidateQueries({ queryKey: ['pokedex'] });
    }
  };

  if (!list) return <div className="loading">Chargement…</div>;

  return (
    <div className="page collection-page">
      <div className="toolbar">
        <input placeholder="Rechercher…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={rarity} onChange={(e) => setRarity(e.target.value as Rarity | '')}>
          <option value="">Toutes raretés</option>
          {RARITIES.map((r) => (
            <option key={r} value={r}>
              {RARITY_LABEL[r]}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="recent">Tri : Récents</option>
          <option value="dex">Tri : N° Pokédex</option>
          <option value="rarity">Tri : Rareté</option>
          <option value="stars">Tri : Étoiles</option>
          <option value="power">Tri : Puissance</option>
          <option value="level">Tri : Niveau</option>
          <option value="hp">Tri : PV</option>
          <option value="atk">Tri : Attaque</option>
          <option value="def">Tri : Défense</option>
          <option value="spa">Tri : Atq. Spé.</option>
          <option value="spd">Tri : Déf. Spé.</option>
          <option value="spe">Tri : Vitesse</option>
        </select>
        <label className="check">
          <input
            type="checkbox"
            checked={onlyFavorites}
            onChange={(e) => setOnlyFavorites(e.target.checked)}
          />{' '}
          ★ Favoris
        </label>
        <label className="check">
          <input type="checkbox" checked={onlyShiny} onChange={(e) => setOnlyShiny(e.target.checked)} /> ✦
          Shiny
        </label>
        <label
          className="check"
          title="Les Pokémon qui ont le niveau pour évoluer et attendent que tu choisisses leur évolution"
        >
          <input type="checkbox" checked={onlyEvolving} onChange={(e) => setOnlyEvolving(e.target.checked)} />{' '}
          Évolutions en attente ({groups.filter(waitsToEvolve).length})
        </label>
        {/* always on a line of their own, side by side */}
        <div className="fuse-line">
          <button className="btn btn-gold" disabled={autoBusy || fusable.length === 0} onClick={autoFuse}>
            ⚡ Fusion auto ({fusable.length})
          </button>
          <label className="check">
            <input type="checkbox" checked={onlyFusable} onChange={(e) => setOnlyFusable(e.target.checked)} />{' '}
            Fusions possibles
          </label>
        </div>
      </div>
      <TypeFilter value={types} onChange={setTypes} />
      <div className="toolbar stat-filter">
        <span className="stat-filter-label">Filtrer</span>
        <select
          value={metric}
          onChange={(e) => setMetric(e.target.value as Metric)}
          aria-label="Statistique filtrée"
        >
          {METRICS.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </select>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          placeholder="Min"
          value={min}
          onChange={(e) => setMin(e.target.value)}
          aria-label="Valeur minimale"
        />
        <span className="stat-filter-sep">à</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          placeholder="Max"
          value={max}
          onChange={(e) => setMax(e.target.value)}
          aria-label="Valeur maximale"
        />
        {(min !== '' || max !== '') && (
          <button
            className="btn btn-ghost small"
            onClick={() => {
              setMin('');
              setMax('');
            }}
          >
            Effacer
          </button>
        )}
        <small className="stat-filter-hint">
          Stats actuelles du meilleur exemplaire (étoiles, niveau, éveil).
        </small>
      </div>
      <p className="count">
        {shown.length === groups.length
          ? `${list.length} Pokémon · ${groups.length} groupes`
          : `${shown.length} groupes affichés sur ${groups.length} · ${list.length} Pokémon`}
      </p>

      {list.length === 0 ? (
        <div className="empty">Ta collection est vide. Va ouvrir des Balls !</div>
      ) : (
        <div className="poke-grid">
          {visibleGroups.map((g) => {
            const s = getSpecies(g.speciesId);
            return (
              <button
                key={g.key}
                className={`poke-card rarity-${s.rarity} ${g.canFuse ? 'fusable' : ''} ${g.shinyCount ? 'has-shiny' : ''}`}
                style={{ '--rc': RARITY_COLOR[s.rarity] } as CSSProperties}
                onClick={() => {
                  sfx.click();
                  setSelected(g.key);
                }}
              >
                {g.hasFavorite && (
                  <span className="fav-badge" title="Favori">
                    ★
                  </span>
                )}
                <AttackStyleIcon speciesId={g.speciesId} />
                {g.isNew && <span className="new-badge">NEW</span>}
                <span className="qty" title="Exemplaires">
                  ×{g.items.length}
                  {g.shinyCount > 0 && <span className="shiny-mark"> ✦{g.shinyCount}</span>}
                </span>
                <PokeSprite id={g.speciesId} shiny={g.shinyCount > 0} size={84} />
                <span className="name">{s.name}</span>
                <TypeDots types={s.types} />
                {cardMetrics.map((m) => (
                  <span key={m} className="card-metric">
                    {metricLabel(m)} <b>{valueOf(g, m)}</b>
                  </span>
                ))}
                {/* what sets the copies apart, on one line: the stars, the level of the best copy, then the awakening rank */}
                <span className="card-foot">
                  <StarChip n={g.stars} />
                  <span className="foot-level" title="Niveau de la meilleure copie">
                    Niv. {g.maxLevel}
                  </span>
                </span>
                {/* the awakening row keeps its place on every card, so that the cards of a row line up */}
                {g.awakening > 0 ? (
                  <AwakeningPips rank={g.awakening} size={9} />
                ) : (
                  <span className="awaken-pips awaken-pips-slot" aria-hidden />
                )}
                {g.canFuse && <span className="fuse-badge">FUSION</span>}
              </button>
            );
          })}
          {sentinel}
        </div>
      )}
      {current && <GroupDetail group={current} onClose={() => setSelected(null)} onEvolve={setEvolution} />}
    </div>
  );
}

function GroupDetail({
  group,
  onClose,
  onEvolve,
}: {
  group: Group;
  onClose: () => void;
  onEvolve: ReturnType<typeof useUi.getState>['setEvolution'];
}) {
  const s = getSpecies(group.speciesId);
  const qc = useQueryClient();
  const patch = usePatchPlayer();
  const awakeningTuning = useAwakeningTuning();
  const { toast, setTab, setPokedexTarget } = useUi();
  const [busy, setBusy] = useState(false);
  /** The Pokémon being evolved and the evolutions it can take */
  const [evolving, setEvolving] = useState<{ id: string; options: number[] } | null>(null);
  const shiny = group.shinyCount > 0;

  const act = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    } finally {
      setBusy(false);
    }
  };

  const fuse = () =>
    act(async () => {
      const pick = pickForFusion(group);
      if (pick.some((i) => i.isShiny) && pick.some((i) => !i.isShiny)) {
        if (
          !(await confirmDialog(
            'Fusionner un Chromatique avec des Pokémon normaux ? Le résultat restera Chromatique.',
            {
              title: 'Fusion avec un Chromatique',
              confirmLabel: 'Fusionner',
            },
          ))
        )
          return;
      } else if (pick.filter((i) => i.isShiny).length > 1) {
        if (
          !(await confirmDialog('Cette fusion va consommer plusieurs Chromatiques. Continuer ?', {
            title: 'Plusieurs Chromatiques',
            confirmLabel: 'Fusionner',
            danger: true,
          }))
        )
          return;
      }
      const r = await api.post<FuseResult>('/api/collection/fuse', {
        instanceIds: pick.map((i) => i.id),
        idempotencyKey: newIdempotencyKey(),
      });
      await qc.invalidateQueries({ queryKey: ['collection'] });
      void qc.invalidateQueries({ queryKey: ['pokedex'] });
      // the copies fused away may have been in the team (or the partner): read them again, or the team keeps invisible places
      void qc.invalidateQueries({ queryKey: ['pve'] });
      sfx.shiny();
      toast(`${s.name} passe à ${r.instance.stars} ★ !`, 'success');
      onClose();
    });

  /** The player picks which evolution a Pokémon with several takes */
  const evolveTo = (inst: Instance, to: number) =>
    act(async () => {
      const r = await api.post<EvolveResult>('/api/collection/evolve', {
        instanceId: inst.id,
        to,
        idempotencyKey: newIdempotencyKey(),
      });
      setEvolving(null);
      await qc.invalidateQueries({ queryKey: ['collection'] });
      void qc.invalidateQueries({ queryKey: ['pokedex'] });
      onClose();
      onEvolve({
        from: r.fromSpeciesId,
        to: r.toSpeciesId,
        shiny: r.instance.isShiny,
        stars: r.instance.stars,
      });
    });

  const release = (inst: Instance) =>
    act(async () => {
      if (
        (inst.isShiny || inst.awakening > 0) &&
        !(await confirmDialog(
          inst.awakening > 0
            ? `Relâcher ce Pokémon éveillé (rang ${inst.awakening}) ? Son éveil sera perdu.`
            : 'Relâcher ce Pokémon Chromatique ?',
          {
            title: 'Relâcher',
            confirmLabel: 'Relâcher',
            danger: true,
          },
        ))
      )
        return;
      const r = await api.post<{ gain: number; pokedollars: number }>('/api/collection/release', {
        instanceIds: [inst.id],
        idempotencyKey: newIdempotencyKey(),
      });
      patch({ pokedollars: r.pokedollars });
      sfx.coin(3);
      toast(`${s.name} a été confié au Professeur. +${r.gain} ₽`, 'success');
      await qc.invalidateQueries({ queryKey: ['collection'] });
      void qc.invalidateQueries({ queryKey: ['pve'] });
      if (group.items.length <= 1) onClose();
    });

  const showcase = (inst: Instance) =>
    act(async () => {
      const me = await api.get<{ showcase: { id: string }[] }>('/api/profile/me');
      const ids = me.showcase.map((m) => m.id).filter((id) => id !== inst.id);
      await api.post('/api/profile/showcase', {
        instanceIds: [inst.id, ...ids].slice(0, SOCIAL.showcaseSize),
      });
      sfx.coin(5);
      toast(`${s.name} est dans ta vitrine !`, 'success');
      void qc.invalidateQueries({ queryKey: ['profile'] });
    });

  const favorite = (inst: Instance) =>
    act(async () => {
      await api.post('/api/collection/favorite', { instanceId: inst.id, favorite: !inst.favorite });
      await qc.invalidateQueries({ queryKey: ['collection'] });
    });

  const lock = (inst: Instance) =>
    act(async () => {
      await api.post('/api/collection/lock', { instanceId: inst.id, locked: !inst.locked });
      await qc.invalidateQueries({ queryKey: ['collection'] });
    });

  // Forms: what the species can become with a form item (Plates, Orbs, Mega Stones: they drop from Raids)
  const { data: bag } = useFormItems();
  const owned = (item: string) => bag?.items.find((x) => x.slug === item)?.quantity ?? 0;
  const forms = FORMS.filter((f) => f.formOf === s.id && f.formItem);
  const [formFor, setFormFor] = useState<string | null>(null);
  const changeForm = (inst: Instance, item: string | null, form?: number) =>
    act(async () => {
      await api.post(item ? '/api/collection/form/attach' : '/api/collection/form/detach', {
        instanceId: inst.id,
        ...(item ? { item, form } : {}),
      });
      sfx.shiny();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['collection'] }),
        qc.invalidateQueries({ queryKey: ['form-items'] }),
      ]);
      toast(item ? 'Nouvelle forme !' : 'Objet retiré : le Pokémon reprend sa forme.', 'success');
      onClose();
    });

  return (
    <Modal onClose={onClose} className="detail-modal">
      <SpeciesDetail
        speciesId={s.id}
        shiny={shiny}
        stars={group.stars}
        awakening={group.awakening}
        power={group.power}
        owned={{ stats: group.stats, level: group.maxLevel }}
      />
      <div className="dex-link-row">
        <button
          className="btn btn-ghost small"
          onClick={() => {
            sfx.click();
            setPokedexTarget(baseSpeciesId(s.id));
            setTab('pokedex');
            onClose();
          }}
        >
          <img src="/assets/ui/pokedex.png" alt="" width={18} height={18} draggable={false} /> Voir dans le
          Pokédex
        </button>
      </div>

      {/* A Pokémon at the maximum of stars cannot be fused any more: no fusion box (its awakening is below) */}
      {group.stars < FUSION.maxStars && (
        <div className="fusion-box">
          <h4>Fusion</h4>
          <p className="fusion-recipe">
            {FUSION.copiesRequired} × {s.name} <StarChip n={group.stars} /> → <StarChip n={group.stars + 1} />{' '}
            (plus de stats : l’évolution se fait par niveau)
          </p>
          <div className="fusion-progress">
            {Array.from({ length: FUSION.copiesRequired }, (_, i) => (
              <span key={i} className={i < group.unlocked.length ? 'filled' : ''}>
                <PokeSprite id={s.id} size={40} silhouette={i >= group.unlocked.length} />
              </span>
            ))}
          </div>
          {group.items.length > group.unlocked.length && (
            <p className="fusion-locked-note">
              🔒 {group.items.length - group.unlocked.length} exemplaire
              {group.items.length - group.unlocked.length > 1
                ? 's verrouillés ne sont'
                : ' verrouillé n’est'}{' '}
              pas compté{group.items.length - group.unlocked.length > 1 ? 's' : ''} pour la fusion : clique
              sur le cadenas de la liste ci-dessous pour{' '}
              {group.items.length - group.unlocked.length > 1 ? 'les' : 'le'} déverrouiller.
            </p>
          )}
          <button className="btn btn-gold big" disabled={!group.canFuse || busy} onClick={() => fuse()}>
            ✦ Fusionner ✦
          </button>
        </div>
      )}

      {forms.length > 0 && (
        <div className="forms-box">
          <h4>Formes</h4>
          <p className="hint dark">
            Les objets de forme se trouvent, très rarement, dans les Raids et à la Mine. Attache-en un à un
            exemplaire ci-dessous pour changer sa forme.
          </p>
          <div className="forms-list">
            {forms.map((f) => {
              const have = owned(f.formItem!);
              return (
                <div key={f.id} className={`form-card ${have ? 'have' : ''}`}>
                  <PokeSprite id={f.id} size={52} silhouette={!have} />
                  <b>{have ? f.name : '? ? ?'}</b>
                  {have > 0 && <TypeDots types={f.types} />}
                  <small>
                    <ItemIcon slug={f.formItem!} size={20} /> {FORM_ITEM_BY_SLUG[f.formItem!]?.name}
                    {have ? ` ×${have}` : ' · à trouver en Raid'}
                  </small>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {evolving && (
        <div className="fusion-box">
          <h4>Évolution</h4>
          <div className="evo-choices">
            <p>Choisis l’évolution :</p>
            {evolving.options.map((id) => (
              <button
                key={id}
                className="evo-choice"
                disabled={busy}
                onClick={() => {
                  const inst = group.items.find((x) => x.id === evolving.id);
                  if (inst) void evolveTo(inst, id);
                }}
              >
                <PokeSprite id={id} size={64} shiny={shiny} />
                {getSpecies(id).name}
              </button>
            ))}
            <button className="btn btn-ghost small" onClick={() => setEvolving(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}

      <div className="instances">
        <h4>Exemplaires ({group.items.length})</h4>
        {group.stars < awakeningTuning.minStars && (
          <p className="awaken-hint">
            Éveil : à {awakeningTuning.minStars} ★ et niveau {BATTLE.maxLevel}, l’XP remplit une jauge qui
            donne des rangs d’éveil (×{Math.round((1 + awakeningTuning.bonusPerRank) * 100) / 100} de stats
            par rang).
          </p>
        )}
        {group.items.map((i) => (
          <div key={i.id} className="instance-row">
            <PokeSprite id={i.speciesId} shiny={i.isShiny} size={40} />
            <span>
              {i.isShiny ? '✦ Chromatique' : 'Normal'} · Niv. {i.level}
            </span>
            <RankBadge stars={i.stars} awakening={i.awakening} />
            <span className="date">{new Date(i.obtainedAt).toLocaleDateString('fr-FR')}</span>
            {evolutionChoices(i.speciesId, i.level).length > 0 && (
              <button
                className="btn btn-gold small"
                disabled={busy}
                onClick={() => setEvolving({ id: i.id, options: evolutionChoices(i.speciesId, i.level) })}
              >
                Évoluer
              </button>
            )}
            <button
              className="icon-btn act-btn"
              title="Mettre en vitrine"
              disabled={busy}
              onClick={() => showcase(i)}
            >
              <IconMedal />
            </button>
            {getSpecies(i.speciesId).formItem && (
              <button
                className="btn btn-ghost small"
                disabled={busy}
                title="Retirer l’objet : le Pokémon reprend sa forme et tu récupères l’objet"
                onClick={() => changeForm(i, null)}
              >
                <ItemIcon slug={getSpecies(i.speciesId).formItem!} size={18} /> Retirer
              </button>
            )}
            {forms.some((f) => owned(f.formItem!) > 0) && (
              <button
                className="btn btn-gold small"
                disabled={busy}
                onClick={() => setFormFor(formFor === i.id ? null : i.id)}
              >
                Forme
              </button>
            )}
            <button
              className={`icon-btn act-btn fav-btn ${i.favorite ? 'on' : ''}`}
              title={
                i.favorite
                  ? 'Retirer des favoris'
                  : 'Mettre en favori (affiché en premier pour choisir un partenaire)'
              }
              disabled={busy}
              onClick={() => favorite(i)}
            >
              <IconStar on={i.favorite} />
            </button>
            <button
              className={`icon-btn act-btn lock-btn ${i.locked ? 'on' : ''}`}
              title={i.locked ? 'Déverrouiller' : 'Verrouiller'}
              disabled={busy}
              onClick={() => lock(i)}
            >
              <IconLock locked={i.locked} />
            </button>
            <button className="btn btn-ghost small" disabled={busy || i.locked} onClick={() => release(i)}>
              Relâcher
            </button>
            <AwakeningRow inst={i} name={s.name} />
            {formFor === i.id && (
              <div className="form-chooser">
                {forms
                  .filter((f) => owned(f.formItem!) > 0)
                  .map((f) => (
                    <button
                      key={f.id}
                      className="form-choice"
                      disabled={busy}
                      onClick={() => changeForm(i, f.formItem!, f.id)}
                    >
                      <PokeSprite id={f.id} size={44} />
                      {f.name}
                      <small>
                        <ItemIcon slug={f.formItem!} size={16} /> {FORM_ITEM_BY_SLUG[f.formItem!]?.name}
                      </small>
                    </button>
                  ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}
