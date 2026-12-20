import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { defer, map, Observable } from 'rxjs';
import { ZodType } from 'zod';
import { httpRequest$ } from '../../common/reactive/http-request';
import { Attempt } from '../session.types';
import { sha256 } from '../tokens';

export function pkce(attempt: Attempt) {
  return {
    state: attempt.state,
    code_challenge_method: 'S256',
    code_challenge: sha256(attempt.verifier).digest('base64url'),
  };
}

export function requestJson$<T>(url: string, schema: ZodType<T>, init: RequestInit = {}): Observable<T> {
  return httpRequest$(url, {
    ...init,
    signal: init.signal ?? undefined,
    read: (response) => {
      if (!response.ok) throw new BadGatewayException('Authorization request failed.');
      return defer(() => response.json());
    },
  }).pipe(
    map((data) => {
      const parsed = schema.safeParse(data);
      if (!parsed.success) throw new BadGatewayException('Invalid authorization response.');
      return parsed.data;
    }),
  );
}

export function required(value: unknown): string {
  if (typeof value !== 'string' || !value) throw new BadRequestException('Incomplete authorization.');
  return value;
}
