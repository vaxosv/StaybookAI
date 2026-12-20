import { defer, Observable, ObservableInput } from 'rxjs';
import { fromFetch } from 'rxjs/fetch';

interface HttpRequestOptions<T> extends Omit<RequestInit, 'signal'> {
  signal?: AbortSignal;
  timeoutMs?: number;
  read: (response: Response) => ObservableInput<T>;
}

// Keep body consumption inside selector so teardown aborts headers AND the body.
export function httpRequest$<T>(url: string, options: HttpRequestOptions<T>): Observable<T> {
  return defer(() => {
    const { read, timeoutMs = 15_000, signal, ...init } = options;
    const deadline = AbortSignal.timeout(timeoutMs);
    return fromFetch(url, {
      ...init,
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      selector: read,
    });
  });
}
