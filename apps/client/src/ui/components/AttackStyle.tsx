import { attackStyle } from '@pokeranch/shared';

const LABEL = {
  physical: 'Attaque surtout avec des coups physiques',
  special: 'Attaque surtout avec des coups spéciaux',
  mixed: 'Attaque aussi bien en physique qu’en spécial',
} as const;

/**
 * How the Pokémon hits, in the corner of its card (the move-category badges of the games): physical, special, or both when
 * the two are about as good. It tells at a glance which stat of the Pokémon matters.
 */
export function AttackStyleIcon({ speciesId }: { speciesId: number }) {
  const style = attackStyle(speciesId);
  return (
    <span className={`attack-style ${style}`} title={LABEL[style]}>
      {style !== 'special' && <img src="/assets/ui/move-physical.png" alt="Physique" draggable={false} />}
      {style !== 'physical' && <img src="/assets/ui/move-special.png" alt="Spécial" draggable={false} />}
    </span>
  );
}
