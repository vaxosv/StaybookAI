import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App.tsx';
import { installTapFeedback } from './shared/utils/tap-feedback.ts';

installTapFeedback();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Remove the former reminder worker and its push subscription on returning browsers.
if ('serviceWorker' in navigator) {
  void navigator.serviceWorker
    .getRegistrations()
    .then(async (registrations) => {
      for (const registration of registrations) {
        const worker = registration.active ?? registration.waiting ?? registration.installing;
        if (worker?.scriptURL !== new URL('/sw.js', location.origin).href) continue;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) await subscription.unsubscribe();
        await registration.unregister();
      }
      localStorage.removeItem('staybook-reminders');
    })
    .catch(() => {
      /* Browser storage may be unavailable. */
    });
}
