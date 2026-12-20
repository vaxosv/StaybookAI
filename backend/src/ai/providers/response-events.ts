import { z } from 'zod';
import { providerFailure } from './provider-error';

const eventSchema = z.object({
  type: z.string(),
  delta: z.string().optional(),
  response: z
    .object({
      error: z.object({ code: z.string().optional() }).nullish(),
    })
    .optional(),
});

const maxResponseCharacters = 1024 * 1024;

// Parser state belongs to one subscription, including chunks split across UTF-8 boundaries.
export class ResponseEvents {
  private buffer = '';
  private text = '';
  private received = 0;

  consume(chunk: string): string[] {
    this.received += chunk.length;
    if (this.received > maxResponseCharacters) return providerFailure();
    this.buffer += chunk;
    const progress: string[] = [];
    let boundary: RegExpExecArray | null;
    while ((boundary = /\r?\n\r?\n/.exec(this.buffer))) {
      const frame = this.buffer.slice(0, boundary.index);
      this.buffer = this.buffer.slice(boundary.index + boundary[0].length);
      const data = frame
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      if (!data) continue;
      const parsed = eventSchema.safeParse(JSON.parse(data));
      if (!parsed.success) return providerFailure();
      const event = parsed.data;
      if (event.type === 'response.output_text.delta') {
        if (event.delta === undefined) return providerFailure();
        this.text += event.delta;
      }
      if (['response.failed', 'response.incomplete', 'error'].includes(event.type)) {
        return providerFailure(event.response?.error?.code?.includes('usage') ? 429 : undefined);
      }
      if (event.type === 'response.completed') {
        progress.push(this.text);
        break;
      }
    }
    return progress;
  }
}
