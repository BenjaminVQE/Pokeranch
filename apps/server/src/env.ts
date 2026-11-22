import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3100),
  PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  SESSION_SECRET: z.string().min(32),
  DATABASE_URL: z.string(),
  REDIS_URL: z.string().default('redis://localhost:6380'),
  DISCORD_CLIENT_ID: z.string().default(''),
  DISCORD_CLIENT_SECRET: z.string().default(''),
  DISCORD_GUILD_ID: z.string().default(''),
  DISCORD_WEBHOOK_URL: z.string().default(''),
  /** Outgoing e-mail (password recovery). Empty host = no SMTP: the mail is only written to the log (never in production) */
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_SECURE: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  MAIL_FROM: z.string().default('PokéRanch <no-reply@localhost>'),
  /** Who can open the admin page: comma-separated user ids, Discord / `google:` / `dev:` ids or e-mail addresses */
  ADMIN_IDS: z.string().default(''),
  /** A new World city starts empty and the player is guided through building it (off in the tests, which expect the starting buildings) */
  WORLD_GUIDED_START: z
    .string()
    .default('true')
    .transform((v) => v !== 'false'),
  /** One session per account: signing in somewhere signs the player out of every other place (off in the tests, which log in many times) */
  SINGLE_SESSION: z
    .string()
    .default('true')
    .transform((v) => v !== 'false'),
  /** One window of the game at a time per account: a second one is told to take over (off in the tests) */
  SINGLE_WINDOW: z
    .string()
    .default('true')
    .transform((v) => v !== 'false'),
  GOOGLE_CLIENT_ID: z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
  DEV_LOGIN: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
});

export const env = schema.parse(process.env);

if (env.NODE_ENV === 'production' && env.DEV_LOGIN) {
  throw new Error('DEV_LOGIN must never be enabled in production');
}
