import { describe, expect, it } from 'vitest';
import { RAID, WEEKLY, weeklyPointsTable } from '../src';

describe('weekly ranking: how the points are earned (shown in the ranking info)', () => {
  const table = weeklyPointsTable();
  const rows = table.flatMap((s) => s.rows);

  it('lists every source of points with the real values', () => {
    const pts = (label: string) => rows.find((r) => r.label === label)?.pts;
    expect(pts('Légendaire')).toBe(`+${WEEKLY.pointsPerPull.legendary}`);
    expect(pts('Arène')).toBe(`+${WEEKLY.pointsPerWin.gym}`);
    expect(pts('Tour de Combat')).toBe(`+${WEEKLY.pointsPerWin.tower}`);
    expect(pts('Fusion réussie')).toBe(`+${WEEKLY.pointsPerFusion}`);
    expect(pts('Éveil : rang 5 atteint')).toBe(`+${WEEKLY.pointsPerAwakening[4]}`);
    expect(table.map((s) => s.title.split(' (')[0])).toEqual([
      'Ouvrir des Balls',
      'Fusion et éveil',
      'Combats',
      'Monde',
      'Raid',
    ]);
  });

  it('has one line per rank of awakening and per Raid tier', () => {
    expect(rows.filter((r) => r.label.startsWith('Éveil')).length).toBe(WEEKLY.pointsPerAwakening.length);
    expect(table.find((s) => s.title.startsWith('Raid'))!.rows.length).toBe(RAID.tiers.length);
  });

  it('never shows a broken value', () => {
    for (const r of rows) expect(r.pts).not.toMatch(/NaN|undefined/);
  });
});
