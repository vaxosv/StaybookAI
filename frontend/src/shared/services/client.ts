import type { EmailActionResult, EmailState, Session, Subscription } from '../types/models';

const requestTimeoutMs = 15_000;

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  // Bound every request so a slow or hung server surfaces as a retryable
  // error instead of an endless loading state. Caller signals win.
  const controller = options.signal ? null : new AbortController();
  const timer = controller ? setTimeout(() => controller.abort(), requestTimeoutMs) : undefined;
  try {
    response = await fetch(path, controller ? { ...options, signal: controller.signal } : options);
  } catch (error) {
    if (controller?.signal.aborted) {
      throw new Error('The server took too long to respond. Please try again.');
    }
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error('The server is unavailable. Check that NestJS is running.');
  } finally {
    if (timer) clearTimeout(timer);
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
