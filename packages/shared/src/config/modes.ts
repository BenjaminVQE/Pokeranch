/**
 * The modes of the game an admin can switch off (when there is a bug on one of them) without a release. A switched-off
 * mode refuses what changes the game (fights, orders, purchases…) and shows « en maintenance » instead of its page.
 * Admins can still use it, to test the fix.
 */
export const GAME_MODES = [
  { id: 'grass', label: 'Hautes herbes', tab: 'grass' },
  // The three difficulties of the Arenas can be switched off one by one (they are not tabs of their own: the page stays open)
  { id: 'gyms', label: 'Arènes : Normal', tab: 'gyms-normal' },
  { id: 'gyms-hard', label: 'Arènes : Hard', tab: 'gyms-hard' },
  { id: 'gyms-extreme', label: 'Arènes : Extrême', tab: 'gyms-extreme' },
  { id: 'tower', label: 'Tour de Combat', tab: 'tower' },
  { id: 'raid', label: 'Raid', tab: 'raid' },
  { id: 'arena', label: 'Arène PvP', tab: 'arena' },
  { id: 'world', label: 'Monde', tab: 'world' },
  { id: 'mine', label: 'Mine', tab: 'mine' },
  { id: 'guild', label: 'Guilde', tab: 'guild' },
] as const;
export type GameModeId = (typeof GAME_MODES)[number]['id'];
export const GAME_MODE_BY_TAB = Object.fromEntries(GAME_MODES.map((m) => [m.tab, m.id])) as Record<
  string,
  GameModeId
>;
