import { describe, expect, it } from 'vitest';
import { SPECIES, attackStyle } from '../src';

describe('attackStyle (physical / special at a glance)', () => {
  it('follows the best attack of the species', () => {
    expect(attackStyle(491)).toBe('special'); // Darkrai: Vibrobscur, Mégaphone
    expect(attackStyle(6)).toBe('special'); // Dracaufeu: Lance-Flammes, Lame d'Air
    expect(attackStyle(150)).toBe('special'); // Mewtwo
    expect(attackStyle(151)).toBe('mixed'); // Mew: 100 / 100, Psyko and Plaquage
    expect(attackStyle(384)).toBe('physical'); // Rayquaza: Griffe Draco, Rapace
  });

  it('gives an answer for every species, and both styles exist', () => {
    const styles = new Set(SPECIES.map((s) => attackStyle(s.id)));
    expect(styles.has('physical')).toBe(true);
    expect(styles.has('special')).toBe(true);
    for (const s of SPECIES) expect(['physical', 'special', 'mixed']).toContain(attackStyle(s.id));
  });
});
