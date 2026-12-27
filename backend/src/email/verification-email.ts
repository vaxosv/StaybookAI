import { createHash, randomBytes } from 'node:crypto';

export type EmailMessage = { to: string; subject: string; html: string; text: string };

export const createVerificationToken = () => randomBytes(32).toString('base64url');
export const hashVerificationToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function verificationEmail(origin: string, to: string, token: string): EmailMessage {
  const link = `${origin}/verify-email?token=${encodeURIComponent(token)}`;
  const text = `Verify your email address for Staybook:\n\n${link}\n\nThis link expires in 24 hours. If you did not request this, you can ignore this email.`;
  const html = `<p>Verify your email address for Staybook:</p><p><a href="${link}">Verify email</a></p><p>This link expires in 24 hours. If you did not request this, you can ignore this email.</p>`;
  return { to, subject: 'Verify your Staybook email', html, text };
}
