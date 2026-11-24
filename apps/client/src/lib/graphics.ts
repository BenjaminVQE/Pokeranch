const KEY = 'pokeranch:antialias';

/** Smoothing of the Pokémon sprites in the battle / animation scenes (on by default, a device setting) */
export function getAntialias(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function setAntialias(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
}
