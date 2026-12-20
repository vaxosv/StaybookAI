import { api } from '../../../shared/services/client';
import type { Provider, Session } from '../../../shared/types/models';

const channelKey = 'staybook-authorization';

export function completePopup(status: string): boolean {
  const channelId = sessionStorage.getItem(channelKey);
  if (!channelId) return false;
  sessionStorage.removeItem(channelKey);
  const channel = new BroadcastChannel(channelId);
  channel.postMessage(status);
  channel.close();
  window.close();
  return true;
}

export async function connectProvider(
  provider: Provider,
  preserveDraft: boolean,
): Promise<Session | null> {
  if (provider === 'local') return (await api.useCalculator()).session;
  if (!preserveDraft) {
    const { url } = await api.authorize(provider);
    location.assign(url);
    return null;
  }
  const popup = window.open('about:blank', '_blank', 'popup,width=570,height=760');
  if (!popup) throw new Error('Allow the sign-in window to connect without losing your draft.');
  const channel = new BroadcastChannel(crypto.randomUUID());
  popup.opener = null;
  popup.sessionStorage.setItem(channelKey, channel.name);
  let interval: ReturnType<typeof setInterval> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const { url } = await api.authorize(provider);
    const status = await new Promise<string>((resolve) => {
      channel.onmessage = (event: MessageEvent<string>) => resolve(event.data);
      interval = setInterval(() => {
        if (popup.closed) resolve('closed');
      }, 1000);
      timeout = setTimeout(() => resolve('expired'), 10 * 60_000);
      if (popup.closed) resolve('closed');
      else popup.location.replace(url);
    });
    const session = await api.session();
    if (status === 'failed' || session.connection?.provider !== provider) {
      throw new Error('Connection was not completed. Your draft is still here.');
    }
    return session;
  } finally {
    clearInterval(interval);
    clearTimeout(timeout);
    channel.close();
    if (!popup.closed) popup.close();
  }
}
