import { BadRequestException, Injectable } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { concatMap, defer, map, tap } from 'rxjs';
import { Attempt } from '../session.types';
import { Store } from '../store';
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
  constructor(private readonly store: Store) {}

  authorizationUrl(attempt: Attempt, userId: string): string {
    attempt.client = this.store.get('staybook-client:' + userId);
    const query = new URLSearchParams({
      ...pkce(attempt),
      client_id: attempt.client || registrationId,
      ext_agent_host_id: this.store.hostId(),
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
      map(({ payload }) => {
        const subject = required(payload.sub);
        if (payload.nonce !== attempt.nonce) throw new BadRequestException();
        if (attempt.client && subject !== this.store.get('subject:' + client))
          throw new BadRequestException();
        return subject;
      }),
      tap((subject) => {
        this.store.put('staybook-client:' + userId, client);
        this.store.put('subject:' + client, subject);
      }),
    );
  }
}
