import { useQueryClient } from '@tanstack/react-query';
import {
  BALLS,
  EVOLUTION_LEVELS,
  GACHA,
  REGIONAL_FORMS,
  REGIONAL_GEN,
  SPECIES,
  regionalsOfGen,
  TYPE_BY_SLUG,
  TYPE_SLUGS,
  getSpecies,
  type BallType,
  type FormRegion,
  type SpeciesData,
  type TypeSlug,
} from '@pokeranch/shared';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { usePokedex } from '../../api/hooks';
import type { PokedexEntry } from '../../api/types';
import { playCry, sfx } from '../../audio/sfx';
import { artworkUrl, dexNumber, typeIconUrl } from '../../lib/assets';
import { useUi } from '../../stores/ui';
import { useMarkSeenOnLeave } from '../../lib/useMarkSeenOnLeave';
import { ItemIcon, Modal, PokeSprite, RarityTag, StatBar, TypeBadge } from '../components/common';
import { MoveList } from '../components/SpeciesDetail';
import { TalentInfo } from '../components/TalentInfo';

const GENS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const GEN_REGION = ['', 'Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Unys', 'Kalos', 'Alola', 'Galar', 'Paldea'];
type Filter = 'all' | 'caught' | 'missing' | 'shiny';
const REGION_LABEL: Record<FormRegion, string> = {
  alola: 'Alola',
  galar: 'Galar',
  hisui: 'Hisui',
  paldea: 'Paldea',
};

/** Lower case without accents: « Pikachu », « pikachü » and « PIKACHU » are the same search */
const plain = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** The Pokédex */
export function PokedexPage() {
  useMarkSeenOnLeave('/api/pokedex/seen', 'pokedex');
  return <PokedexView />;
}

function PokedexView() {
  // The shiny Pokédex is this same page switched to the shiny pictures (a tick next to the region tabs)
  const [shiny, setShiny] = useState(false);
  const { data: dex } = usePokedex();
  const qc = useQueryClient();
  const { toast } = useUi();
  const [gen, setGen] = useState(1);
  const [filter, setFilter] = useState<Filter>('all');
  // The Pokémon opened, and the ones visited before it (the « Retour » button of the sheet goes back along it)
  const [trail, setTrail] = useState<number[]>([]);
  const selected = trail.length ? trail[trail.length - 1]! : null;
  // Sent here from a Collection card: the region tab of that Pokémon, and its sheet open
  const pokedexTarget = useUi((u) => u.pokedexTarget);
  useEffect(() => {
    if (pokedexTarget === null) return;
    const sp = getSpecies(pokedexTarget);
    setQ('');
    setType('');
    setFilter('all');
    setGen(sp.region ? REGIONAL_GEN[sp.region] : sp.generation);
    setTrail([pokedexTarget]);
    useUi.getState().setPokedexTarget(null);
  }, [pokedexTarget]);
  const [q, setQ] = useState('');
  const [type, setType] = useState<TypeSlug | ''>('');

  const byId = useMemo(() => new Map((dex?.entries ?? []).map((e) => [e.speciesId, e])), [dex]);
  // A search looks in every region at once, among every Pokémon (seen or not): the player does not have to know in
  // which Pokédex it is. A Pokémon found this way shows its name (its picture stays a silhouette until it is caught).
  const needle = plain(q);
  const asNumber = /^(?:n\s*°?|#)?\s*0*(\d{1,4})$/.exec(needle)?.[1];
  const searching = needle !== '' || type !== '';
  const pool: SpeciesData[] = searching
    ? [...SPECIES, ...REGIONAL_FORMS]
    : [...SPECIES.filter((s) => s.generation === gen), ...regionalsOfGen(gen)];
  // What counts as « owned » in this Pokédex: caught, or caught in shiny
  const has = (id: number) => (shiny ? !!byId.get(id)?.caughtShiny : !!byId.get(id)?.caught);
  const list = pool
    .filter((s) => {
      const e = byId.get(s.id);
      if (filter === 'caught') return has(s.id);
      if (filter === 'missing') return !has(s.id);
      if (filter === 'shiny') return e?.caughtShiny;
      return true;
    })
    .filter((s) => {
      if (!searching) return true;
      if (type && !s.types.includes(type)) return false;
      if (!needle) return true;
      if (asNumber && (s.regionalOf ?? s.id) === Number(asNumber)) return true;
      return plain(s.name).includes(needle);
    });

  if (!dex) return <div className="loading">Chargement…</div>;
  const pct = ((shiny ? dex.shinyCount : dex.caughtCount) / dex.total) * 100;

  const claim = async (p: number) => {
    try {
      await api.post('/api/pokedex/milestone', { pct: p, idempotencyKey: newIdempotencyKey() });
      [0, 4, 7, 12].forEach((s, i) => setTimeout(() => sfx.coin(s), i * 100));
      sfx.fanfare();
      toast(`Palier ${p}% récupéré !`, 'success');
      void qc.invalidateQueries({ queryKey: ['pokedex'] });
      void qc.invalidateQueries({ queryKey: ['player'] });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    }
  };

  // (a region's tab also lists its regional forms)
  const genCaught = (g: number) =>
    [...SPECIES.filter((s) => s.generation === g), ...regionalsOfGen(g)].filter((s) => has(s.id)).length;
  const genTotal = (g: number) => SPECIES.filter((s) => s.generation === g).length + regionalsOfGen(g).length;

  return (
    <div className="page pokedex-page">
      <section className="dex-progress">
        {shiny ? (
          <>
            <div className="dex-count">
              <span className="big shiny-mark">✦ {dex.shinyCount}</span> / {dex.total} chromatiques
            </div>
            <div className="progress-bar">
              <div style={{ width: `${pct}%` }} />
            </div>
            <p className="hint">
              Chaque case montre la version chromatique du Pokémon : en couleur quand tu l’as obtenue, en
              silhouette sinon. Le Charme Chroma (chances ×{GACHA.shinyCharmMultiplier}) s’obtient en
              complétant le Pokédex normal.
            </p>
          </>
        ) : (
          <>
            <div className="dex-count">
              <span className="big">{dex.caughtCount}</span> / {dex.total} capturés ·{' '}
              <span className="shiny-mark">✦ {dex.shinyCount}</span> Chromatiques
            </div>
            <div className="progress-bar">
              <div style={{ width: `${pct}%` }} />
            </div>
            <p className="hint">
              Complète tout le Pokédex pour obtenir le Charme Chroma (chances de Chromatique ×
              {GACHA.shinyCharmMultiplier}){dex.shinyCharm ? ' : obtenu !' : '.'} Il se retrouve dans ton Sac.
            </p>
            <div className="milestones">
              {dex.milestones.map((m) => {
                const reached = dex.caughtCount >= m.required;
                return (
                  <button
                    key={m.pct}
                    className={`milestone ${m.claimed ? 'claimed' : reached ? 'ready' : ''}`}
                    disabled={m.claimed || !reached}
                    onClick={() => claim(m.pct)}
                    title={`${m.required} Pokémon`}
                  >
                    <b>{m.pct}%</b>
                    <span>
                      {m.pokedollars.toLocaleString('fr-FR')} ₽
                      {Object.entries(m.balls).map(([b, q]) => (
                        <span key={b}>
                          {' '}
                          + {q}
                          <ItemIcon slug={BALLS[b as BallType].itemSlug} size={18} />
                        </span>
                      ))}
                    </span>
                    {m.claimed ? '✔' : reached ? 'Récupérer !' : `${m.required}`}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      <div className="gen-tabs">
        <label className={`shiny-toggle ${shiny ? 'on' : ''}`} title="Voir les versions chromatiques">
          <input type="checkbox" checked={shiny} onChange={(e) => setShiny(e.target.checked)} />✦ Pokédex
          Shiny
        </label>
        {GENS.map((g) => (
          <button
            key={g}
            className={gen === g && !searching ? 'active' : ''}
            onClick={() => {
              setQ('');
              setType('');
              setGen(g);
            }}
          >
            {GEN_REGION[g]}
            <small>
              {genCaught(g)}/{genTotal(g)}
            </small>
          </button>
        ))}
      </div>
      <div className="toolbar dex-search">
        <input
          type="search"
          placeholder="Chercher un Pokémon (nom ou n°)…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQ('')}
        />
        {searching && (
          <button
            className="chip"
            onClick={() => {
              setQ('');
              setType('');
            }}
          >
            ✕ Effacer
          </button>
        )}
      </div>
      <div className="dex-types" role="group" aria-label="Filtrer par type">
        {TYPE_SLUGS.map((t) => (
          <button
            key={t}
            className={`dex-type ${type === t ? 'on' : ''}`}
            style={{ '--tc': TYPE_BY_SLUG[t].color } as CSSProperties}
            aria-pressed={type === t}
            onClick={() => setType(type === t ? '' : t)}
          >
            <img src={typeIconUrl(t)} alt="" />
            {TYPE_BY_SLUG[t].name}
          </button>
        ))}
      </div>
      {searching && (
        <p className="hint">
          {list.length} résultat{list.length > 1 ? 's' : ''} dans tous les Pokédex.
        </p>
      )}
      <div className="toolbar">
        {(shiny
          ? (['all', 'caught', 'missing'] as Filter[])
          : (['all', 'caught', 'missing', 'shiny'] as Filter[])
        ).map((f) => (
          <button key={f} className={`chip ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
            {
              {
                all: 'Tous',
                caught: shiny ? '✦ Obtenus' : 'Capturés',
                missing: 'Manquants',
                shiny: '✦ Chromatiques',
              }[f]
            }
          </button>
        ))}
      </div>

      <div className="dex-grid">
        {list.map((s) => {
          const e = byId.get(s.id);
          return (
            <button
              key={s.id}
              className={`dex-cell ${has(s.id) ? 'caught' : ''} ${shiny ? 'shiny-cell' : ''}`}
              onClick={() => setTrail([s.id])}
            >
              {!shiny && e?.isNew && <span className="new-badge">NEW</span>}
              {e?.caughtShiny && <span className="shiny-mark corner">✦</span>}
              {s.region && <span className={`region-tag ${s.region}`}>{REGION_LABEL[s.region]}</span>}
              <PokeSprite id={s.id} shiny={shiny} size={72} silhouette={!has(s.id)} />
              <span className="num">{dexNumber(s.regionalOf ?? s.id)}</span>
              <span className="name">{(shiny ? e?.caughtShiny : e?.seen) || searching ? s.name : '???'}</span>
            </button>
          );
        })}
      </div>
      {selected !== null && (
        <DexDetail
          species={getSpecies(selected)}
          entry={byId.get(selected)}
          entries={byId}
          startShiny={shiny}
          onClose={() => setTrail([])}
          onNavigate={(id) => setTrail((t) => (t[t.length - 1] === id ? t : [...t, id]))}
          onBack={trail.length > 1 ? () => setTrail((t) => t.slice(0, -1)) : undefined}
        />
      )}
    </div>
  );
}

function evolutionLine(s: SpeciesData): SpeciesData[][] {
  let root = s;
  while (root.evolvesFrom) root = getSpecies(root.evolvesFrom);
  const stages: SpeciesData[][] = [];
  let level = [root];
  while (level.length) {
    stages.push(level);
    level = level.flatMap((x) => x.evolvesTo.map(getSpecies));
  }
  return stages;
}

function DexDetail({
  species: s,
  entry,
  entries,
  onClose,
  onNavigate,
  onBack,
  startShiny = false,
}: {
  species: SpeciesData;
  entry?: PokedexEntry;
  /** Every entry, to hide the forms of the evolution line that the player does not have yet */
  entries: Map<number, PokedexEntry>;
  onClose: () => void;
  onNavigate: (id: number) => void;
  /** Back to the Pokémon seen just before (when one was) */
  onBack?: () => void;
  /** Opens on the shiny picture when the player has it (the shiny Pokédex) */
  startShiny?: boolean;
}) {
  const [shiny, setShiny] = useState(startShiny && !!entry?.caughtShiny);
  const caught = !!entry?.caught;
  useEffect(() => {
    setShiny(startShiny && !!entry?.caughtShiny);
  }, [s.id, startShiny, entry?.caughtShiny]);
  return (
    <Modal onClose={onClose} className="dex-modal">
      <div className="dex-detail">
        <div className="dex-art">
          <img
            src={artworkUrl(s.id, shiny)}
            className={caught ? '' : 'silhouette'}
            alt=""
            onClick={() => caught && playCry(s.id)}
          />
          {entry?.caughtShiny && (
            <button className="btn btn-ghost small" onClick={() => setShiny(!shiny)}>
              {shiny ? 'Normal' : '✦ Chromatique'}
            </button>
          )}
        </div>
        <div className="dex-info">
          {onBack && (
            <button className="btn btn-ghost small dex-back" onClick={onBack}>
              ← Retour
            </button>
          )}
          <div className="dex-num">{dexNumber(s.id)}</div>
          <h2>{caught ? s.name : '???'}</h2>
          {caught ? (
            <>
              <div className="genus">{s.genus}</div>
              <div className="badges">
                {s.types.map((t) => (
                  <TypeBadge key={t} type={t} />
                ))}
                <RarityTag rarity={s.rarity} />
              </div>
              <p className="flavor">{s.flavor}</p>
              <TalentInfo speciesId={s.id} />
              <div className="hw">
                Taille : {(s.height / 10).toLocaleString('fr-FR')} m · Poids :{' '}
                {(s.weight / 10).toLocaleString('fr-FR')} kg
              </div>
              <button className="btn btn-ghost small" onClick={() => playCry(s.id)}>
                🔊 Cri
              </button>
              <div className="stats">
                <StatBar label="PV" value={s.stats.hp} />
                <StatBar label="Attaque" value={s.stats.atk} />
                <StatBar label="Défense" value={s.stats.def} />
                <StatBar label="Atq. Spé." value={s.stats.spa} />
                <StatBar label="Déf. Spé." value={s.stats.spd} />
                <StatBar label="Vitesse" value={s.stats.spe} />
              </div>
              <div className="moves">
                <h4>Attaques</h4>
                <MoveList moves={s.moves} />
              </div>
            </>
          ) : (
            <p className="flavor">
              Pokémon pas encore capturé. Ouvre des Balls ou fais évoluer tes Pokémon par fusion pour le
              découvrir !
            </p>
          )}
        </div>
      </div>
      {caught && (
        <div className="evo-line">
          {evolutionLine(s).map((stage, i) => (
            <div key={i} className="evo-stage">
              {i > 0 && (
                <span
                  className="arrow"
                  title={`Évolue au niveau ${EVOLUTION_LEVELS[String(stage[0]!.id)]}${stage.length > 1 ? ' (au choix du joueur)' : ''}`}
                >
                  ▶ Niv.{' '}
                  {stage.length > 1
                    ? Math.min(...stage.map((x) => EVOLUTION_LEVELS[String(x.id)] ?? 0))
                    : EVOLUTION_LEVELS[String(stage[0]!.id)]}
                </span>
              )}
              <div className="evo-options">
                {stage.map((x) => (
                  <button
                    key={x.id}
                    className={x.id === s.id ? 'current' : ''}
                    onClick={() => onNavigate(x.id)}
                  >
                    <PokeSprite id={x.id} size={56} silhouette={!entries.get(x.id)?.caught} />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
