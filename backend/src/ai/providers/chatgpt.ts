import type { ModelPayload } from '../model-request';
import { readStream$ } from './response-stream';

export const chatGpt = {
  url: 'https://api.openai.com/v1/responses',
  body: chatGptBody,
  read: readStream$,
};

function chatGptBody({ model, prompt, message, format }: ModelPayload) {
  return {
    model,
    instructions: prompt,
    input: [message],
    stream: true,
    store: false,
    text: { format: { type: 'json_schema', ...format } },
  };
}
