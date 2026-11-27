import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BALLS,
  CITY,
  isWalls,
  rampartBoost,
  FORM_ITEM_BY_SLUG,
  bossTeam,
  campMonLevel,
  campTeam,
  gatherSeconds,
  getSpecies,
  marchSeconds,
  reachOf,
  terrainAt,
  WORLD,
  worldPower,
  yieldFromLoad,
  type WorldNodeType,
  RESEARCH,
  researchShare,
  type ResearchTech,
  WORLD_QUESTS,
  ARENA,
  DOJO,
  TYPES,
  arenaBoost,
  dojoBoost,
  type TypeSlug,
  SANCTUARY,
} from '@pokeranch/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, newIdempotencyKey } from '../../api/client';
import { usePlayer, useWorld } from '../../api/hooks';
import type {
  BattleResponse,
  BuildingsCollect,
  CityBuildingType,
  CityBuildingView,
  WorldArea,
  WorldArmy,
  WorldReport,
  Rally,
  ScoutReport,
  WorldState,
} from '../../api/types';
import { sfx } from '../../audio/sfx';
import { useGuild } from '../../api/hooks';
import { useUi } from '../../stores/ui';
import { Modal, PokeSprite, TypeBadge } from '../components/common';
import { MapMenu, type MenuItem } from '../components/MapMenu';
import { BossHealth, BossRewards, BossSchedule, BossTop, useBoss } from '../components/BossInfo';
import { RealmButton } from '../components/RealmPanel';
import { CityPlacement } from '../components/CityPlacement';
import { WorldTutorial, currentTutorialStep } from '../components/WorldTutorial';
import { wallStyle } from '../components/worldArt';
import { PowerTag } from '../components/PowerTag';
import { PokemonPicker } from '../components/PokemonPicker';
import { RaidCrystalModal } from '../components/RaidCrystalModal';
import { WorldProfileBody, WorldProfileHover, useWorldProfile } from '../components/WorldProfile';
import {
  WorldMap,
  type Box,
  type OrderTarget,
  type Placing,
  type Selection,
  type WorldMapHandle,
} from '../components/WorldMap';

const nf = (n: number) => n.toLocaleString('fr-FR');
const money = (n: number) => `${nf(n)} ₽`;
function fmt(sec: number) {
  if (sec < 60) return `${Math.max(0, Math.round(sec))} s`;
  if (sec < 3600) return `${Math.floor(sec / 60)} min ${String(Math.round(sec % 60)).padStart(2, '0')} s`;
  return `${Math.floor(sec / 3600)} h ${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}`;
}
const NODE_LABEL: Record<WorldNodeType, string> = {
  mine: 'Mine de Pokédollars',
  berry: 'Champ de Baies',
  lab: 'Labo abandonné',
};
const NODE_UNIT: Record<WorldNodeType, string> = { mine: '₽', berry: 'Baies', lab: 'Balls' };
const STATUS_LABEL: Record<string, string> = {
  home: 'À la maison',
  marching: 'En route',
  gathering: 'Récolte en cours',
  returning: 'Retour à la ville',
  garrison: 'En renfort',
  standing: 'Postée sur la carte',
  rallying: 'Ralliement en cours',
};

const post = <T,>(path: string, body: object) =>
  api.post<T>(path, { ...body, idempotencyKey: newIdempotencyKey() });

/** A player with no city yet places it on the map first (the plots left depend on the cities already there) */
function WorldGate() {
  const { data } = useQuery({
    queryKey: ['world-placement', 0],
    queryFn: () => api.get<{ hasCity: boolean }>('/api/world/placement?realm=0'),
    refetchOnMount: 'always',
  });
  if (!data) return <p className="wp-note">Chargement…</p>;
  return data.hasCity ? <WorldView /> : <CityPlacement />;
}

/** The world opens after the first region's gyms: until then, show how far along the player is */
export function WorldPage() {
  const { setTab } = useUi();
  const { data } = useQuery({
    queryKey: ['world-access'],
    queryFn: () => api.get<{ unlocked: boolean; badges: number; required: number }>('/api/world/access'),
    refetchOnMount: 'always',
  });
  if (!data) return <p className="wp-note">Chargement…</p>;
  if (data.unlocked) return <WorldGate />;
  const badges = data.badges;
  return (
    <section className="wp-locked">
      <div className="wp-lock-icon">🔒</div>
      <h2>Le Monde n’est pas encore ouvert</h2>
      <p>
        Bats <b>toutes les arènes</b> de toutes les régions pour fonder ta ville, former des armées et partir
        à la conquête de la carte.
      </p>
      <div
        className="wp-lock-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={data.required}
        aria-valuenow={badges}
      >
        <span style={{ width: `${Math.min(100, (badges / data.required) * 100)}%` }} />
      </div>
      <small>
        {Math.min(badges, data.required)} / {data.required} arènes
      </small>
      <button className="btn btn-blue" onClick={() => setTab('gyms')}>
        Aller aux arènes
      </button>
    </section>
  );
}

function WorldView() {
  const qc = useQueryClient();
  const { toast, setBattle, worldTick } = useUi();
  const [raidCrystal, setRaidCrystal] = useState<string | null>(null);
  const crystalToOpen = useUi((s) => s.crystalToOpen);
  useEffect(() => {
    if (!crystalToOpen) return;
    setRaidCrystal(crystalToOpen);
    useUi.getState().setCrystalToOpen(null);
  }, [crystalToOpen]);
  const { data: state } = useWorld();
  const { data: guildData } = useGuild();
  const stateRef = useRef(state);
  stateRef.current = state;
  const { data: player } = usePlayer();
  const [box, setBox] = useState<Box | null>(null);
  const [sel, setSel] = useState<Selection | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [reports, setReports] = useState(false);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const [menu, setMenu] = useState(false);
  const [studying, setStudying] = useState(false);
  const [pensionFor, setPensionFor] = useState<string | null>(null);
  /** The army waiting for a destination (its id) */
  const [ordering, setOrdering] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const mapRef = useRef<WorldMapHandle>(null);
  // The boss pop-up sends the player here: bring the boss into view and select it
  const focusWorld = useUi((u) => u.focusWorld);
  const setFocusWorld = useUi((u) => u.setFocusWorld);
  useEffect(() => {
    if (!focusWorld) return;
    const t = setTimeout(() => {
      mapRef.current?.centerOn(focusWorld.x + 0.5, focusWorld.y + 0.5, 80);
      if (focusWorld.id) setSel({ kind: 'camp', id: focusWorld.id });
      setFocusWorld(null);
    }, 400);
    return () => clearTimeout(t);
  }, [focusWorld, setFocusWorld]);
  // H = back to my city (unless typing in a field)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'h' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      )
        return;
      const c = stateRef.current?.city;
      if (c) mapRef.current?.centerOn(c.x + 0.5, c.y + 0.5, 92);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [hoverCity, setHoverCity] = useState<{ id: string; x: number; y: number } | null>(null);
  const offset = useRef(0);

  const { data: area, isPlaceholderData } = useQuery({
    queryKey: ['world-area', box?.x0, box?.y0, box?.x1, box?.y1],
    queryFn: () =>
      api.get<WorldArea>(`/api/world/area?x0=${box!.x0}&y0=${box!.y0}&x1=${box!.x1}&y1=${box!.y1}`),
    enabled: !!box,
    placeholderData: keepPreviousData,
    refetchInterval: 4000,
  });

  // A sample of the clock offset is the true offset minus the network delay, which differs from one answer to the next
  // (every zoom fetches a new area). Taking each sample as is makes timers and progress bars jitter: keep the best
  // sample (the shortest delay) and let it drift only slowly toward newer ones.
  const clockSet = useRef(false);
  const syncClock = (sample: number) => {
    if (!clockSet.current) {
      clockSet.current = true;
      offset.current = sample;
    } else
      offset.current = sample > offset.current ? sample : offset.current + (sample - offset.current) * 0.05;
  };
  // The server clock: armies are drawn at the position the server would compute right now. The offset is taken when
  // data really arrives; while the previous area is kept on screen during a move of the camera (placeholder data)
  // nothing changes, otherwise the clock jumps and timers (shield, works) flicker.
  useEffect(() => {
    if (area && !isPlaceholderData) syncClock(Date.parse(area.serverNow) - Date.now());
  }, [area, isPlaceholderData]);
  useEffect(() => {
    if (state && !area) syncClock(Date.parse(state.serverNow) - Date.now());
  }, [state, area]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Something happened on the map (an army arrived, a city was attacked): refresh everything
  useEffect(() => {
    if (!worldTick) return;
    for (const k of ['world', 'world-area', 'world-reports', 'player', 'collection'])
      void qc.invalidateQueries({ queryKey: [k] });
  }, [worldTick, qc]);

  const serverNow = now + offset.current;

  // On a narrow screen the panels sit under the map: scroll to the one that was just opened
  const sideRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (sel && window.matchMedia('(max-width: 960px)').matches)
      sideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [sel]);

  // The map menu follows the selected object: its position is written straight into the element (no re-render)
  const menuRef = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ x: number; y: number; r: number } | null>(null);
  const placeMenu = () => {
    const el = menuRef.current;
    if (!el) return;
    const a = anchor.current;
    if (!a) {
      el.style.display = 'none';
      return;
    }
    // Out of the map (the camera moved away from the selection): the menu is hidden, not drawn over the panels
    const box = el.parentElement?.getBoundingClientRect();
    if (box && (a.x < -8 || a.y < -8 || a.x > box.width + 8 || a.y > box.height + 8)) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    el.style.left = `${a.x}px`;
    el.style.top = `${a.y}px`;
    el.style.setProperty('--r', `${Math.min(70, Math.max(26, a.r))}px`);
  };
  useEffect(placeMenu);

  const act = async <T,>(fn: () => Promise<T>, ok?: string | ((r: T) => string | void)) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fn();
      const msg = typeof ok === 'function' ? ok(r) : ok;
      if (msg) toast(msg, 'success');
      sfx.click();
      for (const k of ['world', 'world-area', 'player']) void qc.invalidateQueries({ queryKey: [k] });
      return r;
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur réseau', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!state) return <div className="loading">Chargement du monde…</div>;

  const place = (cx: number, cy: number, valid: boolean) => {
    if (!placing) return;
    if (!valid) {
      toast('Cet emplacement n’est pas libre.', 'error');
      return;
    }
    const body = placing.ignoreId ? { buildingId: placing.ignoreId, cx, cy } : { type: placing.type, cx, cy };
    void act(
      () => post<WorldState>(placing.ignoreId ? '/api/world/building/move' : '/api/world/build', body),
      placing.ignoreId ? 'Bâtiment déplacé.' : 'Travaux lancés !',
    ).then((r) => {
      if (r) setPlacing(null);
    });
  };
  const order = (target: OrderTarget) => {
    if (!ordering) return;
    let body: Record<string, unknown>;
    if (target.kind === 'point') body = { armyId: ordering, kind: 'point', x: target.x, y: target.y };
    else if (target.kind === 'city') {
      const c = area?.cities.find((x) => x.userId === target.id);
      if (!c || c.mine) {
        toast('C’est ta ville : utilise « Rappeler » pour y renvoyer l’armée.', 'error');
        return;
      }
      body = { armyId: ordering, kind: c.ally ? 'ally' : 'city', id: target.id };
    } else body = { armyId: ordering, kind: target.kind, id: target.id };
    void act(
      () => post<WorldState>('/api/world/march', body),
      body.kind === 'point' ? 'L’armée se met en route.' : 'Armée en route.',
    ).then((r) => {
      if (r) setOrdering(null);
    });
  };
  const collectBuildings = (id?: string) =>
    act(
      () => post<BuildingsCollect>('/api/world/building/collect', { buildingId: id }),
      (r) => {
        const c = r.collected;
        const parts = [
          c.pokedollars && money(c.pokedollars),
          c.baies && `${c.baies} Baies`,
          c.balls.poke && `${c.balls.poke} Poké Ball`,
          c.balls.great && `${c.balls.great} Super Ball`,
          c.xp.length && `+${c.xp[0]!.gained} XP`,
        ].filter(Boolean);
        return `Récolté : ${parts.join(' · ')}`;
      },
    );

  const busyIds = (exceptSlot: number | null) =>
    state.armies.filter((a) => a.slot !== exceptSlot).flatMap((a) => a.pokemon.map((p) => p.instanceId));

  // ---- guild rallies
  const canRally = !!guildData?.guild && guildData.guild.role !== 'member';
  const openRally = (kind: 'city' | 'boss', id: string) => {
    if (!rallyArmy) return toast('Aucune armée disponible (à la maison ou en position).', 'error');
    void act(
      () => post<WorldState>('/api/world/rally', { targetKind: kind, id, armyId: rallyArmy.id }),
      `Ralliement lancé ! Les membres ont ${WORLD.rally.gatherMinutes} minutes pour rejoindre.`,
    ).then(() => qc.invalidateQueries({ queryKey: ['world-rallies'] }));
  };

  // ---- the menu laid over the map for the selected object
  const flashInfo = () => {
    const el = document.querySelector('.world-focus');
    el?.classList.add('flash');
    window.setTimeout(() => el?.classList.remove('flash'), 1300);
  };
  const homeArmy = state.armies.find((a) => a.status === 'home' && a.pokemon.length > 0);
  // A rally takes an army at home or camping freely on the map (it leaves from where it stands)
  const rallyArmy = homeArmy ?? state.armies.find((a) => a.status === 'standing' && a.pokemon.length > 0);
  const marchWith = (
    kind: 'node' | 'camp' | 'city' | 'ally' | 'army' | 'boss' | 'sanctuary',
    id: string,
    ok: string,
  ) =>
    homeArmy
      ? act(() => post<WorldState>('/api/world/march', { armyId: homeArmy.id, kind, id }), ok)
      : toast('Aucune armée disponible à la maison.', 'error');
  const info: MenuItem = { key: 'info', label: 'Infos', icon: 'info', onClick: flashInfo };
  const menuSpec = ((): { title: string; subtitle?: string; items: MenuItem[] } | null => {
    if (!sel) return null;
    if (sel.kind === 'building') {
      const b = state.buildings.find((x) => x.id === sel.id);
      if (!b) return null;
      const items: MenuItem[] = [info];
      if (b.next || b.upgrade)
        items.push({
          key: 'up',
          label: b.upgrade ? 'En travaux' : 'Améliorer',
          icon: 'up',
          primary: !b.upgrade,
          disabled: busy || !!b.upgrade || !b.next,
          hint: b.next && !b.upgrade ? `${nf(b.next.cost.pokedollars)} ₽` : undefined,
          onClick: () =>
            act(
              () => post<WorldState>('/api/world/building/upgrade', { buildingId: b.id }),
              'Travaux lancés !',
            ),
        });
      if (b.perHour > 0 && b.pending >= 1 && !b.upgrade)
        items.push({
          key: 'collect',
          label: 'Récolter',
          icon: 'coin',
          primary: true,
          disabled: busy,
          onClick: () => collectBuildings(b.id),
        });
      if (!isWalls(b.type))
        items.push({
          key: 'move',
          label: 'Déplacer',
          icon: 'move',
          disabled: busy,
          onClick: () => {
            setSel(null);
            setPlacing({ type: b.type, ignoreId: b.id });
            mapRef.current?.centerOn(state.city.x + 0.5, state.city.y + 0.5, 92);
          },
        });
      return { title: b.label, subtitle: b.level > 0 ? `Niveau ${b.level}` : 'En construction', items };
    }
    if (sel.kind === 'city') {
      const c = area?.cities.find((x) => x.userId === sel.id);
      if (!c) return null;
      if (c.mine) {
        const items: MenuItem[] = [info];
        if (state.city.next)
          items.push({
            key: 'up',
            label: 'Améliorer',
            icon: 'up',
            primary: true,
            disabled: busy || !!state.city.upgrade,
            hint: `${nf(state.city.next.pokedollars)} ₽`,
            onClick: () => act(() => post('/api/world/upgrade', {}), 'Travaux lancés !'),
          });
        items.push({ key: 'build', label: 'Construire', icon: 'build', onClick: () => setMenu(true) });
        return { title: 'Hôtel de ville', subtitle: `Niveau ${state.city.level}`, items };
      }
      const items: MenuItem[] = [info];
      if (!c.ally)
        items.push({
          key: 'scout',
          label: 'Éclaireur',
          icon: 'scout',
          hint: `${WORLD.scout.cost} ₽`,
          onClick: flashInfo,
        });
      if (!c.ally && canRally)
        items.push({
          key: 'rally',
          label: 'Ralliement',
          icon: 'rally',
          disabled: busy || !homeArmy || c.shielded,
          hint: 'guilde',
          onClick: () => openRally('city', c.userId),
        });
      items.push(
        c.ally
          ? {
              key: 'help',
              label: 'Renforts',
              icon: 'rally',
              primary: true,
              disabled: busy || !homeArmy,
              onClick: () => marchWith('ally', c.userId, 'Renforts en route.'),
            }
          : {
              key: 'atk',
              label: 'Attaquer',
              icon: 'swords',
              primary: true,
              disabled: busy || !homeArmy || c.shielded,
              hint: c.shielded ? 'protégée' : undefined,
              onClick: () => marchWith('city', c.userId, 'Armée en route vers la ville ennemie.'),
            },
      );
      return { title: `Ville de ${c.pseudo}`, subtitle: `Niveau ${c.level}`, items };
    }
    if (sel.kind === 'node') {
      const n = area?.nodes.find((x) => x.id === sel.id);
      if (!n) return null;
      return {
        title: NODE_LABEL[n.type],
        subtitle: `Niveau ${n.level}`,
        items: [
          info,
          {
            key: 'gather',
            label: 'Récolter',
            icon: 'gather',
            primary: true,
            disabled: busy || n.busy || !homeArmy,
            hint: n.busy ? 'occupé' : undefined,
            onClick: () => marchWith('node', n.id, 'Armée en route vers le site.'),
          },
        ],
      };
    }
    if (sel.kind === 'crystal') {
      const cr = area?.crystals?.find((x) => x.id === sel.id);
      if (!cr) return null;
      return {
        title: `💎 Raid Dynamax · ${getSpecies(cr.speciesId).name}`,
        subtitle: `Se referme dans ${fmt(Math.max(0, Math.ceil((Date.parse(cr.endsAt) - serverNow) / 1000)))}`,
        items: [
          info,
          {
            key: 'send',
            label: 'Envoyer une armée',
            icon: 'move',
            disabled: busy || !homeArmy,
            hint: homeArmy ? undefined : 'aucune armée à la maison',
            onClick: () =>
              homeArmy &&
              void act(
                () =>
                  post<WorldState>('/api/world/march', {
                    armyId: homeArmy.id,
                    kind: 'point',
                    x: cr.x,
                    y: cr.y,
                  }),
                'Armée en route vers la faille.',
              ),
          },
          {
            key: 'raid',
            label: 'Entrer',
            icon: 'swords',
            primary: true,
            onClick: () => {
              setSel(null);
              setRaidCrystal(sel.id);
            },
          },
        ],
      };
    }
    if (sel.kind === 'sanctuary') {
      const sh = area?.sanctuaries?.find((x) => x.id === sel.id);
      if (!sh) return null;
      return {
        title: sh.name,
        subtitle: sh.guild ? `Tenu par [${sh.guild.tag}]` : 'Libre',
        items: sh.mine
          ? [info]
          : [
              info,
              {
                key: 'atk',
                label: 'Attaquer',
                icon: 'swords',
                primary: true,
                disabled: busy || !homeArmy || !!sh.protectedUntil,
                hint: sh.protectedUntil ? 'protégé' : undefined,
                onClick: () => marchWith('sanctuary', sh.id, 'Armée en route vers le sanctuaire.'),
              },
            ],
      };
    }
    if (sel.kind === 'camp') {
      const c = area?.camps.find((x) => x.id === sel.id);
      if (!c) return null;
      return {
        title: c.boss ? '👑 Camp de boss' : 'Camp sauvage',
        subtitle: c.boss
          ? `Repart dans ${fmt(Math.max(0, Math.ceil(((c.endsAt ? Date.parse(c.endsAt) : serverNow) - serverNow) / 1000)))}`
          : `Niveau ${c.level}${state.campFatigue && state.campFatigue.factor < 1 ? ` · fatigue : gains ×${state.campFatigue.factor}` : ''}`,
        items: c.boss
          ? [
              info,
              {
                key: 'rally',
                label: 'Ralliement',
                icon: 'rally',
                primary: true,
                disabled: busy || !rallyArmy || !canRally,
                hint: canRally ? undefined : 'chef / officier',
                onClick: () => openRally('boss', c.id),
              },
            ]
          : [
              info,
              {
                key: 'atk',
                label: 'Attaquer',
                icon: 'swords',
                primary: true,
                disabled: busy || !homeArmy,
                onClick: () => marchWith('camp', c.id, 'Armée en route vers le camp.'),
              },
            ],
      };
    }
    // Armies
    const mineArmy = state.armies.find((x) => x.id === sel.id);
    if (mineArmy)
      return {
        title: `Armée ${mineArmy.slot}`,
        subtitle: mineArmy.status === 'home' ? 'À la maison' : 'Dehors',
        items: [
          info,
          {
            key: 'order',
            label: 'Ordre',
            icon: 'move',
            primary: mineArmy.status !== 'marching',
            disabled: busy || mineArmy.status === 'returning' || mineArmy.status === 'gathering',
            onClick: () => {
              setSel(null);
              setOrdering(mineArmy.id);
            },
          },
          ...(mineArmy.status !== 'home'
            ? [
                {
                  key: 'recall',
                  label: 'Rappeler',
                  icon: 'home' as const,
                  disabled: busy || mineArmy.status === 'returning',
                  onClick: () =>
                    act(() => post('/api/world/recall', { armyId: mineArmy.id }), 'L’armée rentre.'),
                },
              ]
            : []),
        ],
      };
    const foe = area?.armies.find((x) => x.id === sel.id);
    if (!foe) return null;
    return {
      title: `Armée de ${foe.owner.pseudo}`,
      subtitle: foe.owner.ally ? 'Alliée' : 'Ennemie',
      items:
        foe.owner.ally || foe.owner.mine
          ? [info]
          : [
              info,
              {
                key: 'atk',
                label: 'Attaquer',
                icon: 'swords',
                primary: true,
                disabled: busy || !homeArmy || foe.owner.shielded,
                onClick: () => marchWith('army', foe.id, 'Armée lancée à sa poursuite.'),
              },
            ],
    };
  })();

  return (
    <div
      className="page world-page"
      data-tuto={state.city.tutorial ? (currentTutorialStep(state)?.glow ?? '') : ''}
    >
      <section className="world-head">
        <div>
          <small>Carte du monde</small>
          <h2>Monde</h2>
        </div>
        <div className="world-head-actions">
          <RealmButton realm={state.city.realm} size={state.size} />
          <button
            className="btn btn-ghost small"
            onClick={() => mapRef.current?.centerOn(state.city.x + 0.5, state.city.y + 0.5, 92)}
          >
            Ma ville
          </button>
          <button
            className="btn btn-blue small"
            onClick={() => {
              setReports(true);
              void api
                .post('/api/world/reports/read', {})
                .then(() => qc.invalidateQueries({ queryKey: ['world'] }));
            }}
          >
            Rapports{state.unreadReports ? <span className="new-dot">{state.unreadReports}</span> : null}
          </button>
        </div>
      </section>

      <div className="world-layout">
        <aside className="world-side world-mine">
          <CityPanel
            state={state}
            now={serverNow}
            busy={busy}
            wallet={player}
            act={act}
            onBuild={() => setMenu(true)}
            onCollectAll={() => collectBuildings()}
          />
          {!state.city.tutorial && <QuestsCard state={state} now={serverNow} />}
          <ArmiesPanel
            state={state}
            area={area}
            now={serverNow}
            busy={busy}
            onEdit={setEditing}
            onSelect={(x) => {
              setSel(x);
              // "Voir" brings the army into view
              const ar = x?.kind === 'army' ? state.armies.find((q) => q.id === x.id) : null;
              if (ar) mapRef.current?.centerOn(ar.at.x + 0.5, ar.at.y + 0.5, 70);
            }}
            onOrder={(id) => {
              setSel(null);
              setOrdering(id);
            }}
            act={act}
          />
          <RalliesPanel state={state} now={serverNow} busy={busy} act={act} />
        </aside>

        <div className="world-map-wrap">
          <WorldMap
            key={state.city.realm}
            ref={mapRef}
            state={state}
            area={area}
            clockOffset={offset.current}
            selected={sel}
            onSelect={setSel}
            onViewport={setBox}
            placing={placing}
            onPlace={place}
            ordering={ordering}
            fund={player}
            onOrder={order}
            onHoverCity={setHoverCity}
            onAnchor={(a) => {
              anchor.current = a;
              placeMenu();
            }}
          />
          <WorldProfileHover hover={hoverCity} />
          {raidCrystal && <RaidCrystalModal crystalId={raidCrystal} onClose={() => setRaidCrystal(null)} />}
          {menuSpec && !ordering && !placing && (
            <MapMenu
              ref={menuRef}
              title={menuSpec.title}
              subtitle={menuSpec.subtitle}
              items={menuSpec.items}
            />
          )}
          {state.city.tutorial && !placing && !ordering && <WorldTutorial state={state} />}
          {ordering && (
            <div className="world-placing">
              Clique sur la carte : un point libre, un site, un camp ou une ville
              <button className="btn btn-ghost small" onClick={() => setOrdering(null)}>
                Annuler
              </button>
            </div>
          )}
          {placing && (
            <div className="world-placing">
              {placing.ignoreId
                ? 'Choisis le nouvel emplacement'
                : `Place : ${state.limits.find((l) => l.type === placing.type)?.label}`}
              <button className="btn btn-ghost small" onClick={() => setPlacing(null)}>
                Annuler
              </button>
            </div>
          )}
          <div className="world-zoom">
            <button
              className="btn btn-ghost small"
              title="Zoom avant"
              onClick={() => mapRef.current?.zoomBy(1.35)}
            >
              +
            </button>
            <button
              className="btn btn-ghost small"
              title="Zoom arrière"
              onClick={() => mapRef.current?.zoomBy(1 / 1.35)}
            >
              −
            </button>
            <button
              className="btn btn-ghost small world-home"
              title="Revenir à ma ville (touche H)"
              aria-label="Revenir à ma ville"
              onClick={() => mapRef.current?.centerOn(state.city.x + 0.5, state.city.y + 0.5, 92)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
                <path d="M12 3 2 12h3v8h5v-5h4v5h5v-8h3L12 3z" />
              </svg>
            </button>
          </div>
          <div className="world-hint">Molette pour zoomer · glisser pour se déplacer</div>
          <div className="world-legend">
            <span className="lg mine">Toi</span>
            <span className="lg ally">Guilde</span>
            <span className="lg enemy">Autres</span>
          </div>
        </div>

        <aside className="world-side world-focus" ref={sideRef}>
          {sel?.kind === 'building' && (
            <BuildingPanel
              state={state}
              id={sel.id}
              now={serverNow}
              busy={busy}
              wallet={player}
              onClose={() => setSel(null)}
              onCollect={() => collectBuildings(sel.id)}
              onUpgrade={() =>
                act(
                  () => post<WorldState>('/api/world/building/upgrade', { buildingId: sel.id }),
                  'Travaux lancés !',
                )
              }
              onMove={(b) => {
                setSel(null);
                setPlacing({ type: b.type, ignoreId: b.id });
                mapRef.current?.centerOn(state.city.x + 0.5, state.city.y + 0.5, 92);
              }}
              onPension={() => setPensionFor(sel.id)}
              onResearch={() => setStudying(true)}
              onTrade={(direction, baies) =>
                act(
                  () => post<WorldState>('/api/world/market', { direction, baies }),
                  direction === 'buy' ? 'Baies achetées !' : 'Baies vendues !',
                )
              }
              onDojo={(type) =>
                act(() => post<WorldState>('/api/world/dojo', { type }), 'Le Dojo a changé de type.')
              }
              onRemoveResident={(b, instanceId) =>
                act(
                  () =>
                    post<WorldState>('/api/world/pension', {
                      buildingId: b.id,
                      instanceIds: b.pokemon.map((p) => p.instanceId).filter((i) => i !== instanceId),
                    }),
                  'Pokémon retiré.',
                )
              }
            />
          )}
          {sel && sel.kind !== 'building' && (
            <TargetPanel
              sel={sel}
              state={state}
              area={area}
              now={serverNow}
              busy={busy}
              onClose={() => setSel(null)}
              onOrder={(id) => {
                setSel(null);
                setOrdering(id);
              }}
              act={act}
            />
          )}
          {!sel && (
            <section className="wp-card wp-focus-empty">
              <h3>Sélection</h3>
              <p className="wp-note">
                Clique sur une ville, un site, un camp, un bâtiment ou une armée de la carte pour voir ses
                détails et lui donner des ordres.
              </p>
            </section>
          )}
        </aside>
      </div>

      {menu && (
        <BuildMenu
          state={state}
          wallet={player}
          onClose={() => setMenu(false)}
          onPick={(type) => {
            setMenu(false);
            setSel(null);
            // The walls are already there: nothing to place
            if (isWalls(type))
              void act(
                () => post<WorldState>('/api/world/build', { type, cx: 0, cy: 0 }),
                'Travaux lancés !',
              );
            else setPlacing({ type });
            mapRef.current?.centerOn(state.city.x + 0.5, state.city.y + 0.5, 92);
          }}
        />
      )}
      {studying && (
        <ResearchModal
          state={state}
          wallet={player}
          now={serverNow}
          busy={busy}
          onClose={() => setStudying(false)}
          onStart={(tech) =>
            act(() => post<WorldState>('/api/world/research', { tech }), 'Recherche lancée !')
          }
        />
      )}
      {pensionFor && (
        <PokemonPicker
          title={
            state.buildings.find((x) => x.id === pensionFor)?.type === 'arena'
              ? 'Placer un défenseur'
              : 'Mettre à la Pension'
          }
          unique={false}
          exclude={state.armies
            .flatMap((a) => a.pokemon.map((p) => p.instanceId))
            .concat(state.buildings.flatMap((b) => b.pokemon.map((p) => p.instanceId)))}
          onClose={() => setPensionFor(null)}
          onPick={(m) => {
            const b = state.buildings.find((x) => x.id === pensionFor);
            setPensionFor(null);
            if (b)
              void act(
                () =>
                  post<WorldState>('/api/world/pension', {
                    buildingId: b.id,
                    instanceIds: [...b.pokemon.map((p) => p.instanceId), m.id].slice(-b.slots),
                  }),
                'Pokémon placé.',
              );
          }}
        />
      )}
      {editing !== null && (
        <ArmyEditor
          state={state}
          slot={editing}
          taken={busyIds(editing)}
          onClose={() => setEditing(null)}
          act={act}
        />
      )}
      {reports && (
        <ReportsModal
          onClose={() => setReports(false)}
          onReplay={async (id) => {
            try {
              const data = await api.get<BattleResponse>(`/api/world/battle/${id}`);
              setReports(false);
              setBattle({ data, intro: 'Rediffusion du combat…', enemyName: 'L’adversaire' });
            } catch (e) {
              toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
            }
          }}
        />
      )}
    </div>
  );
}

type Act = <T>(fn: () => Promise<T>, ok?: string | ((r: T) => string | void)) => Promise<T | undefined>;

function QuestsCard({ state, now }: { state: WorldState; now: number }) {
  const { list, reward, chest, resetAt } = state.quests;
  const left = Math.max(0, Math.ceil((Date.parse(resetAt) - now) / 1000));
  return (
    <section className="wp-card wp-quests">
      <header>
        <div>
          <h3>Quêtes du jour</h3>
          <small>Nouvelles quêtes dans {fmt(left)}</small>
        </div>
      </header>
      {list.map((q) => (
        <div key={q.id} className={q.done ? 'wp-quest done' : 'wp-quest'}>
          <span>
            {WORLD_QUESTS.list[q.id].icon} {WORLD_QUESTS.list[q.id].label}
          </span>
          <b>{q.done ? '✔' : `${q.progress}/${q.target}`}</b>
          <div className="bp-bar">
            <div style={{ width: `${(q.progress / q.target) * 100}%` }} />
          </div>
        </div>
      ))}
      <p className="wp-note">
        Chaque quête : {nf(reward.pokedollars)} ₽ + {nf(reward.baies)} Baies, versés tout de suite.
      </p>
      <p className="wp-note">
        🎁 Coffre {chest.done ? 'ouvert' : 'des 3 quêtes'} : {nf(chest.pokedollars)} ₽ + {nf(chest.baies)}{' '}
        Baies + {chest.greatBalls} Super Balls.
      </p>
    </section>
  );
}

/** The share the "Marche" research adds to the speed of my armies */
const marchBonus = (state: WorldState) =>
  researchShare('march', state.academy.techs.find((t) => t.id === 'march')!.level);

// ---- My city -----------------------------------------------------------------------------------------------------

function CityPanel({
  state,
  now,
  busy,
  wallet,
  act,
  onBuild,
  onCollectAll,
}: {
  state: WorldState;
  now: number;
  busy: boolean;
  wallet: { pokedollars: number; baies: number } | undefined;
  act: Act;
  onBuild: () => void;
  onCollectAll: () => void;
}) {
  const c = state.city;
  const left = c.upgrade ? Math.max(0, Math.ceil((Date.parse(c.upgrade.endsAt) - now) / 1000)) : 0;
  const poor =
    !!c.next && ((wallet?.pokedollars ?? 0) < c.next.pokedollars || (wallet?.baies ?? 0) < c.next.baies);
  const shield = c.shieldUntil ? Math.max(0, Math.ceil((Date.parse(c.shieldUntil) - now) / 1000)) : 0;
  const ready = state.buildings.filter((b) => b.perHour > 0 && b.pending >= 1).length;
  return (
    <section className="wp-card">
      <header className="wp-cityhead">
        <div className="wp-hex">
          <span>{c.level}</span>
          <i>NIV.</i>
        </div>
        <div className="wp-cityinfo">
          <h3>Ma ville</h3>
          <div
            className="wp-pips"
            title={`Niveau ${c.level} sur ${c.maxLevel}`}
            aria-label={`Niveau ${c.level} sur ${c.maxLevel}`}
          >
            {Array.from({ length: c.maxLevel }, (_, i) => (
              <b key={i} className={i < c.level ? 'on' : ''} />
            ))}
          </div>
          <div className="wp-chips">
            <span>⚔️ {c.armySlots} armées</span>
            <span>
              🏆 {c.trophies} trophée{c.trophies > 1 ? 's' : ''}
            </span>
          </div>
        </div>
      </header>
      <IncomingAlert state={state} now={now} />
      <dl className="wp-stats">
        <div>
          <dt>Ouvriers libres</dt>
          <dd>
            {state.workers.total - state.workers.busy} / {state.workers.total}
          </dd>
        </div>
        <div>
          <dt>À l’abri du pillage</dt>
          <dd>{nf(state.protected.pokedollars)} ₽</dd>
        </div>
        {state.guildBonus > 0 && (
          <div>
            <dt>Bonus de guilde</dt>
            <dd>+{Math.round(state.guildBonus * 100)} %</dd>
          </div>
        )}
        {shield > 0 && (
          <div>
            <dt>🛡 Bouclier</dt>
            <dd>{fmt(shield)}</dd>
          </div>
        )}
      </dl>
      <div className="wp-row">
        <button className="btn btn-blue tuto-build" disabled={busy} onClick={onBuild}>
          Construire
        </button>
        <button className="btn btn-gold" disabled={busy || ready === 0} onClick={onCollectAll}>
          Tout collecter{ready ? ` (${ready})` : ''}
        </button>
      </div>
      {c.upgrade && (
        <>
          <div className="wp-bar wp-bar-text">
            <div
              style={{ width: `${Math.min(100, Math.max(0, 100 - (left / c.upgrade.totalSeconds) * 100))}%` }}
            />
            <span>
              Hôtel de ville niv. {c.upgrade.target} dans {fmt(left)}
            </span>
          </div>
          <p className="wp-note">Demande de l’aide à ta guilde pour raccourcir les travaux.</p>
        </>
      )}
      {/* Hidden during the tutorial: the player has other things to do first */}
      {c.next && !c.tutorial && (
        <button
          className="btn btn-red"
          disabled={busy || poor}
          onClick={() => act(() => post('/api/world/upgrade', {}), 'Travaux lancés !')}
        >
          Améliorer l’hôtel de ville → niveau {c.next.level}
          <small>
            {nf(c.next.pokedollars)} ₽{c.next.baies ? ` + ${c.next.baies} Baies` : ''} · {fmt(c.next.seconds)}
          </small>
        </button>
      )}
      {poor && c.next && !c.tutorial && <p className="wp-warn">Pas assez de ressources.</p>}
      <BossSchedule now={now} />
    </section>
  );
}

// ---- A building of my city ---------------------------------------------------------------------------------------

const OUTPUT_UNIT: Partial<Record<CityBuildingType, string>> = {
  mine: '₽',
  berry: 'Baies',
  lab: 'Balls',
  pension: 'XP',
};

function BuildingPanel({
  state,
  id,
  now,
  busy,
  wallet,
  onClose,
  onCollect,
  onUpgrade,
  onMove,
  onPension,
  onRemoveResident,
  onResearch,
  onTrade,
  onDojo,
}: {
  state: WorldState;
  id: string;
  now: number;
  busy: boolean;
  wallet: { pokedollars: number; baies: number } | undefined;
  onClose: () => void;
  onCollect: () => void;
  onUpgrade: () => void;
  onMove: (b: CityBuildingView) => void;
  onPension: () => void;
  onRemoveResident: (b: CityBuildingView, instanceId: string) => void;
  onResearch: () => void;
  onTrade: (direction: 'buy' | 'sell', baies: number) => void;
  onDojo: (type: TypeSlug) => void;
}) {
  const b = state.buildings.find((x) => x.id === id);
  const fetchedAt = useRef(Date.now());
  useEffect(() => {
    fetchedAt.current = Date.now();
  }, [state]);
  if (!b) return null;
  const live = Math.min(b.capacity, b.pending + (b.perHour * (Date.now() - fetchedAt.current)) / 3_600_000);
  const left = b.upgrade ? Math.max(0, Math.ceil((Date.parse(b.upgrade.endsAt) - now) / 1000)) : 0;
  const poor =
    !!b.next &&
    ((wallet?.pokedollars ?? 0) < b.next.cost.pokedollars || (wallet?.baies ?? 0) < b.next.cost.baies);
  const builderFree = state.workers.busy < state.workers.total;
  const reason = !b.next
    ? b.upgrade
      ? null
      : b.level >= b.maxLevel && b.maxLevel < 99
        ? 'Niveau maximum pour le niveau actuel de la ville'
        : null
    : !builderFree
      ? 'Tous tes ouvriers sont occupés'
      : poor
        ? 'Pas assez de ressources'
        : null;
  return (
    <section className="wp-card">
      <header>
        <div>
          <h3>{b.label}</h3>
          <small>
            {b.level === 0 ? 'En construction' : `Niveau ${b.level}`}
            {b.upgrade && b.level > 0 ? ` → ${b.upgrade.target}` : ''}
          </small>
        </div>
        <button className="btn btn-ghost small" onClick={onClose}>
          Fermer
        </button>
      </header>
      {b.upgrade && (
        <>
          <div className="wp-bar wp-bar-text">
            <div
              style={{ width: `${Math.min(100, Math.max(0, 100 - (left / b.upgrade.totalSeconds) * 100))}%` }}
            />
            <span>Travaux : {fmt(left)}</span>
          </div>
          <p className="wp-note">Demande de l’aide à ta guilde pour raccourcir les travaux.</p>
        </>
      )}
      {b.capacity > 0 && b.level > 0 && (
        <>
          <div className="bp-bar">
            <div style={{ width: `${Math.min(100, (live / b.capacity) * 100)}%` }} />
          </div>
          <p className="wp-note">
            {nf(Math.floor(live))} / {nf(Math.floor(b.capacity))} {OUTPUT_UNIT[b.type]} ·{' '}
            {b.perHour >= 10 ? Math.round(b.perHour) : b.perHour.toFixed(1).replace('.', ',')} /h
          </p>
          <button className="btn btn-gold" disabled={busy || live < 1} onClick={onCollect}>
            Collecter
          </button>
        </>
      )}
      {b.type === 'barracks' && b.level > 0 && (
        <p className="wp-note">
          Son niveau débloque des armées ({state.city.armySlots} en ce moment) et augmente ce qu’elles
          transportent.
        </p>
      )}
      {b.type === 'watchtower' && b.level > 0 && (
        <p className="wp-note">
          Te prévient quand une armée marche sur ta ville et dans combien de temps
          {b.level >= CITY.watchtower.whoFromLevel ? ', qui l’envoie' : ' (niveau 3 : qui l’envoie)'}
          {b.level >= CITY.watchtower.teamFromLevel
            ? ' et avec quels Pokémon'
            : ' (niveau 5 : et avec quels Pokémon)'}
          .{b.level >= CITY.watchtower.scoutAlertFromLevel ? ' Elle te signale aussi les éclaireurs.' : ''}
        </p>
      )}
      {b.type === 'rampart' && (
        <p className="wp-note">
          Tes murs : {wallStyle(b.level).name.toLowerCase()}.
          {b.next && ` Au niveau ${b.next.level} : ${wallStyle(b.next.level).name.toLowerCase()}.`}
        </p>
      )}
      {b.type === 'rampart' && b.level > 0 && (
        <p className="wp-note">
          Les Pokémon qui défendent ta ville gagnent +{Math.round((rampartBoost(b.level) - 1) * 100)} % à
          toutes leurs statistiques.
        </p>
      )}
      {b.type === 'academy' && b.level > 0 && (
        <>
          <p className="wp-note">
            {state.academy.active
              ? `En recherche : ${RESEARCH.techs[state.academy.active.tech].label} niv. ${state.academy.active.level}, dans ${fmt(
                  Math.max(0, Math.ceil((Date.parse(state.academy.active.endsAt) - now) / 1000)),
                )}.`
              : 'Aucune recherche en cours.'}
          </p>
          <button className="btn btn-blue" onClick={onResearch}>
            Recherches
          </button>
        </>
      )}
      {b.type === 'market' && b.level > 0 && <MarketBox state={state} busy={busy} onTrade={onTrade} />}
      {b.type === 'dojo' && b.level > 0 && <DojoBox state={state} now={now} busy={busy} onType={onDojo} />}
      {b.type === 'fossil' && b.level > 0 && (
        <p className="wp-note">
          +{b.level} fouille{b.level > 1 ? 's' : ''} par jour à la Mine.
        </p>
      )}
      {b.type === 'arena' && b.level > 0 && (
        <p className="wp-note">
          Ces Pokémon défendent toujours ta ville, même quand tes armées sont dehors, avec +
          {Math.round((arenaBoost(b.level) - 1) * 1000) / 10} % de statistiques. Les places libres sont prises
          par tes armées à la maison (la milice ne vient que si personne ne défend).
        </p>
      )}
      {(b.type === 'pension' || b.type === 'arena') && b.level > 0 && (
        <div className="wp-mons">
          <b>
            {b.type === 'arena' ? 'Défenseurs' : 'Pension'} ({b.pokemon.length}/
            {b.type === 'arena' ? ARENA.slots : b.slots})
          </b>
          {b.pokemon.map((p) => (
            <div key={p.instanceId} className="wp-mon">
              <PokeSprite id={p.speciesId} shiny={p.shiny} size={36} />
              <span>
                {getSpecies(p.speciesId).name} · Niv. {p.level}
              </span>
              <button
                className="btn btn-ghost small"
                disabled={busy}
                onClick={() => onRemoveResident(b, p.instanceId)}
              >
                Retirer
              </button>
            </div>
          ))}
          {b.pokemon.length < b.slots && (
            <button className="btn btn-blue small" disabled={busy} onClick={onPension}>
              + Placer un Pokémon
            </button>
          )}
        </div>
      )}
      {b.type === 'storage' && b.level > 0 && (
        <p className="wp-note">Protège une partie de tes ressources contre le pillage.</p>
      )}
      {b.next && (
        <button className="btn btn-red" disabled={busy || !!reason} onClick={onUpgrade}>
          Améliorer → niveau {b.next.level}
          <small>
            {nf(b.next.cost.pokedollars)} ₽{b.next.cost.baies ? ` + ${b.next.cost.baies} Baies` : ''} ·{' '}
            {fmt(b.next.seconds)}
          </small>
        </button>
      )}
      {reason && <p className="wp-warn">{reason}</p>}
      {!isWalls(b.type) && (
        <button className="btn btn-ghost small" disabled={busy} onClick={() => onMove(b)}>
          Déplacer
        </button>
      )}
    </section>
  );
}

function MarketBox({
  state,
  busy,
  onTrade,
}: {
  state: WorldState;
  busy: boolean;
  onTrade: (direction: 'buy' | 'sell', baies: number) => void;
}) {
  const { buy, sell, tax, limit, used } = state.market;
  const left = Math.max(0, limit - used);
  const [amount, setAmount] = useState(100);
  const n = Math.min(Math.max(0, Math.floor(amount)), left);
  return (
    <div className="wp-civic">
      <p className="wp-note">
        Taxe {Math.round(tax * 100)} %. Encore {nf(left)} Baies à échanger aujourd’hui (sur {nf(limit)}).
      </p>
      <label>
        Baies
        <input
          type="number"
          min={1}
          max={left}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
        />
      </label>
      <button className="btn btn-blue small" disabled={busy || n < 1} onClick={() => onTrade('buy', n)}>
        Acheter pour {nf(n * buy)} ₽
      </button>
      <button className="btn btn-gold small" disabled={busy || n < 1} onClick={() => onTrade('sell', n)}>
        Vendre pour {nf(n * sell)} ₽
      </button>
    </div>
  );
}

function DojoBox({
  state,
  now,
  busy,
  onType,
}: {
  state: WorldState;
  now: number;
  busy: boolean;
  onType: (type: TypeSlug) => void;
}) {
  const { level, type, changeAt } = state.dojo;
  const wait = changeAt ? Math.max(0, Math.ceil((Date.parse(changeAt) - now) / 1000)) : 0;
  return (
    <div className="wp-civic">
      <p className="wp-note">
        Quand ton armée attaque (camp, ville, armée), tes Pokémon du type choisi ont +
        {Math.round((dojoBoost(level) - 1) * 100)} % de statistiques. Pas sur les boss ni les ralliements.
      </p>
      <label>
        Type
        <select
          value={type ?? ''}
          disabled={busy || wait > 0}
          onChange={(e) => e.target.value && onType(e.target.value as TypeSlug)}
        >
          <option value="">Choisir…</option>
          {TYPES.map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <p className="wp-note">
        {wait > 0
          ? `Changement possible dans ${fmt(wait)}.`
          : `Un changement toutes les ${DOJO.changeHours} h.`}
      </p>
    </div>
  );
}

function ResearchModal({
  state,
  wallet,
  now,
  busy,
  onClose,
  onStart,
}: {
  state: WorldState;
  wallet: { pokedollars: number; baies: number } | undefined;
  now: number;
  busy: boolean;
  onClose: () => void;
  onStart: (tech: ResearchTech) => void;
}) {
  const { level, active, techs } = state.academy;
  const left = active ? Math.max(0, Math.ceil((Date.parse(active.endsAt) - now) / 1000)) : 0;
  return (
    <Modal onClose={onClose} className="ranch-menu">
      <h2>Recherches</h2>
      <p className="wp-note dark">
        Académie niveau {level} : chaque recherche peut atteindre ce niveau. Une à la fois, sans ouvrier.
      </p>
      <div className="build-list">
        {techs.map((t) => {
          const tech = RESEARCH.techs[t.id];
          const pct = (n: number) => `${Math.round(researchShare(t.id, n) * 100)} %`;
          const sign = t.id === 'builders' ? '−' : '+';
          const running = active?.tech === t.id;
          const capped = !!t.next && t.level >= level;
          const poor =
            !!t.next &&
            ((wallet?.pokedollars ?? 0) < t.next.pokedollars || (wallet?.baies ?? 0) < t.next.baies);
          return (
            <button
              key={t.id}
              className="build-item"
              disabled={busy || !!active || !t.next || capped || poor}
              onClick={() => onStart(t.id)}
            >
              <span>
                <b>
                  {tech.icon} {tech.label} {t.level}/{RESEARCH.maxLevel}
                </b>
                <small>
                  {sign}
                  {pct(t.level)}
                  {t.next ? ` → ${sign}${pct(t.level + 1)}` : ''} {tech.effect}
                </small>
                <small>
                  {running
                    ? `En cours : ${fmt(left)}`
                    : !t.next
                      ? 'Niveau maximum'
                      : capped
                        ? 'Améliore ton Académie'
                        : fmt(t.next.seconds)}
                </small>
              </span>
              <em>{t.next && !running ? `${money(t.next.pokedollars)} + ${nf(t.next.baies)} Baies` : ''}</em>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

function BuildMenu({
  state,
  wallet,
  onClose,
  onPick,
}: {
  state: WorldState;
  wallet: { pokedollars: number; baies: number } | undefined;
  onClose: () => void;
  onPick: (type: CityBuildingType) => void;
}) {
  const free = state.workers.busy < state.workers.total;
  return (
    <Modal onClose={onClose} className="ranch-menu">
      <h2>Construire</h2>
      <div className="build-list">
        {state.limits.map((l) => {
          const full = l.count >= l.max;
          const locked = l.max === 0;
          // Tutorial: the first Mine, Berry field and Barracks are free and ready at once (the server does the same)
          const guided = state.city.tutorial && l.count === 0 && CITY.start.some((b) => b.type === l.type);
          const poor =
            !guided &&
            ((wallet?.pokedollars ?? 0) < l.cost.pokedollars || (wallet?.baies ?? 0) < l.cost.baies);
          return (
            <button
              key={l.type}
              className="build-item"
              disabled={full || locked || poor || !free}
              onClick={() => onPick(l.type)}
            >
              <span>
                <b>{l.label}</b>
                <small>
                  {locked
                    ? 'Améliore ton hôtel de ville pour le débloquer'
                    : guided
                      ? 'Prêt tout de suite'
                      : `${l.count}/${l.max} construit${l.count > 1 ? 's' : ''} · ${fmt(l.seconds)}`}
                </small>
              </span>
              <em>
                {guided ? (
                  'Gratuit'
                ) : (
                  <>
                    {money(l.cost.pokedollars)}
                    {l.cost.baies ? ` + ${l.cost.baies} Baies` : ''}
                  </>
                )}
              </em>
            </button>
          );
        })}
      </div>
      {!free && <p className="wp-note dark">Tous tes ouvriers sont occupés.</p>}
    </Modal>
  );
}

// ---- My armies ---------------------------------------------------------------------------------------------------

function targetLabel(a: WorldArmy, area: WorldArea | undefined) {
  if (a.targetKind === 'point') return `le point (${Math.round(a.to.x)}, ${Math.round(a.to.y)})`;
  if (!a.targetKind || !a.targetId) return '';
  if (a.targetKind === 'node') {
    const n = area?.nodes.find((x) => x.id === a.targetId);
    return n ? NODE_LABEL[n.type] : 'un site de récolte';
  }
  if (a.targetKind === 'camp') {
    const c = area?.camps.find((x) => x.id === a.targetId);
    return c ? `un camp niveau ${campMonLevel(c.level)}` : 'un camp sauvage';
  }
  if (a.targetKind === 'sanctuary')
    return area?.sanctuaries?.find((x) => x.id === a.targetId)?.name ?? 'un sanctuaire';
  if (a.targetKind === 'army') {
    const t = area?.armies.find((x) => x.id === a.targetId);
    return t ? `l’armée de ${t.owner.pseudo}` : 'une armée ennemie';
  }
  const c = area?.cities.find((x) => x.userId === a.targetId);
  return c ? `la ville de ${c.pseudo}` : 'une ville';
}

/** What one of my armies is doing right now: where, how far along, what it carries */
function ActivityCard({ a, area, now }: { a: WorldArmy; area: WorldArea | undefined; now: number }) {
  const secs = (iso: string | null) => (iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : 0);
  const frac = (from: string | null, to: string | null) => {
    if (!from || !to) return 0;
    const total = Date.parse(to) - Date.parse(from);
    return total > 0 ? Math.min(1, Math.max(0, (now - Date.parse(from)) / total)) : 1;
  };
  const dest = targetLabel(a, area);
  let headline = STATUS_LABEL[a.status] ?? a.status;
  let sub = '';
  let progress: number | null = null;
  let left = 0;
  if (a.status === 'marching') {
    headline = a.targetKind === 'army' ? 'Poursuite' : 'En route';
    sub = dest ? `vers ${dest}` : '';
    progress = frac(a.departAt, a.arriveAt);
    left = secs(a.arriveAt);
  } else if (a.status === 'returning') {
    sub = 'vers la ville';
    progress = frac(a.departAt, a.arriveAt);
    left = secs(a.arriveAt);
  } else if (a.status === 'gathering') {
    sub = dest ? `sur ${dest}` : '';
    progress = frac(a.gatherStartedAt, a.gatherEndsAt);
    left = secs(a.gatherEndsAt);
  } else if (a.status === 'standing') sub = `en position (${Math.round(a.to.x)}, ${Math.round(a.to.y)})`;
  else if (a.status === 'garrison') sub = 'protège la ville d’un allié';
  return (
    <div className="wp-activity">
      <div className="wp-activity-head">
        <b>
          Armée {a.slot} · {headline}
        </b>
        {left > 0 && <span>{fmt(left)}</span>}
      </div>
      {sub && <small>{sub}</small>}
      {progress !== null && (
        <div
          className="wp-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <span style={{ width: `${progress * 100}%` }} />
        </div>
      )}
      {a.carried && a.carried.amount > 0 && (
        <small className="wp-carry">
          {a.status === 'gathering' ? 'Récolte attendue' : 'Transporte'} :{' '}
          <b>
            {nf(a.carried.amount)} {NODE_UNIT[a.carried.type]}
          </b>
        </small>
      )}
      <div className="wp-activity-mons">
        {a.pokemon.map((p) => (
          <span key={p.instanceId}>
            <PokeSprite id={p.speciesId} shiny={p.shiny} size={32} />
            <small>Niv. {p.level}</small>
          </span>
        ))}
      </div>
    </div>
  );
}

/** My armies that are heading to, working on, or standing at this target */
function ArmiesHere({
  state,
  area,
  now,
  kind,
  id,
}: {
  state: WorldState;
  area: WorldArea | undefined;
  now: number;
  kind: 'node' | 'camp' | 'city' | 'army' | 'sanctuary';
  id: string;
}) {
  const here = state.armies.filter(
    (a) =>
      a.status !== 'home' &&
      a.targetId === id &&
      (a.targetKind === kind || (kind === 'city' && a.targetKind === 'ally')),
  );
  if (!here.length) return null;
  return (
    <div className="wp-activities">
      <h4>Tes armées ici</h4>
      {here.map((a) => (
        <ActivityCard key={a.id} a={a} area={area} now={now} />
      ))}
    </div>
  );
}

function ArmiesPanel({
  state,
  area,
  now,
  busy,
  onEdit,
  onSelect,
  onOrder,
  act,
}: {
  state: WorldState;
  area: WorldArea | undefined;
  now: number;
  busy: boolean;
  onEdit: (slot: number) => void;
  onSelect: (s: Selection) => void;
  onOrder: (armyId: string) => void;
  act: Act;
}) {
  const slots = Array.from({ length: state.city.armySlots }, (_, i) => i + 1);
  return (
    <section className="wp-card">
      <h3>Mes armées</h3>
      {slots.map((slot) => {
        const a = state.armies.find((x) => x.slot === slot);
        const eta = a?.arriveAt ? Math.max(0, Math.ceil((Date.parse(a.arriveAt) - now) / 1000)) : 0;
        const gather = a?.gatherEndsAt
          ? Math.max(0, Math.ceil((Date.parse(a.gatherEndsAt) - now) / 1000))
          : 0;
        return (
          <div key={slot} className="wp-army">
            <div className="wp-army-mons">
              {a ? (
                a.pokemon.map((p) => (
                  <PokeSprite key={p.instanceId} id={p.speciesId} shiny={p.shiny} size={40} />
                ))
              ) : (
                <span className="wp-empty">Armée {slot} vide</span>
              )}
            </div>
            {a && (
              <div className="wp-army-info">
                <b>{STATUS_LABEL[a.status]}</b>
                <small>
                  {a.status === 'marching' && `vers ${targetLabel(a, area)} · ${fmt(eta)}`}
                  {a.status === 'returning' &&
                    `${fmt(eta)}${a.carried ? ` · porte ${nf(a.carried.amount)} ${NODE_UNIT[a.carried.type]}` : ''}`}
                  {a.status === 'gathering' &&
                    `${fmt(gather)}${a.carried ? ` · ${nf(a.carried.amount)} ${NODE_UNIT[a.carried.type]}` : ''}`}
                  {a.status === 'garrison' && 'protège la ville d’un allié'}
                  {a.status === 'standing' && `en position (${Math.round(a.to.x)}, ${Math.round(a.to.y)})`}
                  {a.status === 'home' && (
                    <span title="La charge de l'armée : chaque ressource en demande plus ou moins par unité, et un site de niveau supérieur donne +50 % par niveau">
                      porte jusqu'à {nf(yieldFromLoad('mine', 1, a.load))} ₽ ·{' '}
                      {nf(yieldFromLoad('berry', 1, a.load))} Baies · {nf(yieldFromLoad('lab', 1, a.load))}{' '}
                      Balls
                      <br />
                      (site niveau 1, +50 % par niveau)
                    </span>
                  )}
                </small>
                <PowerTag
                  value={a.pokemon.reduce(
                    (t, m) => t + worldPower(m.speciesId, m.stars, m.level, m.awakening),
                    0,
                  )}
                  label="Puissance"
                />
              </div>
            )}
            <div className="wp-army-actions">
              {(!a || a.status === 'home') && (
                <button
                  className={`btn btn-blue small${a ? '' : ' tuto-army'}`}
                  disabled={busy}
                  onClick={() => onEdit(slot)}
                >
                  {a ? 'Modifier' : 'Créer'}
                </button>
              )}
              {a && a.status !== 'gathering' && a.status !== 'returning' && (
                <button
                  className="btn btn-blue small"
                  disabled={busy}
                  onClick={() => onOrder(a.id)}
                  title="Choisir sa destination sur la carte"
                >
                  Ordre
                </button>
              )}
              {a && a.status !== 'home' && a.status !== 'returning' && (
                <button
                  className="btn btn-ghost small"
                  disabled={busy}
                  onClick={() => act(() => post('/api/world/recall', { armyId: a.id }), 'L’armée rentre.')}
                >
                  Rappeler
                </button>
              )}
              {a && a.status !== 'home' && (
                <button className="btn btn-ghost small" onClick={() => onSelect({ kind: 'army', id: a.id })}>
                  Voir
                </button>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}

// ---- Selected target ---------------------------------------------------------------------------------------------

function TargetPanel({
  sel,
  state,
  area,
  now,
  busy,
  onClose,
  onOrder,
  act,
}: {
  sel: Selection;
  state: WorldState;
  area: WorldArea | undefined;
  now: number;
  busy: boolean;
  onClose: () => void;
  onOrder: (armyId: string) => void;
  act: Act;
}) {
  // At home, or camping freely on the map: it leaves from where it stands
  const home = state.armies.filter(
    (a) => (a.status === 'home' || a.status === 'standing') && a.pokemon.length > 0,
  );
  const anyArmy = state.armies.some((a) => a.pokemon.length > 0);
  const [choice, setChoice] = useState<string | null>(null);
  const army = home.find((a) => a.id === choice) ?? home[0];

  const target = useMemo(() => {
    if (!area) return null;
    if (sel.kind === 'node') {
      const n = area.nodes.find((x) => x.id === sel.id);
      return n ? { kind: 'node' as const, x: n.x, y: n.y, n } : null;
    }
    if (sel.kind === 'camp') {
      const c = area.camps.find((x) => x.id === sel.id);
      return c ? { kind: 'camp' as const, x: c.x, y: c.y, c } : null;
    }
    if (sel.kind === 'city') {
      const c = area.cities.find((x) => x.userId === sel.id);
      return c ? { kind: 'city' as const, x: c.x, y: c.y, c } : null;
    }
    if (sel.kind === 'sanctuary') {
      const sh = area.sanctuaries?.find((x) => x.id === sel.id);
      return sh ? { kind: 'sanctuary' as const, x: sh.x, y: sh.y, sh } : null;
    }
    const a = area.armies.find((x) => x.id === sel.id);
    return a ? { kind: 'army' as const, x: a.to.x, y: a.to.y, a } : null;
  }, [sel, area]);

  if (!target) {
    return (
      <section className="wp-card">
        <header>
          <h3>Cible</h3>
          <button className="btn btn-ghost small" onClick={onClose}>
            Fermer
          </button>
        </header>
        <p className="wp-note">Cette cible n’est plus sur la carte.</p>
      </section>
    );
  }

  const eta = Math.round(
    marchSeconds(army?.status === 'standing' ? army.to : state.city, target) / (1 + marchBonus(state)),
  );
  // In the mountains, only an army with a Flying Pokémon can reach a site, a camp or a city
  const mountain =
    target.kind !== 'army' &&
    terrainAt(Math.floor(target.x + 0.5), Math.floor(target.y + 0.5), state.city.realm) === 'rock' &&
    !reachOf(
      (army?.pokemon ?? []).map((m) => m.speciesId),
      state.city.realm,
    ).fly;
  const send = (
    kind: 'node' | 'camp' | 'city' | 'ally' | 'army' | 'boss' | 'sanctuary',
    id: string,
    ok: string,
  ) => act(() => post('/api/world/march', { armyId: army!.id, kind, id }), ok);

  let body: React.ReactNode = null;
  let title = '';
  if (target.kind === 'node') {
    const n = target.n;
    title = `${NODE_LABEL[n.type]} · niveau ${n.level}`;
    const y = army ? Math.min(n.amount, yieldFromLoad(n.type, n.level, army.load)) : 0;
    body = (
      <>
        <p className="wp-note">
          Reste {nf(n.amount)} {NODE_UNIT[n.type]}.{' '}
          {n.busy
            ? state.armies.some((a) => a.targetId === n.id && a.status === 'gathering')
              ? 'Une de tes armées récolte ici.'
              : 'Une armée d’un autre joueur récolte ici.'
            : 'Site libre.'}
        </p>
        <ArmiesHere state={state} area={area} now={now} kind="node" id={n.id} />
        {army && !n.busy && (
          <p className="wp-note">
            Cette armée rapporterait environ{' '}
            <b>
              {nf(y)} {NODE_UNIT[n.type]}
            </b>{' '}
            en{' '}
            {fmt(
              gatherSeconds(
                Math.ceil((y / Math.max(1, yieldFromLoad(n.type, n.level, army.load))) * army.load),
              ),
            )}{' '}
            de récolte.
          </p>
        )}
        <SendRow
          army={army}
          home={home}
          anyArmy={anyArmy}
          choice={choice}
          setChoice={setChoice}
          eta={eta}
          disabled={busy || n.busy || !army || mountain}
          label="Envoyer récolter"
          onSend={() => send('node', n.id, 'Armée en route vers le site.')}
        />
      </>
    );
  } else if (target.kind === 'sanctuary') {
    const sh = target.sh;
    const left = (iso: string) => fmt(Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)));
    title = sh.name;
    body = (
      <>
        <p className="wp-note">
          {sh.guild
            ? `Tenu par [${sh.guild.tag}] ${sh.guild.name} encore ${left(sh.heldUntil!)}.`
            : 'Personne ne le tient.'}
          {sh.protectedUntil ? ` Protégé encore ${left(sh.protectedUntil)}.` : ''}
        </p>
        <div className="wp-team">
          {sh.guardians.map((m, i) => (
            <span key={i} title={getSpecies(m.speciesId).name}>
              <PokeSprite id={m.speciesId} size={44} />
              <small>Niv. {m.level}</small>
            </span>
          ))}
        </div>
        <p className="wp-note">
          Chaque sanctuaire tenu donne +{Math.round(SANCTUARY.bonus * 100)} % à tout ce que les membres de la
          guilde collectent dans le Monde ({SANCTUARY.maxCounted} comptés au maximum). Une prise dure{' '}
          {SANCTUARY.holdHours} h, et l’équipe victorieuse monte la garde.
        </p>
        <ArmiesHere state={state} area={area} now={now} kind="sanctuary" id={sh.id} />
        {!sh.mine && (
          <SendRow
            army={army}
            home={home}
            anyArmy={anyArmy}
            choice={choice}
            setChoice={setChoice}
            eta={eta}
            disabled={busy || !army || mountain || !!sh.protectedUntil}
            label="Prendre le sanctuaire"
            onSend={() => send('sanctuary', sh.id, 'Armée en route vers le sanctuaire.')}
          />
        )}
      </>
    );
  } else if (target.kind === 'camp') {
    const c = target.c;
    title = c.boss ? '👑 Boss du Monde' : `Camp sauvage · niveau ${campMonLevel(c.level)}`;
    const team = c.boss ? bossTeam(c.slot, 0) : campTeam(c.level, c.slot, c.respawns);
    body = c.boss ? (
      <BossPanel
        camp={c}
        now={now}
        state={state}
        area={area}
        busy={busy}
        army={army}
        home={home}
        anyArmy={anyArmy}
        choice={choice}
        setChoice={setChoice}
        eta={eta}
        mountain={mountain}
        onSend={() => send('boss', c.id, 'Armée en route vers le boss.')}
      />
    ) : (
      <>
        <div className="wp-team">
          {team.map((m, i) => (
            <span key={i} title={getSpecies(m.speciesId).name}>
              <PokeSprite id={m.speciesId} size={44} />
              <small>Niv. {m.level}</small>
            </span>
          ))}
        </div>
        <p className="wp-note">Victoire : XP pour ton armée, Pokédollars et parfois des Balls.</p>
        <ArmiesHere state={state} area={area} now={now} kind="camp" id={c.id} />
        <SendRow
          army={army}
          home={home}
          anyArmy={anyArmy}
          choice={choice}
          setChoice={setChoice}
          eta={eta}
          disabled={busy || !army || mountain}
          label="Attaquer le camp"
          onSend={() => send('camp', c.id, 'Armée en route vers le camp.')}
        />
      </>
    );
  } else if (target.kind === 'city') {
    const c = target.c;
    title = c.mine ? 'Ta ville' : `Ville de ${c.pseudo}`;
    body = c.mine ? (
      <>
        <p className="wp-note">C’est ta ville : tes armées en partent et y reviennent.</p>
        <CityProfile userId={c.userId} />
      </>
    ) : (
      <>
        <CityProfile userId={c.userId} />
        {!c.ally && <ScoutButton userId={c.userId} />}
        <ArmiesHere state={state} area={area} now={now} kind="city" id={c.userId} />
        {!c.ally && c.shielded ? (
          <p className="wp-note">
            🛡 Cette ville est protégée par un bouclier : elle ne peut pas être attaquée pour le moment.
          </p>
        ) : (
          <>
            <SendRow
              army={army}
              home={home}
              anyArmy={anyArmy}
              choice={choice}
              setChoice={setChoice}
              eta={eta}
              disabled={busy || !army || mountain}
              label={c.ally ? 'Envoyer en renfort' : 'Attaquer la ville'}
              onSend={() =>
                c.ally
                  ? send('ally', c.userId, 'Renforts en route.')
                  : send('city', c.userId, 'Armée en route vers la ville ennemie.')
              }
            />
            {!c.ally && (
              <p className="wp-warn">Si tu gagnes, tu pilles une partie de ses ressources non protégées.</p>
            )}
          </>
        )}
      </>
    );
  } else {
    const a = target.a;
    title = a.owner.mine ? 'Ton armée' : `Armée de ${a.owner.pseudo}`;
    const left = a.arriveAt ? Math.max(0, Math.ceil((Date.parse(a.arriveAt) - now) / 1000)) : 0;
    const movable =
      a.owner.mine && (a.status === 'marching' || a.status === 'standing' || a.status === 'garrison');
    body = (
      <>
        {a.owner.mine && state.armies.find((x) => x.id === a.id) ? (
          <ActivityCard a={state.armies.find((x) => x.id === a.id)!} area={area} now={now} />
        ) : (
          <div className="wp-activity">
            <div className="wp-activity-head">
              <b>{STATUS_LABEL[a.status]}</b>
              {left > 0 && <span>{fmt(left)}</span>}
            </div>
            <small>
              {a.status === 'marching' &&
                `Se dirige vers ${a.targetKind === 'city' || a.targetKind === 'ally' ? 'une ville' : a.targetKind === 'node' ? 'un site de récolte' : a.targetKind === 'camp' ? 'un camp sauvage' : a.targetKind === 'army' ? 'une autre armée' : a.targetKind === 'sanctuary' ? 'un sanctuaire' : 'un point de la carte'}`}
              {a.status === 'returning' && 'Rentre à sa ville'}
              {a.status === 'gathering' && 'Récolte un site'}
              {a.status === 'standing' && `Campe en (${Math.round(a.to.x)}, ${Math.round(a.to.y)})`}
            </small>
            {a.arriveAt && (a.status === 'marching' || a.status === 'returning') && a.departAt && (
              <div className="wp-bar">
                <span
                  style={{
                    width: `${Math.min(100, Math.max(0, ((now - Date.parse(a.departAt)) / (Date.parse(a.arriveAt) - Date.parse(a.departAt))) * 100))}%`,
                  }}
                />
              </div>
            )}
            <div className="wp-activity-mons">
              {a.team.map((sp, i) => (
                <span key={i}>
                  <PokeSprite id={sp} size={32} />
                </span>
              ))}
            </div>
          </div>
        )}
        {movable && (
          <button className="btn btn-blue" disabled={busy} onClick={() => onOrder(a.id)}>
            Donner un ordre
            <small>Choisis sa destination sur la carte</small>
          </button>
        )}
        {!a.owner.mine && a.owner.ally && (
          <p className="wp-note">Armée de ta guilde : tu ne peux pas l’attaquer.</p>
        )}
        {!a.owner.mine && !a.owner.ally && a.owner.shielded && (
          <p className="wp-note">
            🛡 Son propriétaire est protégé par un bouclier : cette armée ne peut pas être attaquée.
          </p>
        )}
        {!a.owner.mine && !a.owner.ally && !a.owner.shielded && (
          <>
            <SendRow
              army={army}
              home={home}
              anyArmy={anyArmy}
              choice={choice}
              setChoice={setChoice}
              eta={eta}
              disabled={busy || !army}
              label="Attaquer cette armée"
              onSend={() => send('army', a.id, 'Armée lancée à sa poursuite.')}
            />
            <p className="wp-warn">
              Si elle bouge, ton armée la poursuit. Le vainqueur reste sur place et prend ce que le vaincu
              transportait.
            </p>
          </>
        )}
      </>
    );
  }

  return (
    <section className="wp-card">
      <header>
        <h3>{title}</h3>
        <button className="btn btn-ghost small" onClick={onClose}>
          Fermer
        </button>
      </header>
      {mountain && (
        <p className="wp-warn">
          ⛰ Cette cible est dans les montagnes : il faut un Pokémon de type Vol dans l’armée pour y aller.
        </p>
      )}
      {body}
    </section>
  );
}

function SendRow({
  army,
  home,
  anyArmy,
  choice,
  setChoice,
  eta,
  disabled,
  label,
  onSend,
}: {
  army: WorldArmy | undefined;
  home: WorldArmy[];
  /** The player has at least one army (even if it is away) */
  anyArmy: boolean;
  choice: string | null;
  setChoice: (id: string) => void;
  eta: number;
  disabled: boolean;
  label: string;
  onSend: () => void;
}) {
  if (!home.length)
    return (
      <p className="wp-warn">
        {anyArmy
          ? 'Toutes tes armées sont en mission : rappelles-en une ou attends son retour.'
          : 'Tu n’as pas encore d’armée : crée-en une dans « Mes armées ».'}
      </p>
    );
  return (
    <div className="wp-send">
      <div className="wp-choose">
        {home.map((a) => (
          <button
            key={a.id}
            className={`wp-choice ${a.id === (choice ?? army?.id) ? 'on' : ''}`}
            onClick={() => setChoice(a.id)}
            title={`Armée ${a.slot}`}
          >
            {a.pokemon.slice(0, 3).map((p) => (
              <PokeSprite key={p.instanceId} id={p.speciesId} size={28} />
            ))}
          </button>
        ))}
      </div>
      <button className="btn btn-red" disabled={disabled} onClick={onSend}>
        {label}
        <small>Trajet : {fmt(eta)}</small>
      </button>
    </div>
  );
}

// ---- Army editor -------------------------------------------------------------------------------------------------

function ArmyEditor({
  state,
  slot,
  taken,
  onClose,
  act,
}: {
  state: WorldState;
  slot: number;
  taken: string[];
  onClose: () => void;
  act: Act;
}) {
  const current = state.armies.find((a) => a.slot === slot);
  const [mons, setMons] = useState(current?.pokemon ?? []);
  const [picking, setPicking] = useState(false);
  const save = async () => {
    const r = await act(
      () => post('/api/world/army', { slot, instanceIds: mons.map((m) => m.instanceId) }),
      mons.length ? 'Armée enregistrée.' : 'Armée dissoute.',
    );
    if (r) onClose();
  };
  return (
    <Modal onClose={onClose} className="army-modal">
      <h2>Armée {slot}</h2>
      <p className="wp-note dark">
        Jusqu’à {state.armyCapacity} Pokémon. Plus ils sont forts, plus l’armée porte de ressources.
      </p>
      <div className="army-slots">
        {Array.from({ length: state.armyCapacity }, (_, i) => {
          const m = mons[i];
          return m ? (
            <button
              key={m.instanceId}
              className="army-slot filled"
              title="Retirer"
              onClick={() => setMons(mons.filter((x) => x.instanceId !== m.instanceId))}
            >
              <PokeSprite id={m.speciesId} shiny={m.shiny} size={64} />
              <b>{getSpecies(m.speciesId).name}</b>
              <small>Niv. {m.level}</small>
              <span className="army-x">×</span>
            </button>
          ) : (
            <button key={i} className="army-slot" onClick={() => setPicking(true)}>
              <span className="army-plus">+</span>
              <small>Ajouter</small>
            </button>
          );
        })}
      </div>
      <div className="army-actions">
        <button className="btn btn-red" onClick={save}>
          {mons.length ? 'Enregistrer' : 'Dissoudre l’armée'}
        </button>
      </div>
      {picking && (
        <PokemonPicker
          title="Ajouter à l’armée"
          unique={false}
          world
          exclude={[...taken, ...mons.map((m) => m.instanceId)]}
          onClose={() => setPicking(false)}
          onPick={(m) => {
            setPicking(false);
            setMons((cur) => [
              ...cur,
              {
                instanceId: m.id,
                speciesId: m.speciesId,
                level: m.level,
                stars: m.stars,
                awakening: m.awakening ?? 0,
                shiny: m.isShiny,
              },
            ]);
          }}
        />
      )}
    </Modal>
  );
}

// ---- Reports -----------------------------------------------------------------------------------------------------

function reportText(r: WorldReport): { title: string; detail: string; tone: 'good' | 'bad' | 'info' } {
  const d = r.data as Record<string, unknown> & {
    won?: boolean;
    ok?: boolean;
    why?: string;
    against?: string;
    by?: string;
    from?: string;
    pokedollars?: number;
    baies?: number;
    campLevel?: number;
    /** Camp fatigue at the time of the fight (what the camp paid, 1 = in full) */
    tired?: number;
    type?: WorldNodeType;
    balls?: { poke?: number; great?: number; ultra?: number; master?: number };
  };
  const gains = [
    d.pokedollars ? `${nf(d.pokedollars)} ₽` : '',
    d.baies ? `${nf(d.baies)} Baies` : '',
    d.balls?.poke ? `${d.balls.poke} Poké Ball` : '',
    d.balls?.great ? `${d.balls.great} Super Ball` : '',
    d.balls?.ultra ? `${d.balls.ultra} Hyper Ball` : '',
    d.balls?.master ? `${d.balls.master} Master Ball` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (r.kind === 'camp')
    return d.ok === false
      ? { title: 'Camp déjà vaincu', detail: d.why ?? '', tone: 'info' }
      : d.won
        ? {
            title: `Camp niveau ${d.campLevel} vaincu`,
            detail: `${gains || 'Aucune récompense.'}${d.tired ? ` (armées fatiguées : gains ×${d.tired})` : ''}`,
            tone: 'good',
          }
        : {
            title: `Défaite contre un camp niveau ${d.campLevel}`,
            detail: 'Ton armée est rentrée.',
            tone: 'bad',
          };
  if (r.kind === 'gather')
    return d.ok === false
      ? { title: 'Récolte manquée', detail: d.why ?? '', tone: 'bad' }
      : { title: 'Récolte rapportée', detail: gains || '—', tone: 'good' };
  if (r.kind === 'attack')
    return d.ok === false
      ? { title: 'Attaque annulée', detail: d.why ?? '', tone: 'info' }
      : d.won
        ? { title: `Tu as pillé ${d.against}`, detail: gains || 'Rien à piller.', tone: 'good' }
        : { title: `Attaque repoussée par ${d.against}`, detail: 'Ton armée est rentrée.', tone: 'bad' };
  if (r.kind === 'defense')
    return d.won
      ? { title: `Tu as repoussé ${d.by}`, detail: 'Ta ville tient bon.', tone: 'good' }
      : { title: `${d.by} t’a pillé`, detail: gains ? `Perdu : ${gains}` : 'Rien de perdu.', tone: 'bad' };
  if (r.kind === 'field') {
    if (d.ok === false) return { title: 'Poursuite abandonnée', detail: d.why ?? '', tone: 'info' };
    if (d.defended)
      return d.won
        ? { title: `Tu as repoussé l’armée de ${d.by}`, detail: 'Ton armée tient la position.', tone: 'good' }
        : {
            title: `Ton armée a été battue par ${d.by}`,
            detail: gains ? `Perdu : ${gains}` : 'Elle rentre à la ville.',
            tone: 'bad',
          };
    return d.won
      ? {
          title: `Tu as battu l’armée de ${d.against}`,
          detail: gains || 'Elle ne transportait rien.',
          tone: 'good',
        }
      : {
          title: `Défaite contre l’armée de ${d.against}`,
          detail: 'Ton armée rentre à la ville.',
          tone: 'bad',
        };
  }
  if (r.kind === 'scout') {
    const sc = r.data as unknown as ScoutReport;
    return {
      title: `Éclaireur chez ${sc.pseudo}`,
      detail: `${sc.defenders.length} défenseurs · puissance ${nf(sc.power)}${sc.rampart ? ` · remparts ${sc.rampart}` : ''} · pillage possible : ${nf(sc.loot.pokedollars)} ₽${sc.loot.stored?.pokedollars ? ` (dont ${nf(sc.loot.stored.pokedollars)} non collectés)` : ''}`,
      tone: 'info',
    };
  }
  if (r.kind === 'sanctuary') {
    const sd = r.data as {
      ok?: boolean;
      why?: string;
      won?: boolean;
      lost?: boolean;
      name?: string;
      by?: string;
    };
    if (sd.lost) return { title: `${sd.name} perdu`, detail: `Pris par ${sd.by}.`, tone: 'bad' };
    if (sd.ok === false) return { title: 'Attaque annulée', detail: sd.why ?? '', tone: 'info' };
    return sd.won
      ? { title: `${sd.name} pris`, detail: 'Ta guilde le tient pour la journée.', tone: 'good' }
      : { title: `${sd.name} : échec`, detail: 'Les gardiens ont tenu.', tone: 'bad' };
  }
  if (r.kind === 'milestone') {
    const m = r.data as { at?: number; balls?: Record<string, number> };
    const ball = Object.entries(m.balls ?? {})
      .filter(([, n]) => n)
      .map(([b, n]) => `${n} ${BALLS[b as keyof typeof BALLS]?.label ?? b}`)
      .join(' · ');
    return {
      title: `Palier de ${nf(m.at ?? 0)} points d’élimination`,
      detail: ball ? `Récompense : ${ball}` : '',
      tone: 'good',
    };
  }
  if (r.kind === 'boss') {
    const b = r.data as {
      ok?: boolean;
      why?: string;
      hit?: boolean;
      damage?: number;
      hpLeft?: number;
      maxHp?: number;
      defeated?: boolean;
      share?: number;
      rank?: number;
      of?: number;
      xp?: number;
      formItem?: string;
    };
    // The boss was gone when the army arrived
    if (b.ok === false) return { title: 'Boss déjà parti', detail: b.why ?? '', tone: 'info' };
    // One of your armies hit it
    if (b.hit) {
      const left = Math.round(((b.hpLeft ?? 0) / Math.max(1, b.maxHp ?? 1)) * 100);
      return b.defeated
        ? {
            title: 'Tu as porté le coup final au boss !',
            detail: `Dégâts : ${nf(b.damage ?? 0)}`,
            tone: 'good',
          }
        : {
            title: 'Ton armée a frappé le boss',
            detail: `Dégâts : ${nf(b.damage ?? 0)} · il lui reste ${left} % de vie`,
            tone: 'info',
          };
    }
    // The boss fell (your share and your rewards, and the Raid item if you found one), or left unbeaten (consolation)
    const item = b.formItem ? FORM_ITEM_BY_SLUG[b.formItem]?.name : null;
    const loot = [gains, item ? `✦ ${item}` : ''].filter(Boolean).join(' · ');
    return b.defeated
      ? {
          title: 'Boss du Monde vaincu !',
          detail: `Ta part : ${b.share} % des dégâts (${b.rank}ᵉ sur ${b.of})${loot ? ` · ${loot}` : ''}`,
          tone: 'good',
        }
      : { title: 'Le boss est reparti', detail: loot ? `Consolation : ${loot}` : '', tone: 'info' };
  }
  if (r.kind === 'rally') {
    const d2 = r.data as {
      ok?: boolean;
      why?: string;
      won?: boolean;
      against?: string;
      boss?: boolean;
      share?: number;
      rank?: number;
      of?: number;
    };
    if (d2.ok === false) return { title: 'Ralliement annulé', detail: d2.why ?? '', tone: 'info' };
    return d2.won
      ? {
          title: `Ralliement : ${d2.boss ? 'boss vaincu' : `ville de ${d2.against} pillée`} !`,
          detail: `Ta part : ${d2.share} % des dégâts (${d2.rank}ᵉ sur ${d2.of})${gains ? ` · ${gains}` : ''}`,
          tone: 'good',
        }
      : {
          title: `Ralliement : échec contre ${d2.against}`,
          detail: `Ta part : ${d2.share} % des dégâts (${d2.rank}ᵉ sur ${d2.of}). Vos armées rentrent.`,
          tone: 'bad',
        };
  }
  if (r.kind === 'scoutAlert')
    return {
      title: `${d.by} a envoyé un éclaireur chez toi`,
      detail: 'Ta Tour de guet l’a repéré.',
      tone: 'info',
    };
  return { title: `${d.from} envoie des renforts`, detail: 'Ils défendent ta ville.', tone: 'info' };
}

function ReportsModal({ onClose, onReplay }: { onClose: () => void; onReplay: (battleId: number) => void }) {
  const { data } = useQuery({
    queryKey: ['world-reports'],
    queryFn: () => api.get<WorldReport[]>('/api/world/reports'),
    refetchOnMount: 'always',
  });
  return (
    <Modal onClose={onClose} className="reports-modal">
      <h2>Rapports</h2>
      {!data && <p className="wp-note dark">Chargement…</p>}
      {data && data.length === 0 && <p className="wp-note dark">Rien à signaler pour l’instant.</p>}
      <div className="report-list">
        {(data ?? []).map((r) => {
          const t = reportText(r);
          return (
            <div key={r.id} className={`report ${t.tone}`}>
              <div>
                <b>{t.title}</b>
                <small>{t.detail}</small>
                <em>
                  {new Date(r.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                </em>
              </div>
              {r.battleId && (
                <button className="btn btn-blue small" onClick={() => onReplay(r.battleId!)}>
                  Revoir
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

/** The World profile of a city's owner, in the selection panel */
function CityProfile({ userId }: { userId: string }) {
  const { data } = useWorldProfile(userId);
  return data ? <WorldProfileBody p={data} /> : null;
}

/** What the Tour de guet reports: the attacks on their way to this city */
function IncomingAlert({ state, now }: { state: WorldState; now: number }) {
  const toast = useUi((u) => u.toast);
  const seen = useRef<Set<string> | null>(null);
  // A toast the first time each attack shows up (not for those already there when the page opens)
  useEffect(() => {
    const ids = new Set(state.incoming.map((i) => i.id));
    if (seen.current)
      for (const i of state.incoming)
        if (!seen.current.has(i.id))
          toast(`⚠ Une armée marche sur ta ville${i.from ? ` (${i.from})` : ''} !`, 'error');
    seen.current = ids;
  }, [state.incoming, toast]);
  if (state.watchtower < 1)
    return <p className="wp-note">Construis une Tour de guet pour être prévenu des attaques.</p>;
  if (!state.incoming.length)
    return <p className="wp-note">🗼 Tour de guet niveau {state.watchtower} : rien à signaler.</p>;
  return (
    <div className="wp-alert">
      {state.incoming.map((i) => (
        <div key={i.id}>
          <b>⚠ Attaque en route{i.from ? ` : ${i.from}` : ''}</b>
          <small>
            arrive dans{' '}
            {fmt(Math.max(0, Math.ceil(((i.arriveAt ? Date.parse(i.arriveAt) : now) - now) / 1000)))}
          </small>
          {i.team && (
            <span className="wp-alert-team">
              {i.team.map((m, k) => (
                <PokeSprite key={k} id={m.speciesId} size={28} />
              ))}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Sends a scout to a city: shows its defenders, walls and loot for a small price */
function ScoutButton({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const toast = useUi((u) => u.toast);
  const [busy, setBusy] = useState(false);
  const [rep, setRep] = useState<ScoutReport | null>(null);
  const go = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api.post<{ report: ScoutReport }>('/api/world/scout', {
        id: userId,
        idempotencyKey: newIdempotencyKey(),
      });
      setRep(r.report);
      void qc.invalidateQueries({ queryKey: ['player'] });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="wp-scout">
      <button className="btn btn-blue small" disabled={busy} onClick={() => void go()}>
        🔭 Envoyer un éclaireur <small>{WORLD.scout.cost} ₽</small>
      </button>
      {rep && (
        <div className="wp-scout-report">
          <b>
            {rep.militia ? 'Milice de la ville' : 'Défenseurs'} · puissance {nf(rep.power)}
          </b>
          <span className="wp-alert-team">
            {rep.defenders.map((m, k) => (
              <span
                key={k}
                title={`${getSpecies(m.speciesId).name} niv. ${m.level} · ${m.stars}★${m.boost > 1 ? ` · remparts +${Math.round((m.boost - 1) * 100)} %` : ''}`}
              >
                <PokeSprite id={m.speciesId} size={34} />
              </span>
            ))}
          </span>
          <small>
            Remparts niv. {rep.rampart} · Tour de guet niv. {rep.watchtower}
            {rep.shielded ? ' · 🛡 protégée' : ''}
          </small>
          <small>
            À piller : {nf(rep.loot.pokedollars)} ₽ et {nf(rep.loot.baies)} Baies
            {rep.loot.balls && (rep.loot.balls.poke || rep.loot.balls.great)
              ? ` et ${rep.loot.balls.poke + rep.loot.balls.great} Balls`
              : ''}
            {rep.loot.stored && (rep.loot.stored.pokedollars || rep.loot.stored.baies) ? (
              <small>
                {' '}
                (dont {nf(rep.loot.stored.pokedollars)} ₽ et {nf(rep.loot.stored.baies)} Baies non collectés
                dans ses bâtiments)
              </small>
            ) : null}
          </small>
        </div>
      )}
    </div>
  );
}

/** The rallies of my guild: join with an army at home, or cancel mine while it gathers */
function RalliesPanel({
  state,
  now,
  busy,
  act,
}: {
  state: WorldState;
  now: number;
  busy: boolean;
  act: <T>(fn: () => Promise<T>, ok?: string | ((r: T) => string | void)) => Promise<T | undefined>;
}) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['world-rallies'],
    queryFn: () => api.get<{ rallies: Rally[] }>('/api/world/rallies'),
    refetchInterval: 5000,
  });
  // At home first, otherwise camping freely on the map: it leaves from where it stands
  const home =
    state.armies.find((a) => a.status === 'home' && a.pokemon.length > 0) ??
    state.armies.find((a) => a.status === 'standing' && a.pokemon.length > 0);
  if (!data?.rallies.length) return null;
  const done = () => qc.invalidateQueries({ queryKey: ['world-rallies'] });
  return (
    <section className="wp-card">
      <header>
        <h3>🚩 Ralliements de ta guilde</h3>
      </header>
      {data.rallies.map((r) => {
        const left = Math.max(0, Math.ceil((Date.parse(r.startAt) - now) / 1000));
        return (
          <div key={r.id} className="wp-rally">
            <b>
              {r.host} attaque {r.target}
            </b>
            <small>
              {r.status === 'gathering'
                ? `Départ dans ${fmt(left)}`
                : `En marche${r.arriveAt ? ` · arrivée dans ${fmt(Math.max(0, Math.ceil((Date.parse(r.arriveAt) - now) / 1000)))}` : ''}`}{' '}
              · {r.members.length} armée{r.members.length > 1 ? 's' : ''} ({r.members.join(', ')})
            </small>
            {r.status === 'gathering' && (
              <div className="admin-actions">
                {!r.joined && (
                  <button
                    className="btn btn-red small"
                    disabled={busy || !home || r.full}
                    onClick={() =>
                      act(
                        () => post<WorldState>(`/api/world/rally/${r.id}/join`, { armyId: home!.id }),
                        'Ton armée a rejoint le ralliement.',
                      ).then(done)
                    }
                  >
                    {r.full ? 'Complet' : home ? 'Rejoindre avec une armée' : 'Aucune armée disponible'}
                  </button>
                )}
                {(r.mine || r.joined) && r.mine && (
                  <button
                    className="btn btn-ghost small"
                    disabled={busy}
                    onClick={() =>
                      act(
                        () => post<WorldState>(`/api/world/rally/${r.id}/cancel`, {}),
                        'Ralliement annulé.',
                      ).then(done)
                    }
                  >
                    Annuler
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

/** The raid boss: one giant Pokémon, its health, who has hit it, what it pays, and how to hit it */
function BossPanel({
  camp,
  now,
  state,
  area,
  busy,
  army,
  home,
  anyArmy,
  choice,
  setChoice,
  eta,
  mountain,
  onSend,
}: {
  camp: WorldArea['camps'][number];
  now: number;
  state: WorldState;
  area: WorldArea | undefined;
  busy: boolean;
  army: WorldArmy | undefined;
  home: WorldArmy[];
  anyArmy: boolean;
  choice: string | null;
  setChoice: (id: string) => void;
  eta: number;
  mountain: boolean;
  onSend: () => void;
}) {
  const { data } = useBoss();
  const boss = data?.boss && data.boss.id === camp.id ? data.boss : null;
  const m = bossTeam(camp.slot, 0)[0]!;
  const sp = getSpecies(m.speciesId);
  const capped = !!boss && boss.mine.damage >= boss.mine.cap;
  const [calling, setCalling] = useState(false);
  const call = async () => {
    setCalling(true);
    try {
      await post('/api/world/boss/call', {});
    } finally {
      setCalling(false);
    }
  };
  return (
    <>
      <div className="boss-giant">
        <PokeSprite id={m.speciesId} size={112} />
        <div>
          <b>{sp.name}</b>
          <small>
            Niv. {m.level} · {m.stars}★ · géant
          </small>
          <span className="boss-types">
            {sp.types.map((t) => (
              <TypeBadge key={t} type={t} />
            ))}
          </span>
        </div>
      </div>
      {boss && <BossHealth boss={boss} />}
      <p className="wp-note">
        Il repart dans{' '}
        {camp.endsAt ? fmt(Math.max(0, Math.ceil((Date.parse(camp.endsAt) - now) / 1000))) : '…'}. Chaque
        armée lui retire des PV pour tout le monde, mais{' '}
        <b>
          personne ne peut lui en retirer plus de {boss ? Math.round((boss.mine.cap / boss.maxHp) * 100) : 30}{' '}
          %
        </b>{' '}
        : il faut être plusieurs.
      </p>
      {boss && (
        <p className="wp-note">
          Ta part : <b>{boss.mine.damage.toLocaleString('fr-FR')}</b> /{' '}
          {boss.mine.cap.toLocaleString('fr-FR')} PV ({boss.mine.attacks} coup
          {boss.mine.attacks > 1 ? 's' : ''}).
        </p>
      )}
      {boss && <BossTop boss={boss} />}
      {boss && <BossRewards boss={boss} />}
      <ArmiesHere state={state} area={area} now={now} kind="camp" id={camp.id} />
      {capped ? (
        <p className="wp-warn">Tu as déjà donné le maximum : appelle d’autres joueurs !</p>
      ) : (
        <SendRow
          army={army}
          home={home}
          anyArmy={anyArmy}
          choice={choice}
          setChoice={setChoice}
          eta={eta}
          disabled={busy || !army || mountain}
          label="Frapper le boss"
          onSend={onSend}
        />
      )}
      <button className="btn btn-blue small" disabled={calling} onClick={() => void call()}>
        Appeler la guilde à l’aide
      </button>
    </>
  );
}
