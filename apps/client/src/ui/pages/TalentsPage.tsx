import { useMemo, useState } from 'react';
import {
  RARITY_COLOR,
  RARITY_LABEL,
  RARITY_ORDER,
  SPECIES,
  TALENT_BONUS,
  TYPES,
  getSpecies,
  talentOf,
} from '@pokeranch/shared';
import { usePokedex } from '../../api/hooks';
import { PokeSprite } from '../components/common';

/** Themes to filter on when the player does not know a talent by its name: what it does */
const THEMES: { id: string; label: string; test: RegExp }[] = [
  { id: 'attack', label: 'Attaque', test: /attaque|dégâts|première attaque/i },
  { id: 'defense', label: 'Défense', test: /défense|subi|adverse −|réduit|survit/i },
  { id: 'heal', label: 'Soins', test: /récupère|soigne|PV à chaque tour/i },
  { id: 'immune', label: 'Immunité', test: /immunité/i },
  { id: 'crit', label: 'Critiques', test: /critique/i },
  { id: 'speed', label: 'Vitesse', test: /vitesse/i },
  { id: 'xp', label: 'XP', test: /d’xp|xp/i },
  { id: 'loot', label: 'Récompenses', test: /pokédollars|poké ball|baie|₽|butin/i },
  { id: 'weather', label: 'Météo', test: /météo|soleil|pluie|tempête de sable|grêle/i },
];
const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/**
 * The list of talents. A talent is only shown once the player has caught a Pokémon that has it: the others
 * stay as « ??? » cards, so the player knows there is more to find without knowing what or where.
 */
export function TalentsPage() {
  const { data: dex } = usePokedex();
  const [q, setQ] = useState('');
  const [theme, setTheme] = useState('');
  const [type, setType] = useState('');
  const caught = useMemo(
    () => new Set((dex?.entries ?? []).filter((e) => e.caught).map((e) => e.speciesId)),
    [dex],
  );

  const talents = useMemo(() => {
    const by = new Map<string, number[]>();
    for (const s of SPECIES) by.set(s.ability, [...(by.get(s.ability) ?? []), s.id]);
    return [...by.entries()].map(([ability, ids]) => {
      // The Pokémon you have, the rarest first
      const rank = (id: number) => RARITY_ORDER.indexOf(getSpecies(id).rarity);
      const mine = ids.filter((id) => caught.has(id)).sort((a, b) => rank(b) - rank(a) || a - b);
      return { ability, ids, mine, info: talentOf(ids[0]!) };
    });
  }, [caught]);

  const found = talents.filter((t) => t.mine.length > 0);
  const hidden = talents.length - found.length;
  const term = plain(q.trim());
  const themeTest = THEMES.find((t) => t.id === theme)?.test;
  const filtering = Boolean(term || theme || type);
  const shown = found
    // Searches the name, the effect, and the names of the Pokémon you caught that have it (so you can look a talent up
    // from a Pokémon you know)
    .filter(
      (t) =>
        !term ||
        plain(t.info.name).includes(term) ||
        plain(t.info.description).includes(term) ||
        t.mine.some((id) => plain(getSpecies(id).name).includes(term)),
    )
    .filter((t) => !themeTest || themeTest.test(t.info.description))
    .filter((t) => !type || plain(t.info.description).includes(plain(type)))
    .sort((a, b) => a.info.name.localeCompare(b.info.name, 'fr'));

  if (!dex) return <div className="loading">Chargement…</div>;
  return (
    <div className="page talents-page">
      <header className="talents-head">
        <div>
          <small>Pokémon</small>
          <h2>Talents</h2>
          <p>
            Le talent du Pokémon que tu choisis comme partenaire profite à toute ton équipe. Capture des
            Pokémon pour découvrir de nouveaux talents.
          </p>
        </div>
        <div className="talents-count">
          <b>{found.length}</b> / {talents.length}
          <small>découverts</small>
        </div>
      </header>
      <p className="hint">
        Un Pokémon Fabuleux a un talent ×{String(TALENT_BONUS.rarityScale.mythical).replace('.', ',')} plus
        fort, un Légendaire ×{TALENT_BONUS.rarityScale.legendary}, et chaque étoile ajoute +
        {Math.round(TALENT_BONUS.starScale * 100)} %.
      </p>
      <div className="toolbar">
        <input
          placeholder="Chercher un talent, un effet (XP, soins…) ou un Pokémon que tu as capturé"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Tous types</option>
          {TYPES.map((t) => (
            <option key={t.slug} value={t.name}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      <div className="rarity-chips talent-themes">
        <button className={`chip ${theme === '' ? 'active' : ''}`} onClick={() => setTheme('')}>
          Tous les effets
        </button>
        {THEMES.map((t) => (
          <button
            key={t.id}
            className={`chip ${theme === t.id ? 'active' : ''}`}
            onClick={() => setTheme(theme === t.id ? '' : t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="talent-grid">
        {shown.map((t) => (
          <article key={t.ability} className="talent-card">
            <h3>{t.info.name}</h3>
            <p>{t.info.description}</p>
            <div className="talent-mons">
              {t.mine.slice(0, 8).map((id) => {
                const s = getSpecies(id);
                return (
                  <span
                    key={id}
                    title={`${s.name} · ${RARITY_LABEL[s.rarity]}`}
                    style={{ borderColor: RARITY_COLOR[s.rarity] }}
                  >
                    <PokeSprite id={id} size={36} />
                  </span>
                );
              })}
              {t.mine.length > 8 && <small>+{t.mine.length - 8}</small>}
            </div>
            <small className="talent-owned">
              {t.mine.length} Pokémon capturé{t.mine.length > 1 ? 's' : ''} sur {t.ids.length}
              {t.mine.length < t.ids.length ? ' · d’autres à trouver' : ' · tous trouvés ✔'}
            </small>
          </article>
        ))}
        {!filtering &&
          Array.from({ length: Math.min(hidden, 5) }, (_, i) => (
            <article key={`h${i}`} className="talent-card hidden">
              <h3>? ? ?</h3>
              <p>Talent inconnu. Un Pokémon que tu n’as pas encore capturé le possède…</p>
              <div className="talent-mons">
                <span>?</span>
              </div>
            </article>
          ))}
        {!filtering && hidden > 5 && (
          <article className="talent-card hidden">
            <h3>+ {hidden - 5}</h3>
            <p>autres talents à découvrir… Chaque nouveau Pokémon capturé peut en révéler un.</p>
          </article>
        )}
        {filtering && shown.length === 0 && <p className="hint">Aucun talent découvert ne correspond.</p>}
      </div>
    </div>
  );
}
