import { BadGatewayException, ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export type PayPalMode = 'sandbox' | 'live';
export type PayPalAmount = { currency_code: string; value: string };
export type PayPalConfig = { mode: PayPalMode; id: string; secret: string; amount: PayPalAmount };
export const paypalOrderId = z.string().regex(/^[A-Z0-9]{1,36}$/);

export function paypalConfig(runtime: { local: boolean; origin: string }): PayPalConfig | null {
  if (process.env.PAYPAL_CHECKOUT_ENABLED !== 'true') return null;

  const production = process.env.AMPLIFY_ENVIRONMENT_NAME === 'production';
  if (production) {
    const id = process.env.PAYPAL_LIVE_CLIENT_ID?.trim();
    const secret = process.env.PAYPAL_LIVE_CLIENT_SECRET?.trim();
    const value = process.env.PAYPAL_LIVE_PRICE?.trim() ?? '0.30';
    const currency = process.env.PAYPAL_LIVE_CURRENCY?.trim() ?? 'USD';
    if (process.env.PAYPAL_MODE !== 'live' || !runtime.origin.startsWith('https://') ||
        !id || !secret || !value || !/^(0|[1-9][0-9]{0,5})\.[0-9]{2}$/.test(value) || value === '0.00' ||
        !currency || !['USD', 'EUR', 'GBP'].includes(currency)) return null;
    return { mode: 'live', id, secret, amount: { currency_code: currency, value } };
  }

  const id = process.env.PAYPAL_CLIENT_ID?.trim();
  const secret = process.env.PAYPAL_CLIENT_SECRET?.trim();
  return runtime.local && id && secret
    ? { mode: 'sandbox', id, secret, amount: { currency_code: 'USD', value: '1.00' } }
    : null;
}

async function paypalRequest(mode: PayPalMode, path: string, init: RequestInit): Promise<Response> {
  try {
    const host = mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
    return await fetch(host + path, {
      ...init, redirect: 'error', signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new BadGatewayException('PayPal could not be reached. Please retry.');
  }
}

async function readResponse<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!response.ok || !parsed.success) {
    throw new BadGatewayException('PayPal returned an unexpected response.');
  }
  return parsed.data;
}

async function authorization(config: PayPalConfig) {
  const basic = Buffer.from(config.id + ':' + config.secret).toString('base64');
  const response = await paypalRequest(config.mode, '/v1/oauth2/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + basic, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const token = await readResponse(response, z.object({ access_token: z.string().min(1) }));
  return 'Bearer ' + token.access_token;
}

export async function createPayPalOrder(config: PayPalConfig, origin: string) {
  const { amount, mode } = config;
  const response = await paypalRequest(mode, '/v2/checkout/orders', {
    method: 'POST',
    headers: {
      Authorization: await authorization(config),
      'Content-Type': 'application/json',
      'PayPal-Request-Id': randomUUID(),
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [{
        amount: { ...amount, breakdown: { item_total: amount } },
        items: [{
          name: 'StayBook — 30 days of subscriber access',
          sku: 'staybook-subscriber-30-days',
          category: 'DIGITAL_GOODS',
          quantity: '1',
          unit_amount: amount,
        }],
      }],
      payment_source: {
        paypal: {
          experience_context: {
            landing_page: 'LOGIN',
            shipping_preference: 'NO_SHIPPING',
            user_action: 'PAY_NOW',
            return_url: origin + '/subscription?paypal=return',
            cancel_url: origin + '/subscription?paypal=cancel',
          },
        },
      },
    }),
  });
  return readResponse(response, z.object({ id: paypalOrderId }));
}

const captureResult = z.object({
  id: paypalOrderId,
  purchase_units: z.tuple([z.object({
    payments: z.object({ captures: z.tuple([z.object({
      id: z.string().min(1),
      status: z.string(),
      amount: z.object({ currency_code: z.string(), value: z.string() }),
    })]) }),
  })]),
});

export async function capturePayPalOrder(config: PayPalConfig, orderId: string, amount: PayPalAmount) {
  const headers = { Authorization: await authorization(config) };
  const path = '/v2/checkout/orders/' + orderId;
  let response = await paypalRequest(config.mode, path + '/capture', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
      'PayPal-Request-Id': 'capture-' + orderId,
      Prefer: 'return=representation',
    },
    body: '{}',
  });
  // A previous attempt may have captured payment before the database commit.
  if (!response.ok) response = await paypalRequest(config.mode, path, { headers });
  const order = await readResponse(response, z.object({ id: paypalOrderId, status: z.string() }).passthrough());
  const parsed = captureResult.safeParse(order);
  if (order.id !== orderId || !parsed.success) {
    throw new ConflictException('PayPal has not confirmed this payment. Approve it and try again.');
  }
  const capture = parsed.data.purchase_units[0].payments.captures[0];
  if (capture.status !== 'COMPLETED') {
    throw new ConflictException('PayPal has not completed this payment. Please try again.');
  }
  if (capture.amount.currency_code !== amount.currency_code || capture.amount.value !== amount.value) {
    throw new BadGatewayException('PayPal confirmed an unexpected payment amount.');
  }
  return capture.id;
}
