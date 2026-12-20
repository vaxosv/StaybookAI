export async function request<T>(path: string, body?: unknown, connectionId?: string): Promise<T> {
  const res = await fetch(
    '/api/booking' + path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Staybook': '1',
            ...(connectionId ? { 'X-Staybook-Connection': connectionId } : {}),
          },
          body: JSON.stringify(body),
        },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => null);
    throw new Error(typeof error?.message === 'string' ? error.message : 'Something went wrong.');
  }
  return res.json() as Promise<T>;
}
export const dollars = (cents: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
