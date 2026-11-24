import { z } from 'zod';

/** Pop-up announcements an admin shows to every player (stored in the live settings, no release needed) */
export const ANNOUNCEMENT_KINDS = {
  info: { label: 'Information', icon: '📣' },
  event: { label: 'Événement', icon: '🎉' },
  warning: { label: 'Avertissement', icon: '⚠️' },
  maintenance: { label: 'Maintenance', icon: '🔧' },
} as const;
export type AnnouncementKind = keyof typeof ANNOUNCEMENT_KINDS;
const KINDS = Object.keys(ANNOUNCEMENT_KINDS) as [AnnouncementKind, ...AnnouncementKind[]];

export const ANNOUNCEMENT_LIMITS = { title: 80, body: 1500, max: 30 } as const;

export interface Announcement {
  id: string;
  title: string;
  body: string;
  kind: AnnouncementKind;
  active: boolean;
  /** ISO date after which the pop-up is no longer shown (null = until an admin switches it off) */
  expiresAt: string | null;
  createdAt: string;
  /** Raised by « Réafficher » so that players who already closed it see it again */
  rev: number;
}

export const announcementInputSchema = z.object({
  title: z.string().trim().min(1).max(ANNOUNCEMENT_LIMITS.title),
  body: z.string().trim().min(1).max(ANNOUNCEMENT_LIMITS.body),
  kind: z.enum(KINDS).default('info'),
  active: z.boolean().default(true),
  expiresAt: z.string().datetime().nullable().default(null),
});
export const announcementPatchSchema = announcementInputSchema
  .partial()
  .extend({ republish: z.boolean().optional() });

/** Is this announcement shown to players right now? */
export function announcementLive(a: Announcement, now = Date.now()): boolean {
  return a.active && (!a.expiresAt || Date.parse(a.expiresAt) > now);
}
