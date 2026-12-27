import { BadGatewayException } from '@nestjs/common';
import { z } from 'zod';
import type { ResendConfig } from './email.config';
import type { EmailMessage } from './verification-email';

export async function sendResendEmail(config: ResendConfig, message: EmailMessage): Promise<string> {
  let response: Response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + config.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: config.from, ...message }),
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new BadGatewayException('Email could not be sent. Please try again.');
  }
  const body = await response.json().catch(() => null);
  const parsed = z.object({ id: z.string().min(1) }).safeParse(body);
  if (!response.ok || !parsed.success) {
    throw new BadGatewayException('Email could not be sent. Please try again.');
  }
  return parsed.data.id;
}
