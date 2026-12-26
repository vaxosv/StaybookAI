import { z } from 'zod';

export const emailInput = z.string().trim().toLowerCase().max(254).pipe(z.email());
