import { EventEmitter } from 'node:events';

export type Announcement =
  | { kind: 'shiny'; userId: string; speciesId: number }
  | { kind: 'legendary'; userId: string; speciesId: number; shiny: boolean; rarity: 'legendary' | 'mythical' }
  | { kind: 'weekly'; userId: string; rank: number }
  | { kind: 'gym'; userId: string; gymIndex: number }
  | { kind: 'tower'; userId: string; floor: number }
  | { kind: 'fusion'; userId: string; speciesId: number; stars: number; shiny: boolean }
  | { kind: 'charm'; userId: string }
  | { kind: 'achievement'; userId: string; achievementId: string };

export interface Progress {
  userId: string;
  /** Points to add to the weekly leaderboard */
  weeklyPoints: number;
  /** Species newly registered in the Pokédex by this action */
  newSpecies: number[];
}

/** In-process bus. Emitted only AFTER the transaction committed. */
export const gameEvents = new EventEmitter<{ announce: [Announcement]; progress: [Progress] }>();
