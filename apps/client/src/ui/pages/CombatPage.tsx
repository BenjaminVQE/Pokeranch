import { useQueryClient } from '@tanstack/react-query';
import {
  BALLS,
  BATTLE,
  PVE_REWARDS,
  REGION_NAMES,
  TOWER_BG,
  TOWER_SUMMIT,
  RARITY_COLOR,
  TYPE_BY_SLUG,
  computePower,
  getSpecies,
  type BallType,
  type GymMode,
} from '@pokeranch/shared';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { presenceLimits } from '../../lib/autoPresence';
import { setBgTimeout } from '../../lib/bgTimer';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { useCollection, usePatchPlayer, usePve } from '../../api/hooks';
import type { BattleResponse, Instance, PveState } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { artworkUrl, backgroundUrl, badgeUrl, spriteUrl, typeIconUrl } from '../../lib/assets';
import { useUi } from '../../stores/ui';
import { ItemIcon, Modal, PokeSprite, TypeBadge, TypeDots } from '../components/common';
import { GrassMap } from '../components/GrassMap';
import { ExtremeIcon, HardIcon } from '../components/TitleEmblem';
import { PokemonPicker, usePokemonFilters, useProgressive } from '../components/PokemonPicker';
import { AttackStyleIcon } from '../components/AttackStyle';
import { RankBadge, StarChip } from '../components/StarChip';
import { PowerTag } from '../components/PowerTag';

type Sub = 'grass' | 'gyms' | 'tower';

export function CombatPage({ sub }: { sub: Sub }) {
  const { data: pve } = usePve();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const {
    setBattle,
    toast,
    battle,
    evolution,
    autoFarm,
    setAutoFarm,
    stopAutoFarm,
    autoFarmAdd,
    autoPresenceAsk,
  } = useUi();
  const patch = usePatchPlayer();
  const autoFails = useRef(0);
  const startRef = useRef<
    ((path: string, body: object, intro: string, enemy: string) => Promise<void>) | null
  >(null);

  // Auto mode of the tall grass: one fight after the other, like by hand. It runs while the player is on this page of the
  // game (leaving it stops it) and goes on when they are on another tab or window.
  useEffect(() => {
    // (paused while a presence check waits for its answer)
    if (!autoFarm || sub !== 'grass' || battle || busy || evolution || autoFarm.askedAt !== null) return;
    // (a worker timer: it keeps its pace when the player is on another tab)
    const cancel = setBgTimeout(() => {
      autoFarmAdd({ fights: 1 });
      void startRef.current?.(
        '/api/pve/grass',
        { zoneId: autoFarm.zoneId },
        `Tu t’aventures dans : ${autoFarm.zoneName}…`,
        '',
      );
    }, 60);
    return cancel;
  }, [autoFarm, battle, busy, evolution, sub, autoFarmAdd]);
  // Presence check and session limit: the auto mode asks « still there? » now and then, and never runs more than a couple of
  // hours (timers of a worker: they keep their pace when the tab is hidden)
  const running = autoFarm !== null;
  const dueAt = autoFarm?.checkDueAt ?? 0;
  const askedAt = autoFarm?.askedAt ?? null;
  const startedAt = autoFarm?.startedAt ?? 0;
  useEffect(() => {
    if (!running) return;
    const lim = presenceLimits();
    return setBgTimeout(
      () => stopAutoFarm('Durée maximale d’une session atteinte : relance-la quand tu veux.'),
      Math.max(0, startedAt + lim.maxMs - Date.now()),
    );
  }, [running, startedAt, stopAutoFarm]);
  useEffect(() => {
    if (!running || askedAt !== null) return;
    return setBgTimeout(() => autoPresenceAsk(), Math.max(0, dueAt - Date.now()));
  }, [running, askedAt, dueAt, autoPresenceAsk]);
  useEffect(() => {
    if (!running || askedAt === null) return;
    const lim = presenceLimits();
    return setBgTimeout(
      () => stopAutoFarm('Pas de réponse au contrôle de présence : l’auto s’est arrêté.'),
      Math.max(0, askedAt + lim.answerMs - Date.now()),
    );
  }, [running, askedAt, stopAutoFarm]);

  // Leaving the tall grass (or the combat pages) stops it
  useEffect(() => {
    if (sub !== 'grass') stopAutoFarm('Tu as quitté les Hautes herbes.');
  }, [sub, stopAutoFarm]);
  useEffect(() => () => stopAutoFarm('Tu as quitté les Hautes herbes.'), [stopAutoFarm]);

  if (!pve) return <div className="loading">Chargement…</div>;

  const start = async (path: string, body: object, intro: string, enemyName: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const data = await api.post<BattleResponse>(path, { ...body, idempotencyKey: newIdempotencyKey() });
      patch({ pokedollars: data.pokedollars, balls: data.balls });
      // Warm the HTTP cache so the scene's own loader finds the sprites already downloaded
      for (const m of [...data.player, ...data.enemy]) new Image().src = spriteUrl(m.speciesId, !!m.shiny);
      setBattle({ data, intro, enemyName });
      autoFails.current = 0;
    } catch (e) {
      // The auto mode rides out a passing problem (network hiccup, rate limit, server restart — frequent when the tab is
      // in the background): it waits a little and tries again, and only stops after several failures in a row
      const passing = !(e instanceof ApiError) || e.status === 429 || e.status >= 500;
      if (useUi.getState().autoFarm && passing && autoFails.current < 5) {
        autoFails.current += 1;
        await new Promise<void>((r) => setBgTimeout(r, 2000 * autoFails.current));
      } else {
        sfx.error();
        stopAutoFarm('Un combat n’a pas pu se lancer.');
        toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
      }
    } finally {
      setBusy(false);
    }
  };
  startRef.current = start;

  return (
    <div className="page combat-page">
      <section className="combat-head">
        <TeamView pve={pve} onEdit={() => setPicking(true)} />
        <PartnerBonus pve={pve} />
      </section>

      {sub === 'grass' && (
        <GrassMap
          zones={pve.zones}
          badges={pve.badges}
          busy={busy}
          onExplore={(z) => start('/api/pve/grass', { zoneId: z.id }, `Tu t’aventures dans : ${z.name}…`, '')}
          autoZoneId={autoFarm?.zoneId ?? null}
          autoFights={autoFarm?.fights ?? 0}
          onAuto={(z) => {
            const now = Date.now();
            setAutoFarm({
              zoneId: z.id,
              zoneName: z.name,
              fights: 0,
              wins: 0,
              pokedollars: 0,
              startedAt: now,
              checkDueAt: now + presenceLimits().everyMs,
              askedAt: null,
            });
          }}
          onStopAuto={() => stopAutoFarm('Tu as arrêté l’auto.')}
        />
      )}

      {sub === 'gyms' && (
        <GymsView
          pve={pve}
          busy={busy}
          onFight={(g, mode) =>
            start(
              '/api/pve/gym',
              { gymIndex: g.index, hard: mode === 'hard', extreme: mode === 'extreme' },
              `${mode === 'hard' ? 'HARD · ' : mode === 'extreme' ? 'EXTRÊME · ' : ''}${g.title} ${g.leader} veut se battre !`,
              g.leader,
            )
          }
        />
      )}
      {sub === 'tower' && (
        <TowerView
          pve={pve}
          busy={busy}
          onFight={() =>
            start(
              '/api/pve/tower',
              {},
              `Étage ${pve.nextFloor.floor} : un dresseur de la Tour de Combat veut se battre !`,
              'Le dresseur',
            )
          }
        />
      )}

      {picking && <TeamPicker current={pve.team} onClose={() => setPicking(false)} />}
    </div>
  );
}

/** The partner's talent boosts the whole team, even if it does not fight. */
function PartnerBonus({ pve }: { pve: PveState }) {
  const qc = useQueryClient();
  const toast = useUi((s) => s.toast);
  const [picking, setPicking] = useState(false);
  const p = pve.partner;
  // The partner is chosen right here, with the same window as on the profile (no trip to the profile page)
  const choose = async (m: Instance) => {
    try {
      await api.post('/api/profile/me', { partnerInstanceId: m.id });
      sfx.coin(4);
      toast(`${getSpecies(m.speciesId).name} est ton partenaire !`, 'success');
      await Promise.all(['pve', 'profile'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    }
  };
  return (
    <div className={`partner-bonus ${p ? '' : 'none'}`}>
      <span className="panel-label">Partenaire</span>
      {p ? (
        <div className="partner-bonus-body">
          <PokeSprite id={p.speciesId} shiny={p.shiny} size={56} />
          <div>
            <b>
              {getSpecies(p.speciesId).name} · <span className="talent-name">{p.talent.name}</span>
            </b>
            <p>{p.talent.description}</p>
            {p.talent.scale > 1 && (
              <small className="talent-scale">
                Puissance ×{p.talent.scale.toFixed(1).replace('.', ',')} ({p.stars}★)
              </small>
            )}
          </div>
        </div>
      ) : (
        <p>Choisis un partenaire : son talent donne un bonus à toute ton équipe !</p>
      )}
      <button className="btn btn-blue small" onClick={() => setPicking(true)}>
        {p ? 'Changer' : 'Choisir'}
      </button>
      {picking && (
        <PokemonPicker
          title="Choisis ton partenaire"
          onClose={() => setPicking(false)}
          onPick={(m) => {
            setPicking(false);
            void choose(m);
          }}
        />
      )}
    </div>
  );
}

type GymView = PveState['gyms'][number];

/** Gyms and Leagues of every region, the current region selected by default */
function GymsView({
  pve,
  busy,
  onFight,
}: {
  pve: PveState;
  busy: boolean;
  onFight: (g: GymView, mode: GymMode) => void;
}) {
  // Hard mode: the same Arenas, much harder, once all of them are cleared; Extreme: a third time, once all Hard ones are
  const [mode, setMode] = useState<GymMode>('normal');
  const hard = mode !== 'normal';
  const modes = {
    normal: { gyms: pve.gyms, badges: pve.badges },
    hard: { gyms: pve.hard.gyms, badges: pve.hard.badges },
    extreme: { gyms: pve.extreme.gyms, badges: pve.extreme.badges },
  };
  const gyms = modes[mode].gyms;
  const startRegion = (list: GymView[], badges: number) =>
    list[Math.min(badges, list.length - 1)]!.regionIndex;
  const [region, setRegion] = useState(startRegion(pve.gyms, pve.badges));
  const switchMode = (m: GymMode) => {
    setMode(m);
    setRegion(startRegion(modes[m].gyms, modes[m].badges));
  };
  const regions = REGION_NAMES.map((name, r) => {
    const inRegion = gyms.filter((g) => g.regionIndex === r);
    return {
      name,
      r,
      gyms: inRegion,
      done: inRegion.every((g) => g.beaten),
      unlocked: inRegion[0]!.unlocked || inRegion[0]!.beaten,
    };
  });
  const sel = regions[region]!;
  return (
    <>
      <div className="difficulty-switch">
        <button className={mode === 'normal' ? 'active' : ''} onClick={() => switchMode('normal')}>
          Normal
        </button>
        <button
          className={`hard ${mode === 'hard' ? 'active' : ''}`}
          disabled={!pve.hard.unlocked}
          title={pve.hard.unlocked ? undefined : 'Termine toutes les Arènes pour débloquer le mode Hard'}
          onClick={() => switchMode('hard')}
        >
          {pve.hard.unlocked ? <HardIcon /> : '🔒'} Hard
          <small>
            {pve.hard.unlocked ? `${pve.hard.badges}/${pve.gyms.length}` : 'après toutes les Arènes'}
          </small>
        </button>
        <button
          className={`extreme ${mode === 'extreme' ? 'active' : ''}`}
          disabled={!pve.extreme.unlocked}
          title={
            pve.extreme.unlocked ? undefined : 'Termine toutes les Arènes Hard pour débloquer le mode Extrême'
          }
          onClick={() => switchMode('extreme')}
        >
          {pve.extreme.unlocked ? <ExtremeIcon /> : '🔒'} Extrême
          <small>
            {pve.extreme.unlocked ? `${pve.extreme.badges}/${pve.gyms.length}` : 'après tout le Hard'}
          </small>
        </button>
      </div>
      <div className="gen-tabs region-tabs">
        {regions.map((x) => (
          <button
            key={x.name}
            className={`${region === x.r ? 'active' : ''} ${x.unlocked ? '' : 'locked-tab'}`}
            onClick={() => setRegion(x.r)}
          >
            {x.unlocked ? '' : '🔒 '}
            {x.name}
            <small>
              {x.done ? '✔ Terminée' : `${x.gyms.filter((g) => g.beaten).length}/${x.gyms.length}`}
            </small>
          </button>
        ))}
      </div>
      {!sel.unlocked && (
        <p className="hint">
          Termine la Ligue de {regions[region - 1]?.name} pour débloquer {sel.name}.
        </p>
      )}
      <p className="hint rematch-note">
        Revanches du jour : <b>{pve.rematch.left}</b> / {pve.rematch.max}
        {pve.rematch.left === 0 ? ' — reviens demain, ou fais un tour dans les Hautes herbes !' : ''}
      </p>
      <div className="badge-case">
        {sel.gyms
          .filter((g) => !g.isLeague)
          .map((g) =>
            g.badgeSprite ? (
              <img
                key={g.index}
                src={badgeUrl(g.badgeSprite)}
                className={g.beaten ? 'won' : ''}
                title={`${g.badge} — ${g.leader}`}
                alt=""
              />
            ) : (
              <img
                key={g.index}
                src={typeIconUrl(g.type)}
                className={`round ${g.beaten ? 'won' : ''}`}
                title={g.badge}
                alt=""
              />
            ),
          )}
      </div>
      <div className="gym-list">
        {sel.gyms.map((g) => {
          const color = TYPE_BY_SLUG[g.type].color;
          const ace = g.team[g.team.length - 1]!;
          return (
            <article
              key={g.index}
              className={`gym-card ${mode === 'hard' ? 'hard' : ''} ${mode === 'extreme' ? 'extreme' : ''} ${g.beaten ? 'beaten' : ''} ${g.unlocked ? '' : 'locked'} ${g.isChampion ? 'champion' : ''}`}
              style={{ '--tc': color, '--bg': `url(${backgroundUrl(g.bg)})` } as CSSProperties}
            >
              {hard && <span className="hard-tag">{mode === 'extreme' ? 'EXTRÊME' : 'HARD'}</span>}
              <img className="gym-ace" src={artworkUrl(ace.speciesId)} alt="" />
              <div className="gym-info">
                <small>
                  {g.title} · {g.city}
                </small>
                <h3>{g.leader}</h3>
                <TypeBadge type={g.type} small />
                {g.style !== 'trio' && (
                  <small className="gym-style">
                    {g.style === 'ace' ? '★ As en dernier' : '⚔ Duo redoutable'}
                  </small>
                )}
                <div className="gym-team">
                  {g.team.map((m, i) => (
                    <span key={i} title={getSpecies(m.speciesId).name}>
                      <PokeSprite id={m.speciesId} size={44} silhouette={!g.unlocked && !g.beaten} />
                      {(g.unlocked || g.beaten) && <TypeDots types={getSpecies(m.speciesId).types} />}
                      <small>
                        Niv. {m.level}
                        {m.stars > 1 && <StarChip n={m.stars} />}
                      </small>
                    </span>
                  ))}
                </div>
              </div>
              <div className="gym-action">
                {g.badgeSprite && (
                  <img
                    className={`gym-badge ${g.beaten ? 'won' : ''}`}
                    src={badgeUrl(g.badgeSprite)}
                    alt=""
                  />
                )}
                {g.beaten && <span className="badge-ok">✔ {g.badge}</span>}
                {g.unlocked ? (
                  <button
                    className={`btn ${g.beaten ? 'btn-ghost' : 'btn-gold'}`}
                    disabled={busy || (g.beaten && pve.rematch.left === 0)}
                    title={g.beaten && pve.rematch.left === 0 ? 'Plus de revanche aujourd’hui' : undefined}
                    onClick={() => onFight(g, mode)}
                  >
                    {g.beaten ? `Revanche (${pve.rematch.left})` : 'Défier'}
                  </button>
                ) : (
                  <span className="lock">🔒</span>
                )}
                {!g.beaten && g.unlocked && (
                  <small className="gym-reward">
                    {g.reward.pokedollars.toLocaleString('fr-FR')} ₽
                    {Object.entries(g.reward.balls).map(([b, q]) => (
                      <span key={b}>
                        {' '}
                        +{q}
                        <ItemIcon slug={BALLS[b as BallType].itemSlug} size={18} />
                      </span>
                    ))}
                  </small>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

export function TeamView({ pve, onEdit }: { pve: PveState; onEdit: () => void }) {
  const { data: list } = useCollection();
  const team = pve.team.map((id) => list?.find((m) => m.id === id)).filter((m) => !!m);
  return (
    <div className="team-view">
      <span className="panel-label">Équipe</span>
      <div className="team-slots">
        {Array.from({ length: BATTLE.teamSize }, (_, i) => {
          const m = team[i];
          return (
            <div key={i} className="team-slot">
              {m ? (
                <>
                  <PokeSprite id={m.speciesId} shiny={m.isShiny} size={56} />
                  <small>Niv. {m.level}</small>
                  <RankBadge stars={m.stars} awakening={m.awakening} />
                </>
              ) : (
                <span className="empty-slot">—</span>
              )}
            </div>
          );
        })}
      </div>
      <button className="btn btn-blue small" onClick={onEdit}>
        Modifier
      </button>
    </div>
  );
}

export function TeamPicker({ current, onClose }: { current: string[]; onClose: () => void }) {
  const { data: list } = useCollection();
  const qc = useQueryClient();
  const { toast } = useUi();
  const [sel, setSel] = useState<string[]>(current);
  const { sorted, bar } = usePokemonFilters(list);
  const { visible, sentinel } = useProgressive(sorted);
  const toggle = (id: string) => {
    sfx.click();
    setSel((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : s.length >= BATTLE.teamSize ? s : [...s, id],
    );
  };
  // Order of the team: arrows on each place, or drag a place onto another
  const [drag, setDrag] = useState<number | null>(null);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= sel.length || from === to) return;
    sfx.click();
    setSel((s) => {
      const next = [...s];
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m!);
      return next;
    });
  };
  const save = async () => {
    try {
      await api.post('/api/pve/team', { instanceIds: sel });
      await qc.invalidateQueries({ queryKey: ['pve'] });
      toast('Équipe enregistrée !', 'success');
      onClose();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    }
  };
  // Leaving the window (click outside, ✕, Escape) keeps what was chosen: no need to press « Valider »
  const changed = sel.join(',') !== current.join(',');
  const closeAndSave = () => (changed && sel.length ? void save() : onClose());
  const closeRef = useRef(closeAndSave);
  closeRef.current = closeAndSave;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <Modal onClose={closeAndSave} className="team-picker">
      <h2>
        Ton équipe ({sel.length}/{BATTLE.teamSize})
      </h2>
      <p className="hint dark">
        Choisis jusqu’à {BATTLE.teamSize} Pokémon. Le premier entre en combat en premier.
      </p>
      {/* The chosen team: each Pokémon can be taken off here, no need to look for it in the list */}
      <div className="team-slots">
        {Array.from({ length: BATTLE.teamSize }, (_, i) => {
          const m = list?.find((x) => x.id === sel[i]);
          return m ? (
            <div
              key={m.id}
              className={`team-slot filled ${drag === i ? 'dragging' : ''}`}
              draggable
              onDragStart={() => setDrag(i)}
              onDragEnd={() => setDrag(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (drag !== null) move(drag, i);
                setDrag(null);
              }}
            >
              <span className="pick-order">{i + 1}</span>
              <PokeSprite id={m.speciesId} shiny={m.isShiny} size={44} />
              <span className="slot-name">
                <b>{getSpecies(m.speciesId).name}</b>
                <small>Niv. {m.level}</small>
              </span>
              <button
                type="button"
                className="slot-remove"
                aria-label={`Retirer ${getSpecies(m.speciesId).name}`}
                title="Retirer de l’équipe"
                onClick={() => toggle(m.id)}
              >
                ✕
              </button>
              {sel.length > 1 && (
                <span className="slot-move">
                  <button
                    type="button"
                    disabled={i === 0}
                    aria-label="Passer avant"
                    title="Passer avant"
                    onClick={() => move(i, i - 1)}
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    disabled={i === sel.length - 1}
                    aria-label="Passer après"
                    title="Passer après"
                    onClick={() => move(i, i + 1)}
                  >
                    ▶
                  </button>
                </span>
              )}
            </div>
          ) : (
            <div key={`empty-${i}`} className="team-slot empty">
              <span className="pick-order">{i + 1}</span>
              <small>Place libre</small>
            </div>
          );
        })}
      </div>
      {bar}
      <div className="picker-grid">
        {visible.map((m) => {
          const s = getSpecies(m.speciesId);
          const idx = sel.indexOf(m.id);
          return (
            <button
              key={m.id}
              className={`picker-item ${idx >= 0 ? 'selected' : ''}`}
              style={{ '--rc': RARITY_COLOR[s.rarity] } as CSSProperties}
              onClick={() => toggle(m.id)}
            >
              <AttackStyleIcon speciesId={m.speciesId} />
              {idx >= 0 && <span className="pick-order">{idx + 1}</span>}
              <PokeSprite id={m.speciesId} shiny={m.isShiny} size={56} />
              <b>{s.name}</b>
              <TypeDots types={s.types} />
              <span className="pick-stats">
                <small className="pick-level">Niv. {m.level}</small>
                <small className="pick-power" title="Puissance">
                  <PowerTag value={computePower(m.speciesId, m.stars, m.level, m.awakening)} />
                </small>
              </span>
              <RankBadge stars={m.stars} awakening={m.awakening} />
            </button>
          );
        })}
        {sentinel}
      </div>
      <button className="btn btn-red big" disabled={!sel.length} onClick={save}>
        Valider l’équipe
      </button>
    </Modal>
  );
}

function TowerView({ pve, busy, onFight }: { pve: PveState; busy: boolean; onFight: () => void }) {
  const f = pve.nextFloor;
  const balls = Object.entries(PVE_REWARDS.towerBalls(f.floor)) as [BallType, number][];
  return (
    <section
      className={`tower ${f.boss ? 'boss' : ''}`}
      style={{ '--bg': `url(${backgroundUrl(TOWER_BG)})` } as CSSProperties}
    >
      <div className="tower-floor">
        <small>Étage</small>
        <span>{f.floor}</span>
        {f.boss && <b className="boss-tag">BOSS</b>}
        {f.floor > TOWER_SUMMIT && <b className="beyond-tag">Au-delà du Sommet</b>}
      </div>
      <div className="tower-team">
        {f.team.map((m, i) => (
          <div key={i} className="tower-mon">
            <PokeSprite id={m.speciesId} size={96} />
            <b>{getSpecies(m.speciesId).name}</b>
            <span className="tower-types">
              {getSpecies(m.speciesId).types.map((t) => (
                <TypeBadge key={t} type={t} small />
              ))}
            </span>
            <small>Niv. {m.level}</small>
            <StarChip n={m.stars} />
            {(m.boost ?? 1) > 1 && (
              <small className="boost-chip" title="Au-delà du Sommet, les stats des ennemis sont multipliées">
                Stats ×{(m.boost ?? 1).toLocaleString('fr-FR', { maximumFractionDigits: 2 })}
              </small>
            )}
          </div>
        ))}
      </div>
      <div className="tower-reward">
        Récompense :{' '}
        <span className="pokedollars">
          {PVE_REWARDS.towerPokedollars(f.floor, pve.towerTuning).toLocaleString('fr-FR')} ₽
        </span>
        {balls.map(([b, q]) => (
          <span key={b}>
            {' '}
            +{q} <ItemIcon slug={BALLS[b].itemSlug} size={22} />
          </span>
        ))}
      </div>
      <button className="btn btn-gold big" disabled={busy} onClick={onFight}>
        Combattre l’étage {f.floor}
      </button>
      <p className="hint">
        Chaque étage ne se gagne qu’une fois. Un boss tous les 10 étages, des légendaires à partir de l’étage
        30 !
      </p>
    </section>
  );
}
