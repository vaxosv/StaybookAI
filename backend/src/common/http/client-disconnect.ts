import type { Response } from 'express';
import { defer, finalize, Observable } from 'rxjs';

export function withClientDisconnect$<T>(
  response: Response,
  execute: (signal: AbortSignal) => Observable<T>,
): Observable<T> {
  return defer(() => {
    const cancellation = new AbortController();
    const onClose = () => cancellation.abort();
    response.once('close', onClose);
    if (response.destroyed) cancellation.abort();
    return defer(() => execute(cancellation.signal)).pipe(
      finalize(() => {
        response.off('close', onClose);
        cancellation.abort();
      }),
    );
  });
}
