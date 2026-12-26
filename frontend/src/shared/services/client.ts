import type { EmailActionResult, EmailState, Session, Subscription } from '../types/models';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, options);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error('The server is unavailable. Check that NestJS is running.');
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const message =
      body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
        ? body.message
        : 'Could not reach the service.';
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

function post<T>(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
  signal?: AbortSignal,
) {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Staybook': '1', ...headers },
    body: JSON.stringify(body),
    signal,
  });
}

export const api = {
  session: () => request<Session>('/api/session'),
  startPreview: () => post<Session>('/api/auth/local', {}),
  signIn: (idToken: string) => post<Session>('/api/auth/google', { idToken }),
  signOut: () => post<Session>('/api/auth/logout', {}),
  createSubscriptionOrder: () => post<{ id: string }>('/api/subscription/paypal/orders', {}),
  captureSubscriptionOrder: (orderId: string) => post<{ completed: true }>('/api/subscription/paypal/capture', { orderId }),
  unsubscribe: () => post<Subscription>('/api/subscription/unsubscribe', {}),
  saveEmail: (email: string) => post<EmailActionResult>('/api/account/email', { email }),
  resendEmail: () => post<EmailActionResult>('/api/account/email/resend', {}),
  verifyEmail: (token: string) => post<EmailState>('/api/account/email/verify', { token }),
};
