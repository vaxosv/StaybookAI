const requestTimeoutMs = 15_000;

export async function request<T>(path: string, body?: unknown, requestId?: string, sessionMarker?: string): Promise<T> {
  // Bound every request so a slow or hung server shows the retry state
  // instead of an endless skeleton.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
  let res: Response;
  try {
    res = await fetch('/api/booking' + path, {
      signal: controller.signal,
      ...(body === undefined
        ? {}
        : {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Staybook': '1',
              ...(requestId ? { 'X-Staybook-Request': requestId } : {}),
              ...(sessionMarker ? { 'X-Staybook-Session': sessionMarker } : {}),
            },
            body: JSON.stringify(body),
          }),
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('The server took too long to respond. Please try again.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const error = await res.json().catch(() => null);
    throw new Error(typeof error?.message === 'string' ? error.message : 'Something went wrong.');
  }
  return res.json() as Promise<T>;
}
export const dollars = (cents: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
