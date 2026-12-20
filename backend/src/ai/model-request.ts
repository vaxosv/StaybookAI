import { z } from 'zod';

export interface ModelTarget {
  provider: 'openrouter' | 'chatgpt';
  model: string;
  key: string;
}

export interface ModelTask {
  prompt: string;
  input: object;
  format: ReturnType<typeof responseFormat>;
  maxTokens: number;
}

export interface ModelRequest extends ModelTask {
  target: ModelTarget;
  signal: AbortSignal;
}

export function responseFormat(name: string, contract: z.ZodType) {
  const { $schema, ...schema } = z.toJSONSchema(contract);
  return { name, strict: true as const, schema };
}

// Build the provider body from an explicit list. Credentials are only used in the HTTP header.
export function modelPayload({ target, prompt, input, format, maxTokens }: ModelRequest) {
  return {
    model: target.model,
    prompt,
    message: { role: 'user', content: JSON.stringify(input) },
    format,
    maxTokens,
  };
}

export type ModelPayload = ReturnType<typeof modelPayload>;
