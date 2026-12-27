import { z } from 'zod';

export interface ModelTask {
  prompt: string;
  input: object;
  format: ReturnType<typeof responseFormat>;
  maxTokens: number;
}

export function responseFormat(name: string, contract: z.ZodType) {
  const { $schema, ...schema } = z.toJSONSchema(contract);
  return { name, strict: true as const, schema };
}
