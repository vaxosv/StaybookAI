import { Injectable, BadRequestException } from '@nestjs/common';
import { catchError, concatMap, defer, map, Observable, of, tap } from 'rxjs';
import { httpRequest$ } from '../../common/reactive/http-request';
import type { Attempt, ChatGptConnection } from '../session.types';
import { randomToken } from '../tokens';
import { required } from './authorization';
import { ChatGptRegistrationService } from './chatgpt-registration.service';
import {
  chatGptIssuer,
  ChatGptToken,
  discovery$,
  exchangeToken$,
  listModels$,
  registrationId,
  usageScope,
} from './chatgpt-protocol';

@Injectable()
export class ChatGptAuthService {
  constructor(private readonly registration: ChatGptRegistrationService) {}

  authorizationUrl(attempt: Attempt, userId: string): Promise<string> {
    return this.registration.authorizationUrl(attempt, userId);
  }

  exchangeCode$(
    userId: string,
    attempt: Attempt,
    code: string,
    issued: unknown,
  ): Observable<ChatGptConnection> {
    return defer(() => {
      const client = this.clientId(attempt, issued);
      return exchangeToken$({
        grant_type: 'authorization_code',
        client_id: client,
        redirect_uri: attempt.redirect,
        code_verifier: attempt.verifier,
        code,
      }).pipe(
        concatMap((token) =>
          this.registration
            .verify$(userId, client, attempt, required(token.id_token))
            .pipe(map(() => token)),
        ),
        tap((token) => this.requirePlanScope(token)),
        concatMap((token) => this.createConnection$(client, token)),
      );
    });
  }

  renew$(connection: ChatGptConnection, signal?: AbortSignal): Observable<void> {
    return defer(() => {
      if (connection.expires > Date.now() + 60_000) return of(undefined);
      return exchangeToken$(
        {
          grant_type: 'refresh_token',
          client_id: required(connection.client),
          refresh_token: required(connection.refresh),
        },
        signal,
      ).pipe(
        tap((token) => {
          if (token.scope) this.requirePlanScope(token);
          connection.key = token.access_token;
          connection.refresh = token.refresh_token || connection.refresh;
          connection.expires = Date.now() + token.expires_in * 1000;
        }),
        map(() => undefined),
      );
    }).pipe(
      catchError(() => {
        throw new BadRequestException('Reconnect your ChatGPT account.');
      }),
    );
  }

  revoke$(connection: ChatGptConnection): Observable<void> {
    return defer(() => {
      if (!connection.refresh) return of(undefined);
      const body = new URLSearchParams({
        token: connection.refresh,
        token_type_hint: 'refresh_token',
        client_id: connection.client,
      });
      return discovery$().pipe(
        concatMap((config) => {
          const endpoint = config.revocation_endpoint;
          if (!endpoint || new URL(endpoint).origin !== chatGptIssuer) return of(undefined);
          return httpRequest$(endpoint, {
            method: 'POST',
            body,
            timeoutMs: 8_000,
            read: () => of(undefined),
          });
        }),
      );
    }).pipe(
      // Removing local access succeeds even when remote revocation is unavailable.
      catchError(() => of(undefined)),
    );
  }

  private createConnection$(client: string, token: ChatGptToken): Observable<ChatGptConnection> {
    return listModels$(token.access_token).pipe(
      map(({ models }) => {
        const requested = process.env.CHATGPT_MODEL;
        const model = models.find(
          (model) => model.visibility === 'list' && (!requested || model.slug === requested),
        );
        return {
          id: randomToken(),
          provider: 'chatgpt',
          key: token.access_token,
          client,
          model: required(model?.slug),
          refresh: token.refresh_token,
          expires: Date.now() + token.expires_in * 1000,
        };
      }),
    );
  }

  private clientId(attempt: Attempt, issued: unknown): string {
    if (attempt.client && issued && attempt.client !== issued) throw new BadRequestException();
    const client = attempt.client || required(issued);
    if (client === registrationId) throw new BadRequestException();
    return client;
  }

  private requirePlanScope(token: ChatGptToken): void {
    if (!token.scope?.split(' ').includes(usageScope))
      throw new BadRequestException('Plan permission needed.');
  }
}
