import { useQueryClient } from '@tanstack/react-query';
import {
  BALL_TYPES,
  BALLS,
  LEADERBOARDS,
  REGION_NAMES,
  RARITIES,
  RARITY_COLOR,
  RARITY_LABEL,
  SOCIAL,
  TYPE_BY_SLUG,
  getSpecies,
  talentOf,
  type LeaderboardId,
} from '@pokeranch/shared';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { api, ApiError } from '../../api/client';
import type { Profile, ProfileMon } from '../../api/types';
import { sfx } from '../../audio/sfx';
import { artworkUrl, badgeUrl, typeIconUrl } from '../../lib/assets';
import { useAnimatedNumber } from '../../lib/useAnimatedNumber';
import { useUi } from '../../stores/ui';
import { CloseButton, ItemIcon, PokeSprite } from './common';
import { RankBadge } from './StarChip';
import { PokemonPicker } from './PokemonPicker';
import { AchievementsPanel, AchievementsSummary } from './AchievementsPanel';
import { LeagueBadge } from './LeagueBadge';
import { TitleBanner } from './TitleBanner';
import { ExtremeIcon, HardIcon } from './TitleEmblem';

const fmt = (n: number) => n.toLocaleString('fr-FR');

interface StatRow {
  label: string;
  value: number;
  /** With a total: shown as « value / total » with a bar */
  total?: number;
  suffix?: string;
  /** Small explanation under the label */
  hint?: string;
}

/** A game mode (its own icon, like the menu) and the numbers that belong to it */
function StatCard({
  img,
  item,
  title,
  rows,
  children,
}: {
  img?: string;
  item?: string;
  title: string;
  rows: StatRow[];
  children?: ReactNode;
}) {
  return (
    <article className="stat-card">
      <header>
        {img ? (
          <img src={`/assets/ui/${img}?v=11`} alt="" width={30} height={30} />
        ) : (
          <ItemIcon slug={item!} size={28} />
        )}
        <h4>{title}</h4>
      </header>
      <dl>
        {rows.map((r) => (
          <StatLine key={r.label} {...r} />
        ))}
      </dl>
      {children}
    </article>
  );
}

function StatLine({ label, value, total, suffix = '', hint }: StatRow) {
  const v = useAnimatedNumber(value, 1000);
  const pct = total ? Math.min(100, (value / total) * 100) : 0;
  return (
    <div className="stat-line">
      <dt>
        {label}
        {hint && <small>{hint}</small>}
      </dt>
      <dd>
        <b>
          {fmt(v)}
          {total !== undefined && <span> / {fmt(total)}</span>}
          {suffix}
        </b>
        {total !== undefined && (
          <span className="sl-bar">
            <i style={{ width: `${pct}%` }} />
          </span>
        )}
      </dd>
    </div>
  );
}

function Bar({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total ? (value / total) * 100 : 0;
  return (
    <div className="pbar-row">
      <span className="pbar-label">{label}</span>
      <div className="pbar">
        <div style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="pbar-value">
        {value}/{total}
      </span>
    </div>
  );
}

function MonCard({ m, caption }: { m: ProfileMon; caption?: string }) {
  const s = getSpecies(m.speciesId);
  return (
    <div
      className={`showcase-item ${m.isShiny ? 'shiny' : ''}`}
      style={{ '--rc': RARITY_COLOR[s.rarity] } as CSSProperties}
    >
      {caption && <small className="mon-caption">{caption}</small>}
      <PokeSprite id={m.speciesId} shiny={m.isShiny} size={80} />
      <b>
        {s.name}
        {m.isShiny && <span className="shiny-mark"> ✦</span>}
      </b>
      <small>
        Niv. {m.level} · {fmt(m.power)} pts
      </small>
      <RankBadge stars={m.stars} awakening={m.awakening} />
    </div>
  );
}

function PartnerTalent({ speciesId, stars }: { speciesId: number; stars: number }) {
  const t = talentOf(speciesId, stars);
  return (
    <span className="partner-talent">
      <b className="talent-name">{t.name}</b>
      <small>{t.description}</small>
    </span>
  );
}

/** Full trainer profile. `editable` = it is the current player's own profile. */
export function ProfileView({ data, editable }: { data: Profile; editable: boolean }) {
  const qc = useQueryClient();
  const { toast } = useUi();
  const [picker, setPicker] = useState<{ kind: 'showcase'; slot: number } | { kind: 'partner' } | null>(null);
  // Badges: the normal ones, or the ones of the Hard Arenas
  const [badgeMode, setBadgeMode] = useState<'normal' | 'hard' | 'extreme'>('normal');
  const refresh = () => qc.invalidateQueries({ queryKey: ['profile'] });
  const showcase = data.showcase;

  const save = async (path: string, body: object, msg?: string) => {
    try {
      await api.post(path, body);
      await refresh();
      if (msg) {
        sfx.coin(4);
        toast(msg, 'success');
      }
    } catch (e) {
      sfx.error();
      toast(e instanceof ApiError ? e.message : 'Erreur', 'error');
    }
  };
  const saveShowcase = (ids: string[], msg?: string) =>
    save('/api/profile/showcase', { instanceIds: ids }, msg);
  const ids = showcase.map((m) => m.id);

  const move = (i: number, dir: -1 | 1) => {
    const next = [...ids];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    sfx.click();
    void saveShowcase(next);
  };

  const p = data.pve;
  const winRate =
    p.battlesWon + p.battlesLost ? Math.round((p.battlesWon / (p.battlesWon + p.battlesLost)) * 100) : 0;
  // Wins and defeats of one mode (a prefix tells them apart when a card holds several)
  const fights = (mode: string, who = ''): StatRow[] => {
    const f = p.byMode[mode] ?? { won: 0, lost: 0 };
    const pre = who ? `${who} · ` : '';
    return [
      { label: `${pre}Victoires`, value: f.won },
      { label: `${pre}Défaites`, value: f.lost },
    ];
  };
  const partner = data.user.partner;
  return (
    <div className="profile-view">
      {/* ---------- Header ---------- */}
      <section className="profile-card profile-header">
        <div className="profile-id">
          <div>
            <div className="id-line">
              <h2>{data.user.pseudo}</h2>
              <TitleBanner title={data.user.title} size="sm" />
              <LeagueBadge points={data.arenaPoints} />
            </div>
            <small>Dresseur depuis le {new Date(data.user.createdAt).toLocaleDateString('fr-FR')}</small>
            {data.stats.shinyCharm && (
              <small className="charm-owned">
                <ItemIcon slug="shiny-charm" size={24} /> Charme Chroma
              </small>
            )}
            {data.user.starterSpeciesId && (
              <small className="starter-line">
                Premier Pokémon : <PokeSprite id={data.user.starterSpeciesId} size={28} />{' '}
                {getSpecies(data.user.starterSpeciesId).name}
              </small>
            )}
          </div>
        </div>

        <div className="partner">
          <small>Partenaire</small>
          {partner ? (
            <div className="partner-mon">
              <img src={artworkUrl(partner.speciesId, partner.isShiny)} alt="" />
              <b>
                {getSpecies(partner.speciesId).name}
                {partner.isShiny && <span className="shiny-mark"> ✦</span>}
              </b>
              <RankBadge stars={partner.stars} awakening={partner.awakening} />
              <PartnerTalent speciesId={partner.speciesId} stars={partner.stars} />
            </div>
          ) : (
            <span className="empty-slot">—</span>
          )}
          {editable && (
            <div className="partner-actions">
              <button className="btn btn-blue small" onClick={() => setPicker({ kind: 'partner' })}>
                {partner ? 'Changer' : 'Choisir'}
              </button>
              {partner && (
                <button
                  className="btn btn-ghost small"
                  onClick={() => save('/api/profile/me', { partnerInstanceId: null })}
                >
                  Retirer
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ---------- Showcase ---------- */}
      <section className="profile-card">
        <h3>Vitrine</h3>
        {editable && data.showcaseAuto && (
          <p className="hint">
            Vitrine automatique : tes Pokémon les plus forts. Clique sur un emplacement pour la personnaliser
            !
          </p>
        )}
        <div className="showcase">
          {Array.from({ length: SOCIAL.showcaseSize }, (_, i) => {
            const m = showcase[i];
            if (!editable)
              return m ? <MonCard key={m.id} m={m} /> : <div key={i} className="showcase-item empty" />;
            return (
              <div key={m?.id ?? `empty-${i}`} className={`showcase-slot ${m ? '' : 'empty'}`}>
                {m ? (
                  <>
                    <button
                      className="slot-main"
                      onClick={() => setPicker({ kind: 'showcase', slot: i })}
                      title="Remplacer"
                    >
                      <MonCard m={m} />
                    </button>
                    <div className="slot-tools">
                      <button
                        className="icon-btn"
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                        title="Vers la gauche"
                      >
                        ◀
                      </button>
                      <CloseButton
                        className="small"
                        onClick={() => saveShowcase(ids.filter((id) => id !== m.id))}
                        label="Retirer de la vitrine"
                        title="Retirer de la vitrine"
                      />
                      <button
                        className="icon-btn"
                        disabled={i >= showcase.length - 1}
                        onClick={() => move(i, 1)}
                        title="Vers la droite"
                      >
                        ▶
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    className="slot-main add-slot"
                    onClick={() => setPicker({ kind: 'showcase', slot: showcase.length })}
                  >
                    ＋<small>Ajouter</small>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* ---------- Stats ---------- */}
      <section className="profile-card">
        <h3>Statistiques</h3>
        <div className="stat-cards">
          <StatCard
            img="collection.png"
            title="Collection"
            rows={[
              {
                label: 'Pokémon possédés',
                value: data.stats.pokemon,
                hint: 'tous tes exemplaires, doublons compris',
              },
              {
                label: 'Légendaires & Fabuleux',
                value: data.stats.legendaries,
                hint: 'exemplaires possédés',
              },
              { label: 'Chromatiques', value: data.stats.shinies, hint: 'exemplaires possédés' },
              { label: 'Niveau le plus haut', value: data.stats.maxLevel, hint: 'un seul Pokémon' },
              {
                label: 'Meilleure fusion',
                value: data.stats.maxStars,
                suffix: ' ★',
                hint: 'un seul Pokémon',
              },
              { label: 'Puissance totale', value: data.stats.power, hint: 'somme de tous tes Pokémon' },
            ]}
          >
            {data.stats.strongest && (
              <div className="strongest">
                <MonCard m={data.stats.strongest} caption="Le plus puissant" />
              </div>
            )}
          </StatCard>
          <StatCard
            img="pokedex.png"
            title="Pokédex"
            rows={[
              { label: 'Espèces capturées', value: data.stats.pokedex, total: data.stats.pokedexTotal },
              {
                label: 'Espèces chromatiques',
                value: data.stats.shinyDex,
                total: data.stats.pokedexTotal,
                hint: 'au moins un exemplaire chromatique',
              },
              {
                label: 'Légendaires',
                value: data.rarities.legendary.caught,
                total: data.rarities.legendary.total,
                hint: 'espèces',
              },
              {
                label: 'Fabuleux',
                value: data.rarities.mythical.caught,
                total: data.rarities.mythical.total,
                hint: 'espèces',
              },
            ]}
          />
          <StatCard
            img="balls.png"
            title="Balls"
            rows={[
              { label: 'Balls ouvertes', value: data.stats.totalOpened, hint: 'toutes sortes confondues' },
              // One line per kind of Ball opened (the ones never opened are left out)
              ...BALL_TYPES.filter((b) => (data.stats.ballsOpened[b] ?? 0) > 0).map((b) => ({
                label: BALLS[b].label,
                value: data.stats.ballsOpened[b] ?? 0,
              })),
              {
                label: 'Sortes de Balls ouvertes',
                value: BALL_TYPES.filter((b) => (data.stats.ballsOpened[b] ?? 0) > 0).length,
              },
            ]}
          />
          <StatCard
            img="grass.png"
            title="Hautes herbes"
            rows={[{ label: 'Sauvages vaincus', value: p.wildWins }, ...fights('grass')]}
          />
          <StatCard
            img="gym.png"
            title="Arènes"
            rows={[
              { label: 'Badges', value: p.badges, total: p.gyms.length, hint: 'mode Normal' },
              { label: 'Badges Hard', value: p.hardBadges, total: p.gyms.length, hint: 'mode Hard' },
              { label: 'Badges Extrême', value: p.extremeBadges, total: p.gyms.length, hint: 'mode Extrême' },
              ...fights('gym'),
            ]}
          />
          <StatCard
            img="tower.png"
            title="Tour de Combat"
            rows={[{ label: 'Étage record', value: p.towerMaxFloor }, ...fights('tower')]}
          />
          <StatCard
            img="world.png"
            title="Monde"
            rows={[
              ...fights('pvp', 'Joueurs'),
              ...fights('camp', 'Camps sauvages'),
              ...fights('boss', 'Boss du Monde'),
            ]}
          />
          <StatCard
            item="nugget"
            title="Pokédollars"
            rows={[
              {
                label: 'Gagnés depuis le début',
                value: p.pokedollarsEarned,
                suffix: ' ₽',
              },
            ]}
          />
          <StatCard
            item="amulet-coin"
            title="Tous les combats"
            rows={[
              { label: 'Victoires', value: p.battlesWon },
              { label: 'Défaites', value: p.battlesLost },
              { label: 'Taux de victoire', value: winRate, suffix: ' %' },
            ]}
          />
        </div>
      </section>

      {/* ---------- Badges ---------- */}
      <section className="profile-card">
        <h3>
          Badges{' '}
          <small>
            {badgeMode === 'extreme' ? p.extremeBadges : badgeMode === 'hard' ? p.hardBadges : p.badges}/
            {p.gyms.length} victoires
          </small>
        </h3>
        <div className="gen-tabs badge-modes">
          <button className={badgeMode === 'normal' ? 'active' : ''} onClick={() => setBadgeMode('normal')}>
            Normal{' '}
            <small>
              {p.badges}/{p.gyms.length}
            </small>
          </button>
          <button
            className={`hard ${badgeMode === 'hard' ? 'active' : ''}`}
            onClick={() => setBadgeMode('hard')}
          >
            <HardIcon /> Hard{' '}
            <small>
              {p.hardBadges}/{p.gyms.length}
            </small>
          </button>
          <button
            className={`extreme ${badgeMode === 'extreme' ? 'active' : ''}`}
            onClick={() => setBadgeMode('extreme')}
          >
            <ExtremeIcon /> Extrême{' '}
            <small>
              {p.extremeBadges}/{p.gyms.length}
            </small>
          </button>
        </div>
        <div className="badge-regions">
          {REGION_NAMES.map((region) => {
            const gyms = p.gyms.filter((g) => g.region === region);
            const done = (g: { index: number; beaten: boolean }) =>
              badgeMode === 'extreme'
                ? p.extremeBadges > g.index
                : badgeMode === 'hard'
                  ? p.hardBadges > g.index
                  : g.beaten;
            const league = gyms.filter((g) => g.isLeague);
            const leagueDone = league.length > 0 && league.every(done);
            return (
              <div key={region} className="badge-region">
                <span className={`region-name ${leagueDone ? 'done' : ''}`}>
                  {region} {leagueDone && '👑'}
                </span>
                <div className="badge-row">
                  {gyms
                    .filter((g) => !g.isLeague)
                    .map((g) => (
                      <img
                        key={g.index}
                        className={`badge-img ${done(g) ? 'won' : ''} ${badgeMode === 'hard' ? 'hard' : ''} ${badgeMode === 'extreme' ? 'extreme' : ''} ${g.badgeSprite ? '' : 'round'}`}
                        src={g.badgeSprite ? badgeUrl(g.badgeSprite) : typeIconUrl(g.type)}
                        style={{ '--tc': TYPE_BY_SLUG[g.type].color } as CSSProperties}
                        title={`${g.badge} — ${g.leader}`}
                        alt=""
                      />
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ---------- Pokédex & rarities ---------- */}
      <div className="profile-columns">
        <section className="profile-card">
          <h3>Pokédex par région</h3>
          {data.dexByRegion.map((r) => (
            <Bar
              key={r.region}
              label={r.region}
              value={r.caught}
              total={r.total}
              color="linear-gradient(90deg, #e3350d, #f5c518)"
            />
          ))}
        </section>
        <section className="profile-card">
          <h3>Raretés obtenues</h3>
          {[...RARITIES].reverse().map((r) => (
            <Bar
              key={r}
              label={RARITY_LABEL[r]}
              value={data.rarities[r].caught}
              total={data.rarities[r].total}
              color={RARITY_COLOR[r]}
            />
          ))}
        </section>
      </div>

      {editable ? <AchievementsPanel /> : <AchievementsSummary unlocked={data.achievements.unlocked} />}

      {/* ---------- Ranks ---------- */}
      <section className="profile-card">
        <h3>Classements</h3>
        <div className="rank-chips">
          {Object.entries(data.ranks).map(([b, r]) => (
            <span key={b} className={`rank-chip ${r && r.rank <= 3 ? `top-${r.rank}` : ''}`}>
              <ItemIcon slug={LEADERBOARDS[b as LeaderboardId].icon} size={22} />
              {LEADERBOARDS[b as LeaderboardId].label}
              <b>{r ? `#${r.rank}` : '—'}</b>
            </span>
          ))}
        </div>
      </section>

      {picker && (
        <PokemonPicker
          title={picker.kind === 'partner' ? 'Choisis ton partenaire' : 'Ajouter à la vitrine'}
          talents={picker.kind === 'partner'}
          exclude={picker.kind === 'showcase' ? ids.filter((_, i) => i !== picker.slot) : []}
          onClose={() => setPicker(null)}
          onPick={(m) => {
            if (picker.kind === 'partner') {
              void save(
                '/api/profile/me',
                { partnerInstanceId: m.id },
                `${getSpecies(m.speciesId).name} est ton partenaire !`,
              );
            } else {
              const next = [...ids];
              next[picker.slot] = m.id;
              void saveShowcase(next.filter(Boolean), `${getSpecies(m.speciesId).name} rejoint ta vitrine !`);
            }
            setPicker(null);
          }}
        />
      )}
    </div>
  );
}
