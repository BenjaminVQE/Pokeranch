/**
 * The cinematics of Professor Chen, shown once per account when the player reaches the moment they are about:
 *  - fusion: the first time the player has three identical Pokémon (same species, same stars) to fuse;
 *  - awakening: the first time a Pokémon is at the maximum level with enough stars to awaken;
 *  - arena: the PvP Arena, once every Arena of the Normal mode is beaten.
 * (The first cinematic, the introduction before the account exists, is not one of these.)
 */
export const CINEMATIC_IDS = ['fusion', 'awakening', 'arena'] as const;
export type CinematicId = (typeof CINEMATIC_IDS)[number];
