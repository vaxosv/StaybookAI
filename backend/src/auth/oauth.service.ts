import { BadRequestException, Injectable } from '@nestjs/common';
import { defer, map, Observable } from 'rxjs';
import { origin } from '../config';
import type { Attempt, LiveConnection, Session } from './session.types';
import { randomToken } from './tokens';
import { required } from './providers/authorization';
import { exchangeOpenRouterCode$, openRouterUrl } from './providers/openrouter';

const callback = origin + '/api/connect/callback';
const attemptLifetime = 10 * 60_000;

@Injectable()
export class OAuthService {
  async begin(session: Session, provider: Attempt['provider']): Promise<string> {
    const attempt: Attempt = {
      provider,
      nonce: randomToken(),
      state: randomToken(),
      verifier: randomToken(),
      expires: Date.now() + attemptLifetime,
      redirect: callback,
    };
    session.pending = attempt;
    return openRouterUrl(attempt);
  }

  complete$(session: Session, params: Record<string, unknown>): Observable<void> {
    return defer(() => {
      const attempt = this.consumeAttempt(session, params);
      const code = required(params.code);
      const connection$: Observable<LiveConnection> = exchangeOpenRouterCode$(attempt, code);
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
