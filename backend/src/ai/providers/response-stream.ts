import { concatMap, defer, Observable, take, throwIfEmpty } from 'rxjs';
import { readChunks$ } from '../../common/reactive/readable-stream';
import { ResponseEvents } from './response-events';
import { providerFailure } from './provider-error';

// Emit exactly one answer after response.completed. EOF alone is an error.
export function readStream$(response: Response): Observable<string> {
  return defer(() => {
    if (!response.body) return providerFailure();
    const parser = new ResponseEvents();
    return readChunks$(response.body.pipeThrough(new TextDecoderStream())).pipe(
      concatMap((chunk) => parser.consume(chunk)),
      take(1),
      throwIfEmpty(() => providerFailure()),
    );
  });
}
