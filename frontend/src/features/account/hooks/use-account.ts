import { useCallback, useEffect, useRef, useState } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  initializeAuth,
  browserLocalPersistence,
  getRedirectResult,
  signInWithRedirect,
  signInWithPopup,
  signOut as firebaseSignOut,
  getAuth,
} from 'firebase/auth';
import { api } from '../../../shared/services/client';
import type { FirebaseWebConfig, Provider, Session } from '../../../shared/types/models';
import { completePopup, connectProvider } from '../services/provider-login';

function firebaseAuth(config: FirebaseWebConfig) {
  const existing = getApps().find((app) => app.name === '[DEFAULT]');
  const app = existing ?? initializeApp(config);
  return existing
    ? getAuth(app)
    : initializeAuth(app, {
        persistence: browserLocalPersistence,
        popupRedirectResolver: browserPopupRedirectResolver,
      });
}

export type DialogPage = 'accounts' | 'profile' | 'privacy' | null;
export function useAccount() {
  const [session, setSession] = useState<Session | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<DialogPage>(null);
  const busy = useRef(false);
  const run = useCallback(
    async (action: () => Promise<Session | null>, success?: (s: Session) => void) => {
      if (busy.current) return;
      busy.current = true;
      setPending(true);
      setError('');
      try {
        const value = await action();
        if (value) {
          setSession(value);
          success?.(value);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong.');
      } finally {
        busy.current = false;
        setPending(false);
      }
    },
    [],
  );
  const initialize = useCallback(() => {
    const status = new URLSearchParams(location.search).get('auth');
    if (status) {
      history.replaceState({}, '', location.pathname);
      if (completePopup(status)) return;
    }
    void run(
      async () => {
        let value = await api.session();
        if (value.firebase) {
          const auth = firebaseAuth(value.firebase);
          if (sessionStorage.getItem('google-redirect') === '1') {
            sessionStorage.removeItem('google-redirect');
            const result = await getRedirectResult(auth);
            if (!result)
              throw new Error(
                'Google sign-in did not return a result. Please try again or use the popup.',
              );
            value = await api.signIn(await result.user.getIdToken());
          } else if (!value.name) {
            await auth.authStateReady();
            if (auth.currentUser) value = await api.signIn(await auth.currentUser.getIdToken());
          }
        }
        if (!value.name && value.preview && !sessionStorage.getItem('signed-out'))
          value = await api.startPreview();
        return value;
      },
      (value) => {
        if (status === 'failed')
          setError('Connection was not completed. Check provider access and try again.');
        if (value.name && !value.connection) setDialog('accounts');
      },
    );
  }, [run]);
  useEffect(() => {
    // Initialize the session once when the app connects to the backend.
    // oxlint-disable-next-line react/set-state-in-effect
    initialize();
  }, [initialize]);
  useEffect(() => {
    if (!session?.name || !session.firebase) return;
    let checking = false;
    const restore = async () => {
      if (checking || busy.current || document.visibilityState !== 'visible') return;
      checking = true;
      try {
        const current = await api.session();
        if (!current.name && current.firebase) {
          const auth = firebaseAuth(current.firebase);
          await auth.authStateReady();
          if (auth.currentUser) {
            const restored = await api.signIn(await auth.currentUser.getIdToken());
            setSession(restored);
            if (!restored.connection) setDialog('accounts');
          } else setSession(current);
        }
      } catch {
        /* Retry when the server is available again. */
      } finally {
        checking = false;
      }
    };
    const timer = window.setInterval(() => {
      void restore();
    }, 30000);
    const onVisible = () => {
      void restore();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [session?.name, session?.firebase]);
  const signIn = () =>
    void run(
      () => api.startPreview(),
      (s) => {
        sessionStorage.removeItem('signed-out');
        if (!s.connection) setDialog('accounts');
      },
    );
  const google = () =>
    void run(
      async () => {
        if (!session?.firebase) return null;
        try {
          const auth = firebaseAuth(session.firebase);
          const provider = new GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          let timedOut = false;
          let timer: ReturnType<typeof setTimeout> | undefined;
          const popup = signInWithPopup(auth, provider).then(async (result) => {
            if (timedOut) {
              await firebaseSignOut(auth);
              throw new Error('Sign-in timed out.');
            }
            return result;
          });
          const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              timedOut = true;
              reject(
                new Error(
                  'Google sign-in is taking too long. Close the popup and try again, or use same-tab sign-in.',
                ),
              );
            }, 45000);
          });
          const result = await Promise.race([popup, timeout]).finally(() => clearTimeout(timer));
          const token = await result.user.getIdToken();
          return await api.signIn(token);
        } catch (err) {
          const code = err && typeof err === 'object' && 'code' in err ? err.code : '';
          const messages: Record<string, string> = {
            'auth/unauthorized-domain': `Add ${location.hostname} to the authorized domains in Firebase Authentication.`,
            'auth/popup-blocked': 'Allow pop-ups for this site and try again.',
            'auth/popup-closed-by-user': 'Google sign-in was canceled.',
            'auth/cancelled-popup-request': 'Google sign-in was canceled.',
            'auth/operation-not-allowed':
              'Enable Google as a sign-in provider in Firebase Authentication.',
            'auth/invalid-api-key':
              'Check the Firebase web app configuration and enable Authentication.',
            'auth/configuration-not-found':
              'Check the Firebase web app configuration and enable Authentication.',
            'auth/network-request-failed':
              'Could not reach Firebase. Check your connection and try again.',
          };
          throw new Error(
            messages[String(code)] ??
              (err instanceof Error ? err.message : 'Google sign-in failed. Please try again.'),
          );
        }
      },
      (s) => {
        sessionStorage.removeItem('signed-out');
        if (!s.connection) setDialog('accounts');
      },
    );
  const googleRedirect = () =>
    void run(async () => {
      if (!session?.firebase) return null;
      const auth = firebaseAuth(session.firebase);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      sessionStorage.setItem('google-redirect', '1');
      try {
        await signInWithRedirect(auth, provider);
      } catch (error) {
        sessionStorage.removeItem('google-redirect');
        throw error;
      }
      return null;
    });
  const connect = (provider: Provider, preserveDraft: boolean) =>
    void run(
      () => connectProvider(provider, preserveDraft),
      () => setDialog(null),
    );
  const disconnect = () => void run(api.disconnect, () => setDialog('accounts'));
  const logout = () =>
    void run(
      async () => {
        if (session?.firebase) await firebaseSignOut(firebaseAuth(session.firebase));
        return api.signOut();
      },
      () => {
        sessionStorage.setItem('signed-out', '1');
        setDialog(null);
      },
    );
  const refresh = async () => {
    const value = await api.session();
    setSession(value);
    return value;
  };
  return {
    session,
    pending,
    error,
    setError,
    dialog,
    setDialog,
    initialize,
    signIn,
    google,
    googleRedirect,
    connect,
    disconnect,
    logout,
    refresh,
  };
}
