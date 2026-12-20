import { defer, EMPTY, expand, finalize, Observable, takeWhile, map } from 'rxjs';

// A single pending read at a time. Teardown releases a stalled reader.
export function readChunks$<T>(stream: ReadableStream<T>): Observable<T> {
  return defer(() => {
    const reader = stream.getReader();
    const read = () => defer(() => reader.read());
    return read().pipe(
      expand((result) => (result.done ? EMPTY : read()), 1),
      takeWhile((result) => !result.done),
      map((result) => result.value as T),
      finalize(() => {
        void reader.cancel().catch(() => undefined);
      }),
    );
  });
}
