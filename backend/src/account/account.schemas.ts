import { z } from 'zod';

export const emailInput = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const saveEmail = z.strictObject({ email: emailInput });
export const verifyEmail = z.strictObject({ token: z.string().min(1).max(256) });
