import { TYPE_BY_SLUG, TYPE_SLUGS, type SpeciesData, type TypeSlug } from '@pokeranch/shared';
import type { CSSProperties } from 'react';
import { typeIconUrl } from '../../lib/assets';

/** At most two types: a Pokémon has two at the most, and two chosen types find the double-type ones */
export const MAX_TYPE_FILTER = 2;

/** Has the Pokémon every type that is chosen? (none chosen: all of them) */
export const hasTypes = (pokemonTypes: TypeSlug[], chosen: TypeSlug[]) =>
  chosen.every((t) => pokemonTypes.includes(t));

/** The same test on a species */
export const speciesHasTypes = (s: Pick<SpeciesData, 'types'>, chosen: TypeSlug[]) =>
  hasTypes(s.types, chosen);

/**
 * The type filter as a row of buttons with the type icons (the look of the Pokédex), shared by the Pokédex and by every Pokémon picker.
 * One type finds every Pokémon that has it; two types find the ones that have both (a double type). A third one pushes out the oldest.
 * `light`: for the white windows (team, Raid…), the Pokédex being on a dark page.
 */
export function TypeFilter({
  value,
  onChange,
  light = false,
}: {
  value: TypeSlug[];
  onChange: (next: TypeSlug[]) => void;
  light?: boolean;
}) {
  const toggle = (t: TypeSlug) =>
    onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t].slice(-MAX_TYPE_FILTER));
  return (
    <div className={`dex-types ${light ? 'light' : ''}`} role="group" aria-label="Filtrer par type">
      {TYPE_SLUGS.map((t) => (
        <button
          key={t}
          type="button"
          className={`dex-type ${value.includes(t) ? 'on' : ''}`}
          style={{ '--tc': TYPE_BY_SLUG[t].color } as CSSProperties}
          aria-pressed={value.includes(t)}
          title={
            value.length >= MAX_TYPE_FILTER && !value.includes(t)
              ? 'Remplace le plus ancien des 2 types choisis'
              : undefined
          }
          onClick={() => toggle(t)}
        >
          <img src={typeIconUrl(t)} alt="" />
          {TYPE_BY_SLUG[t].name}
        </button>
      ))}
      {value.length === 1 && (
        <small className="dex-types-hint">Choisis un 2ᵉ type pour les Pokémon double type</small>
      )}
      {value.length === MAX_TYPE_FILTER && (
        <small className="dex-types-hint">
          Double type : {TYPE_BY_SLUG[value[0]!].name} + {TYPE_BY_SLUG[value[1]!].name}
        </small>
      )}
    </div>
  );
}
