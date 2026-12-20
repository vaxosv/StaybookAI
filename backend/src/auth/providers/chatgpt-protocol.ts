import { BadRequestException } from '@nestjs/common';
import { map } from 'rxjs';
import { z } from 'zod';
import { requestJson$ } from './authorization';

export const chatGptIssuer = 'https://auth.openai.com';
export const chatGptResource = 'https://api.openai.com/v1';
export const registrationId = 'dynamic_agent_client';
export const usageScope = 'chatgpt.tokens.use.direct';

const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().optional(),
  expires_in: z.coerce.number().positive().default(3600),
  scope: z.string().optional(),
  id_token: z.string().optional(),
});
const discoverySchema = z.object({
  issuer: z.literal(chatGptIssuer),
  jwks_uri: z.url(),
  revocation_endpoint: z.url().optional(),
});
const modelCatalog = z.object({
  models: z.array(z.object({ slug: z.string(), visibility: z.string() })),
});

export type ChatGptToken = z.infer<typeof tokenSchema>;

export function discovery$() {
  return requestJson$(chatGptIssuer + '/.well-known/openid-configuration', discoverySchema).pipe(
    map((config) => {
      if (new URL(config.jwks_uri).origin !== chatGptIssuer)
        throw new BadRequestException('Invalid issuer');
      return config;
    }),
  );
}

export function exchangeToken$(params: Record<string, string>, signal?: AbortSignal) {
  return requestJson$(chatGptIssuer + '/api/accounts/oauth/token', tokenSchema, {
    method: 'POST',
    signal,
    body: new URLSearchParams({ ...params, resource: chatGptResource }),
  });
}

export function listModels$(key: string) {
  return requestJson$(chatGptResource + '/models', modelCatalog, {
    headers: { Authorization: 'Bearer ' + key },
  });
}
