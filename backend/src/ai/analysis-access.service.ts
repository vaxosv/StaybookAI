import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { concatMap, defer, finalize, first, Observable, tap } from 'rxjs';
import { ModelClient } from './model-client';
import type { ModelTask } from './model-request';
import { OAuthService } from '../auth/oauth.service';
import type { Connection, LiveConnection, Session } from '../auth/session.types';
import { abortOn } from '../common/reactive/abort';
import { SessionOperations } from './session-operations';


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

  return connection;
}

@Injectable()
export class AnalysisAccessService {
  constructor(
    private readonly oauth: OAuthService,
    private readonly client: ModelClient,
    private readonly operations: SessionOperations,
  ) {}

  run$<T>(request: AnalysisRequest, execute: (access: AnalysisAccess) => Observable<T>): Observable<T> {
    return defer(async () => {
      const connection = reserveSubmission(request);
      const sid = request.session.sessionKey;
      if (!sid) throw sessionEnded();
      const lease = await this.operations.acquire(sid, connection.id);
      return { connection, sid, lease };
    }).pipe(concatMap(({ connection, sid, lease }) => {
      const { session } = request;
      const cancellation = new AbortController();
      const signal = AbortSignal.any([request.signal, cancellation.signal]);
      session.activeAnalysis = cancellation;
      let checking = false;
      const heartbeat = setInterval(() => {
        if (checking) return;
        checking = true;
        this.operations.active(sid, connection.id, lease)
          .then((active) => { if (!active) cancellation.abort(); })
          .catch(() => cancellation.abort())
          .finally(() => { checking = false; });
      }, 1000);
      heartbeat.unref();
      const deadline = setTimeout(() => cancellation.abort(), 115_000);
      deadline.unref();
      return defer(() => connection.provider === 'local'
        ? execute({ mode: 'local' })
        : this.oauth.renew$(connection, signal).pipe(concatMap(() => execute(this.liveModel(session, connection, signal)))))
        .pipe(abortOn(signal, sessionEnded), finalize(() => {
          clearInterval(heartbeat);
          clearTimeout(deadline);
          if (session.activeAnalysis === cancellation) delete session.activeAnalysis;
          cancellation.abort();
          void this.operations.release(sid, lease).catch(() => undefined);
        }));
    }));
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
