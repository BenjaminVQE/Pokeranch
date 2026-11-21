import nodemailer from 'nodemailer';
import { env } from '../env';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Tests read what would have been sent here */
export const outbox: Mail[] = [];

const transport = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : null;

/**
 * Sends a mail. Without SMTP it is only printed (development) or kept in `outbox` (tests); in production an
 * unconfigured server logs an error instead, and never prints the content (it holds a recovery link).
 */
export async function sendMail(mail: Mail) {
  if (env.NODE_ENV === 'test') {
    outbox.push(mail);
    return;
  }
  if (!transport) {
    if (env.NODE_ENV === 'production') console.error('[mail] SMTP_HOST is not set: mail not sent');
    else console.log(`[mail] to ${mail.to}: ${mail.subject}\n${mail.text}`);
    return;
  }
  await transport.sendMail({ from: env.MAIL_FROM, ...mail });
}
