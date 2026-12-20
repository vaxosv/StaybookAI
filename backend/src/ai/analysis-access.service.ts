import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { concatMap, defer, finalize, first, Observable, tap } from 'rxjs';
import { ModelClient } from './model-client';
import type { ModelTask } from './model-request';
import { OAuthService } from '../auth/oauth.service';
import type { Connection, LiveConnection, Session } from '../auth/session.types';
import { abortOn } from '../common/reactive/abort';

const windowMs = 60_000;
const submissionsPerWindow = 12;

interface AnalysisRequest {
  session: Session;
  connectionId: string | undefined;
  signal: AbortSignal;
}

export interface LiveModel {
  mode: 'live';
  request$(task: ModelTask): Observable<unknown>;
}

export type AnalysisAccess = { mode: 'local' } | LiveModel;

function sessionEnded() {
  return new ConflictException('This session ended. Sign in again.');
}

function reserveSubmission({ session, connectionId, signal }: AnalysisRequest): Connection {
  if (signal.aborted || session.expires <= Date.now()) throw sessionEnded();
  const { connection } = session;
  if (!connection) throw new BadRequestException('Connect an AI provider to continue.');
  // A stale tab must never charge the new account.
  if (connection.id !== connectionId) {
    throw new ConflictException(
      'Your connection changed. Review the current account before submitting.',
    );
  }
  if (session.activeAnalysis) throw new ConflictException('An analysis is already running.');

  const now = Date.now();
  session.calls = session.calls.filter((start) => start > now - windowMs);
  if (session.calls.length >= submissionsPerWindow) {
    throw new HttpException(
      'Wait a minute before requesting more analyses.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  session.calls.push(now);
  return connection;
}

@Injectable()
export class AnalysisAccessService {
  constructor(
    private readonly oauth: OAuthService,
    private readonly client: ModelClient,
  ) {}

  run$<T>(request: AnalysisRequest, execute: (access: AnalysisAccess) => Observable<T>): Observable<T> {
    return defer(() => {
      const connection = reserveSubmission(request);
      if (connection.provider === 'local') return execute({ mode: 'local' });

      const { session } = request;
      const cancellation = new AbortController();
      const signal = AbortSignal.any([request.signal, cancellation.signal]);
      session.activeAnalysis = cancellation;

      return defer(() => this.oauth.renew$(connection, signal)).pipe(
        concatMap(() => execute(this.liveModel(session, connection, signal))),
        abortOn(signal, sessionEnded),
        finalize(() => {
          if (session.activeAnalysis === cancellation) delete session.activeAnalysis;
          cancellation.abort();
        }),
      );
    });
  }

  // Both steps use the same account. The workflow never receives the session or its keys.
  private liveModel(session: Session, connection: LiveConnection, signal: AbortSignal): LiveModel {
    const assertActive = () => {
      if (signal.aborted || session.connection !== connection || session.expires <= Date.now()) {
        throw sessionEnded();
      }
    };
    const { provider, model, key } = connection;
    const target = { provider, model, key };

    return {
      mode: 'live',
      request$: (task) =>
        defer(() => {
          assertActive();
          return this.client.request$({ ...task, target, signal });
        }).pipe(first(), tap(assertActive)),
    };
  }
}
