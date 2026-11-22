import { describe, expect, it } from 'vitest';
import { PATCH_NOTES } from '../src';

describe('patch notes', () => {
  it('have unique ids, newest first, and something to say', () => {
    const ids = PATCH_NOTES.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort().reverse()).toEqual(ids);
    for (const n of PATCH_NOTES) expect(n.items.length).toBeGreaterThan(0);
  });
});
