/**
 * The auto mode of the tall grass runs in one window. The other windows of the game (same browser) hear about it here, so
 * that the player cannot start playing in a second window while the auto mode runs in the first one.
 */
export interface RemoteAuto {
  zoneName: string;
  fights: number;
  wins: number;
  pokedollars: number;
}
export type AutoMsg =
  | { type: 'state'; from: string; state: RemoteAuto | null }
  | { type: 'hello'; from: string }
  | { type: 'stop'; from: string };

export const TAB_ID = Math.random().toString(36).slice(2);
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pokeranch-auto') : null;

export const postAuto = (m: AutoMsg) => channel?.postMessage(m);
export function listenAuto(fn: (m: AutoMsg) => void) {
  const h = (e: MessageEvent<AutoMsg>) => {
    if (e.data.from !== TAB_ID) fn(e.data);
  };
  channel?.addEventListener('message', h);
  return () => channel?.removeEventListener('message', h);
}
