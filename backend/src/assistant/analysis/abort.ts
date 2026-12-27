import { defer, fromEvent, mergeMap, MonoTypeOperatorFunction, race, throwError } from 'rxjs';

// Reject on abort instead of completing without the value Nest expects.
export function abortOn<T>(signal: AbortSignal, error: () => Error): MonoTypeOperatorFunction<T> {
  return (source) =>
    defer(() => {
      if (signal.aborted) return throwError(error);
      const aborted = fromEvent(signal, 'abort').pipe(mergeMap(() => throwError(error)));
      return race(aborted, source);
    });
}
