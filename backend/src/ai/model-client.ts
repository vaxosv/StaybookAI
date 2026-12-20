import { BadGatewayException, Injectable } from '@nestjs/common';
import { catchError, defer, map, Observable } from 'rxjs';
import { httpRequest$ } from '../common/reactive/http-request';
import { ModelRequest, modelPayload } from './model-request';
import { chatGpt } from './providers/chatgpt';
import { openRouter } from './providers/openrouter';
import { providerFailure } from './providers/provider-error';

const providers = { openrouter: openRouter, chatgpt: chatGpt };
const requestTimeoutMs = 55_000;

@Injectable()
export class ModelClient {
  request$(request: ModelRequest): Observable<unknown> {
    return defer(() => {
      const { target, signal } = request;
      const provider = providers[target.provider];
      return httpRequest$(provider.url, {
        method: 'POST',
        signal,
        timeoutMs: requestTimeoutMs,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + target.key },
        body: JSON.stringify(provider.body(modelPayload(request))),
        read: (response) => {
          if (!response.ok) return providerFailure(response.status);
          return provider.read(response);
        },
      });
    }).pipe(
      map((text) => JSON.parse(text) as unknown),
      catchError((error) => {
        if (error instanceof BadGatewayException) throw error;
        return providerFailure();
      }),
    );
  }
}
