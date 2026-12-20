import { BadRequestException, Injectable } from '@nestjs/common';
import { defer, map, Observable, of } from 'rxjs';
import { chatgpt, origin, port } from '../config';
import type { Attempt, Connection, LiveConnection, Session } from './session.types';
import { randomToken } from './tokens';
import { required } from './providers/authorization';
import { ChatGptAuthService } from './providers/chatgpt.service';
import { exchangeOpenRouterCode$, openRouterUrl } from './providers/openrouter';

const callback = origin + '/api/connect/callback';
const loopback = 'http://127.0.0.1:' + port + '/api/connect/loopback';
const attemptLifetime = 10 * 60_000;

@Injectable()
export class OAuthService {
  constructor(private readonly chatGpt: ChatGptAuthService) {}

  renew$(connection: LiveConnection, signal?: AbortSignal): Observable<void> {
    return connection.provider === 'chatgpt' ? this.chatGpt.renew$(connection, signal) : of(undefined);
  }

  revoke$(connection?: Connection): Observable<void> {
    return connection?.provider === 'chatgpt' ? this.chatGpt.revoke$(connection) : of(undefined);
  }

  async begin(session: Session, provider: Attempt['provider']): Promise<string> {
    if (provider === 'chatgpt' && !chatgpt)
      throw new BadRequestException('Local connection unavailable.');
    const attempt: Attempt = {
      provider,
      nonce: randomToken(),
      state: randomToken(),
      verifier: randomToken(),
      expires: Date.now() + attemptLifetime,
      redirect: provider === 'chatgpt' ? loopback : callback,
    };
    session.pending = attempt;
    return provider === 'openrouter'
      ? openRouterUrl(attempt)
      : this.chatGpt.authorizationUrl(attempt, session.user.id);
  }

  complete$(session: Session, params: Record<string, unknown>): Observable<void> {
    return defer(() => {
      const attempt = this.consumeAttempt(session, params);
      const code = required(params.code);
      const connection$: Observable<LiveConnection> =
        attempt.provider === 'openrouter'
          ? exchangeOpenRouterCode$(attempt, code)
          : this.chatGpt.exchangeCode$(session.user.id, attempt, code, params.client_id);
      return connection$.pipe(
        map((connection) => {
          if (session.expires <= Date.now() || session.pending !== attempt)
            throw new BadRequestException('Expired sign-in.');
          delete session.pending;
          session.connection = connection;
        }),
      );
    });
  }

  private consumeAttempt(session: Session, params: Record<string, unknown>): Attempt {
    const attempt = session.pending;
    if (!attempt || !attempt.state || attempt.expires <= Date.now() || attempt.state !== params.state) {
      throw new BadRequestException('Invalid login state.');
    }
    attempt.state = '';
    if (params.error) throw new BadRequestException('Access declined.');
    return attempt;
  }
}
