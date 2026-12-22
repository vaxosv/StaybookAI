import { ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { concatMap, defer, finalize, from, Observable } from 'rxjs';
import type { ModelTask } from './model-request';
import type { Session } from '../auth/session.types';
import { abortOn } from '../common/reactive/abort';
import { SessionOperations } from './session-operations';
import { SharedModelClient } from './shared-model-client';

interface AnalysisRequest { session: Session; idempotencyKey: string; signal: AbortSignal }
export interface LiveModel { mode: 'live'; request$(task: ModelTask): Observable<unknown> }
export type AnalysisAccess = { mode: 'local' } | LiveModel;
function sessionEnded() { return new ConflictException('This session ended. Sign in again.'); }

@Injectable()
export class AnalysisAccessService {
  constructor(private readonly client: SharedModelClient, private readonly operations: SessionOperations) {}
  run$<T>(request: AnalysisRequest, execute: (access: AnalysisAccess) => Observable<T>): Observable<T> {
    return defer(async () => {
      const { session, signal } = request;
      if (signal.aborted || session.expires <= Date.now()) throw sessionEnded();
      if (session.activeAnalysis) throw new ConflictException('An analysis is already running.');
      const sid = session.sessionKey;
      if (!sid) throw sessionEnded();
      if (session.user.id === 'local') throw new ServiceUnavailableException('Sign in to use the AI assistant.');
      const lease = await this.operations.acquire(sid, session.user.id);
      return { sid, lease };
    }).pipe(concatMap(({ sid, lease }) => {
      const { session } = request;
      const cancellation = new AbortController();
      const signal = AbortSignal.any([request.signal, cancellation.signal]);
      session.activeAnalysis = cancellation;
      let checking = false;
      const heartbeat = setInterval(() => {
        if (checking) return;
        checking = true;
        this.operations.active(sid, session.user.id, lease)
          .then(active => { if (!active) cancellation.abort(); })
          .catch(() => cancellation.abort()).finally(() => { checking = false; });
      }, 1000);
      heartbeat.unref();
      const deadline = setTimeout(() => cancellation.abort(), 115_000);
      deadline.unref();
      return defer(() => execute({ mode: 'live', request$: (task) => defer(() => {
        if (signal.aborted || session.expires <= Date.now()) throw sessionEnded();
        return from(this.client.request(session.user.id, request.idempotencyKey, task, signal));
      }) })).pipe(abortOn(signal, sessionEnded), finalize(() => {
        clearInterval(heartbeat);
        clearTimeout(deadline);
        if (session.activeAnalysis === cancellation) delete session.activeAnalysis;
        cancellation.abort();
        void this.operations.release(sid, lease).catch(() => undefined);
      }));
    }));
  }
}
