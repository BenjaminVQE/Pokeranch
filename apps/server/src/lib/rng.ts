import { randomInt } from 'node:crypto';

/** Cryptographically secure uniform float in [0, 1). Used for all gacha draws. */
export function cryptoRandom(): number {
  return randomInt(0, 2 ** 32) / 2 ** 32;
}
