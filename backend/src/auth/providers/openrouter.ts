import { map, Observable } from 'rxjs';
import { z } from 'zod';
import { openRouterModel } from '../../config';
import type { Attempt, OpenRouterConnection } from '../session.types';
import { randomToken } from '../tokens';
import { pkce, requestJson$ } from './authorization';

export function openRouterUrl(attempt: Attempt) {
  const query = new URLSearchParams({
    ...pkce(attempt),
    callback_url: attempt.redirect,
    expiration: '1-hour',
    limit: '1.00',
  });
  return 'https://openrouter.ai/auth?' + query;
}

export function exchangeOpenRouterCode$(
  attempt: Attempt,
  code: string,
): Observable<OpenRouterConnection> {
  return requestJson$('https://openrouter.ai/api/v1/auth/keys', z.object({ key: z.string().min(1) }), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: attempt.verifier, code_challenge_method: 'S256' }),
  }).pipe(
    map(({ key }) => ({ id: randomToken(), provider: 'openrouter', key, model: openRouterModel })),
  );
}
