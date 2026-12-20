import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { concatMap, defer } from 'rxjs';
import { Attempt } from '../session.types';
import { ACCOUNT_STORE } from '../store-token';
import type { PostgresStore } from '../postgres-store';
import { pkce, required } from './authorization';
import {
  chatGptIssuer,
  chatGptResource,
  discovery$,
  registrationId,
  usageScope,
} from './chatgpt-protocol';

@Injectable()
export class ChatGptRegistrationService {
  constructor(@Inject(ACCOUNT_STORE) private readonly store: PostgresStore) {}

  async authorizationUrl(attempt: Attempt, userId: string): Promise<string> {
    attempt.client = await this.store.get('staybook-client:' + userId);
    const query = new URLSearchParams({
      ...pkce(attempt),
      client_id: attempt.client || registrationId,
      ext_agent_host_id: await this.store.hostId(),
      nonce: attempt.nonce,
      response_type: 'code',
      redirect_uri: attempt.redirect,
      resource: chatGptResource,
      scope: 'openid profile email offline_access resource.invoke ' + usageScope,
    });
    if (!attempt.client) query.set('agent_name_hint', 'Staybook');
    return chatGptIssuer + '/api/accounts/authorize?' + query;
  }

  verify$(userId: string, client: string, attempt: Attempt, idToken: string) {
    return discovery$().pipe(
      concatMap((config) =>
        defer(() =>
          jwtVerify(idToken, createRemoteJWKSet(new URL(config.jwks_uri)), {
            issuer: chatGptIssuer,
            audience: client,
            algorithms: ['RS256'],
            requiredClaims: ['sub', 'exp', 'iat'],
          }),
        ),
      ),
      concatMap(async ({ payload }) => {
        const subject = required(payload.sub);
        if (payload.nonce !== attempt.nonce) throw new BadRequestException();
        if (attempt.client && subject !== await this.store.get('subject:' + client))
          throw new BadRequestException();
        return subject;
      }),
      concatMap(async (subject) => {
        await this.store.put('staybook-client:' + userId, client);
        await this.store.put('subject:' + client, subject);
        return subject;
      }),
    );
  }
}
