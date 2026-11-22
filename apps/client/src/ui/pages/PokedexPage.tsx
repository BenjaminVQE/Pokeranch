import { useQueryClient } from '@tanstack/react-query';
import {
  BALLS,
  EVOLUTION_LEVELS,
  GACHA,
  REGIONAL_FORMS,
  SPECIES,
  TYPE_BY_SLUG,
  TYPE_SLUGS,
  getSpecies,
  type BallType,
  type FormRegion,
  type SpeciesData,
  type TypeSlug,
} from '@pokeranch/shared';
import { useEffect, useMemo, useState } from 'react';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { usePokedex } from '../../api/hooks';
import type { PokedexEntry } from '../../api/types';
import { playCry, sfx } from '../../audio/sfx';
import { artworkUrl, dexNumber } from '../../lib/assets';
import { useUi } from '../../stores/ui';
import { useMarkSeenOnLeave } from '../../lib/useMarkSeenOnLeave';
import { ItemIcon, Modal, PokeSprite, RarityTag, StatBar, TypeBadge } from '../components/common';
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
const REGION_CHIPS = Object.keys(REGION_LABEL) as FormRegion[];

/** Lower case without accents: « Pikachu », « pikachü » and « PIKACHU » are the same search */
const plain = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export function PokedexPage() {
  const { data: dex } = usePokedex();
  const qc = useQueryClient();
  const { toast } = useUi();
  const [gen, setGen] = useState<number | 'regional'>(1);
  const [rg, setRg] = useState<FormRegion | ''>('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [type, setType] = useState<TypeSlug | ''>('');

  useMarkSeenOnLeave('/api/pokedex/seen', 'pokedex');

  const byId = useMemo(() => new Map((dex?.entries ?? []).map((e) => [e.speciesId, e])), [dex]);
  // A search looks in every region at once. Names and types only count for Pokémon the player has seen (the others
  // stay « ??? »); a number always works.
  const needle = plain(q);
  const asNumber = /^(?:n\s*°?|#)?\s*0*(\d{1,4})$/.exec(needle)?.[1];
  const searching = needle !== '' || type !== '';
  const pool: SpeciesData[] = searching
    ? [...SPECIES, ...REGIONAL_FORMS]
    : gen === 'regional'
      ? REGIONAL_FORMS.filter((s) => !rg || s.region === rg)
      : SPECIES.filter((s) => s.generation === gen);
  const list = pool
    .filter((s) => {
      const e = byId.get(s.id);
      if (filter === 'caught') return e?.caught;
      if (filter === 'missing') return !e?.caught;
      if (filter === 'shiny') return e?.caughtShiny;
      return true;
    })
    .filter((s) => {
      if (!searching) return true;
      const e = byId.get(s.id);
      if (type && !(e?.seen && s.types.includes(type))) return false;
      if (!needle) return true;
      if (asNumber && s.id === Number(asNumber)) return true;
      return !!e?.seen && plain(s.name).includes(needle);
    });

  if (!dex) return <div className="loading">Chargement…</div>;
  const pct = (dex.caughtCount / dex.total) * 100;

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

  const genCaught = (g: number) => SPECIES.filter((s) => s.generation === g && byId.get(s.id)?.caught).length;
  const genTotal = (g: number) => SPECIES.filter((s) => s.generation === g).length;

  return (
    <div className="page pokedex-page">
      <section className="dex-progress">
        <div className="dex-count">
          <span className="big">{dex.caughtCount}</span> / {dex.total} capturés ·{' '}
          <span className="shiny-mark">✦ {dex.shinyCount}</span> Chromatiques
        </div>
        <div className="progress-bar">
          <div style={{ width: `${pct}%` }} />
        </div>
        <div className={`charm-card ${dex.shinyCharm ? 'owned' : ''}`}>
          <ItemIcon slug="shiny-charm" size={40} />
          <div>
            <b>Charme Chroma</b>
            <p>
              {dex.shinyCharm
                ? `Obtenu ! Tes chances de Chromatique sont multipliées par ${GACHA.shinyCharmMultiplier}.`
                : `Complète tout le Pokédex (${dex.caughtCount}/${dex.total}) pour l’obtenir : chances de Chromatique ×${GACHA.shinyCharmMultiplier} !`}
            </p>
          </div>
        </div>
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
      </section>

      <div className="gen-tabs">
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
        <button
          className={gen === 'regional' && !searching ? 'active' : ''}
          onClick={() => {
            setQ('');
            setType('');
            setGen('regional');
          }}
        >
          Formes régionales
          <small>
            {dex.regional?.caught ?? 0}/{REGIONAL_FORMS.length}
          </small>
        </button>
      </div>
      {gen === 'regional' && !searching && (
        <div className="toolbar">
          <button className={`chip ${rg === '' ? 'active' : ''}`} onClick={() => setRg('')}>
            Toutes
          </button>
          {REGION_CHIPS.map((r) => (
            <button key={r} className={`chip ${rg === r ? 'active' : ''}`} onClick={() => setRg(r)}>
              {REGION_LABEL[r]}
            </button>
          ))}
        </div>
      )}
      <div className="toolbar dex-search">
        <input
          type="search"
          placeholder="Chercher un Pokémon (nom ou n°)…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQ('')}
        />
        <select value={type} onChange={(e) => setType(e.target.value as TypeSlug | '')}>
          <option value="">Tous les types</option>
          {TYPE_SLUGS.map((t) => (
            <option key={t} value={t}>
              {TYPE_BY_SLUG[t].name}
            </option>
          ))}
        </select>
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
      {searching && (
        <p className="hint">
          {list.length} résultat{list.length > 1 ? 's' : ''} dans toutes les régions. Seuls les Pokémon déjà
          vus sont trouvables par leur nom ou leur type (le n° marche toujours).
        </p>
      )}
      <div className="toolbar">
        {(['all', 'caught', 'missing', 'shiny'] as Filter[]).map((f) => (
          <button key={f} className={`chip ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
            {{ all: 'Tous', caught: 'Capturés', missing: 'Manquants', shiny: '✦ Chromatiques' }[f]}
          </button>
        ))}
      </div>

      <div className="dex-grid">
        {list.map((s) => {
          const e = byId.get(s.id);
          return (
            <button
              key={s.id}
              className={`dex-cell ${e?.caught ? 'caught' : ''}`}
              onClick={() => setSelected(s.id)}
            >
              {e?.isNew && <span className="new-badge">NEW</span>}
              {e?.caughtShiny && <span className="shiny-mark corner">✦</span>}
              {s.region && <span className={`region-tag ${s.region}`}>{REGION_LABEL[s.region]}</span>}
              <PokeSprite id={s.id} size={72} silhouette={!e?.caught} />
              <span className="num">{dexNumber(s.regionalOf ?? s.id)}</span>
              <span className="name">{e?.seen ? s.name : '???'}</span>
            </button>
          );
        })}
      </div>
      {selected !== null && (
        <DexDetail
          species={getSpecies(selected)}
          entry={byId.get(selected)}
          entries={byId}
          onClose={() => setSelected(null)}
          onNavigate={setSelected}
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
}: {
  species: SpeciesData;
  entry?: PokedexEntry;
  /** Every entry, to hide the forms of the evolution line that the player does not have yet */
  entries: Map<number, PokedexEntry>;
  onClose: () => void;
  onNavigate: (id: number) => void;
}) {
  const [shiny, setShiny] = useState(false);
  const caught = !!entry?.caught;
  useEffect(() => {
    setShiny(false);
  }, [s.id]);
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
