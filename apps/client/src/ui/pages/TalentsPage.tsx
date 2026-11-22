import { useMemo, useState } from 'react';
import { RARITY_COLOR, RARITY_LABEL, SPECIES, TALENT_BONUS, getSpecies, talentOf } from '@pokeranch/shared';
import { usePokedex } from '../../api/hooks';
import { PokeSprite } from '../components/common';

/**
 * The list of passives (talents). A passive is only shown once the player has caught a Pokémon that has it: the others
 * stay as « ??? » cards, so the player knows there is more to find without knowing what or where.
 */
export function TalentsPage() {
  const { data: dex } = usePokedex();
  const [q, setQ] = useState('');
  const caught = useMemo(
    () => new Set((dex?.entries ?? []).filter((e) => e.caught).map((e) => e.speciesId)),
    [dex],
  );

  const talents = useMemo(() => {
    const by = new Map<string, number[]>();
    for (const s of SPECIES) by.set(s.ability, [...(by.get(s.ability) ?? []), s.id]);
    return [...by.entries()].map(([ability, ids]) => {
      const mine = ids.filter((id) => caught.has(id));
      return { ability, ids, mine, info: talentOf(ids[0]!) };
    });
  }, [caught]);

  const found = talents.filter((t) => t.mine.length > 0);
  const hidden = talents.length - found.length;
  const term = q.trim().toLowerCase();
  const shown = found
    .filter(
      (t) =>
        !term || t.info.name.toLowerCase().includes(term) || t.info.description.toLowerCase().includes(term),
    )
    .sort((a, b) => a.info.name.localeCompare(b.info.name, 'fr'));

  if (!dex) return <div className="loading">Chargement…</div>;
  return (
    <div className="page talents-page">
      <header className="talents-head">
        <div>
          <small>Pokémon</small>
          <h2>Passifs</h2>
          <p>
            Le talent du Pokémon que tu choisis comme partenaire profite à toute ton équipe. Capture des
            Pokémon pour découvrir de nouveaux passifs.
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
        <input placeholder="Chercher un passif…" value={q} onChange={(e) => setQ(e.target.value)} />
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
        {!term &&
          Array.from({ length: Math.min(hidden, 5) }, (_, i) => (
            <article key={`h${i}`} className="talent-card hidden">
              <h3>? ? ?</h3>
              <p>Passif inconnu. Un Pokémon que tu n’as pas encore capturé le possède…</p>
              <div className="talent-mons">
                <span>?</span>
              </div>
            </article>
          ))}
        {!term && hidden > 5 && (
          <article className="talent-card hidden">
            <h3>+ {hidden - 5}</h3>
            <p>autres passifs à découvrir… Chaque nouveau Pokémon capturé peut en révéler un.</p>
          </article>
        )}
        {term && shown.length === 0 && <p className="hint">Aucun passif découvert ne correspond.</p>}
      </div>
    </div>
  );
}
