import { describe, expect, it } from 'vitest';
import { RAID, WEEKLY, fusionPoints, weeklyPointsTable } from '../src';

describe('weekly ranking: how the points are earned (shown in the ranking info)', () => {
  const table = weeklyPointsTable();
  const rows = table.flatMap((s) => s.rows);

  it('lists every source of points with the real values', () => {
    const pts = (label: string) => rows.find((r) => r.label === label)?.pts;
    expect(pts('Légendaire')).toBe(`+${WEEKLY.pointsPerPull.legendary}`);
    expect(pts('Arène')).toBe(`+${WEEKLY.pointsPerWin.gym}`);
    expect(pts('Tour de Combat')).toBe(`+${WEEKLY.pointsPerWin.tower}`);
    // (the thousands are separated by a space in the table: compare the digits)
    const digits = (t?: string) => t?.replace(/\D/g, '');
    expect(digits(pts('Fusion vers 2 ★'))).toBe(String(WEEKLY.pointsPerFusion[0]));
    expect(digits(pts('Fusion vers 6 ★'))).toBe(String(WEEKLY.pointsPerFusion[4]));
    expect(pts('Éveil : rang 5 atteint')).toBe(`+${WEEKLY.pointsPerAwakening[4]}`);
    expect(table.map((s) => s.title.split(' (')[0])).toEqual([
      'Ouvrir des Balls',
      'Fusion et éveil',
      'Combats',
      'Monde',
      'Raid',
    ]);
  });

  it('pays more with every star of the fusion, and has one line per star from 2 to 6', () => {
    const p = WEEKLY.pointsPerFusion;
    expect(p).toHaveLength(5);
    for (let i = 1; i < p.length; i++) expect(p[i]!).toBeGreaterThan(p[i - 1]!);
    expect(rows.filter((r) => r.label.startsWith('Fusion vers')).length).toBe(5);
    expect(fusionPoints(2)).toBe(p[0]);
    expect(fusionPoints(6)).toBe(p[4]);
  });

  it('has one line per rank of awakening and per Raid tier', () => {
    expect(rows.filter((r) => r.label.startsWith('Éveil')).length).toBe(WEEKLY.pointsPerAwakening.length);
    expect(table.find((s) => s.title.startsWith('Raid'))!.rows.length).toBe(RAID.tiers.length);
  });

  it('never shows a broken value', () => {
    for (const r of rows) expect(r.pts).not.toMatch(/NaN|undefined/);
  });
});
