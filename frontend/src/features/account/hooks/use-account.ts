import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../shared/services/client';
import type { FirebaseWebConfig, Session } from '../../../shared/types/models';

// Firebase is loaded on demand so it stays out of the initial bundle;
// it is only needed when the session carries a Firebase config.
async function firebaseAuth(config: FirebaseWebConfig) {
  const [appModule, authModule] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
  const existing = appModule.getApps().find((app) => app.name === '[DEFAULT]');
  const app = existing ?? appModule.initializeApp(config);
  const auth = existing
    ? authModule.getAuth(app)
    : authModule.initializeAuth(app, {
        persistence: authModule.browserLocalPersistence,
        popupRedirectResolver: authModule.browserPopupRedirectResolver,
      });
  return { auth, authModule };
}

// Remembers that this browser had a signed-in session, so returning users
// skip the public landing flash and the app can prefetch workspace data
// while the session resolves. Cleared as soon as a session resolves
// without a name (signed out or expired).
const signedInHintKey = 'staybook-signed-in';

export function hasSignedInHint() {
  try {
    return localStorage.getItem(signedInHintKey) === '1';
  } catch {
    return false;
  }
}

function setSignedInHint(signedIn: boolean) {
  try {
    if (signedIn) localStorage.setItem(signedInHintKey, '1');
    else localStorage.removeItem(signedInHintKey);
  } catch {
    /* Browser storage may be unavailable. */
  }
}

export type DialogPage = 'profile' | 'privacy' | null;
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
    void run(
      async () => {
        let value = await api.session();
        const redirecting = sessionStorage.getItem('google-redirect') === '1';
        if (value.firebase && redirecting) {
          const { auth, authModule } = await firebaseAuth(value.firebase);
          sessionStorage.removeItem('google-redirect');
          const result = await authModule.getRedirectResult(auth);
          if (!result)
            throw new Error(
              'Google sign-in did not return a result. Please try again or use the popup.',
            );
          value = await api.signIn(await result.user.getIdToken());
        } else if (value.firebase && !value.name && hasSignedInHint()) {
          // Returning user whose server cookie expired: restore the Firebase
          // session silently. A valid server session never needs Firebase
          // here, and first-time visitors never load it on boot. On the
          // landing page the check waits for first interaction so passive
          // visits never download or parse the Firebase chunk; deep links
          // into the workspace check immediately behind the skeleton.
          const firebaseConfig = value.firebase;
          const restoreFirebaseSession = async () => {
            const { auth } = await firebaseAuth(firebaseConfig);
            await auth.authStateReady();
            return auth.currentUser ? api.signIn(await auth.currentUser.getIdToken()) : null;
          };
          if (window.location.pathname !== '/') {
            const restored = await restoreFirebaseSession().catch(() => null);
            if (restored?.name) value = restored;
          } else {
            const onInteraction = () => {
              window.removeEventListener('pointerdown', onInteraction);
              window.removeEventListener('keydown', onInteraction);
              // The session may have resolved signed-out since this listener
              // was attached, which clears the hint; don't load Firebase then.
              if (!hasSignedInHint()) return;
              void restoreFirebaseSession()
                .then((restored) => {
                  if (restored?.name) setSession(restored);
                })
                .catch(() => {
                  /* Keep the anonymous landing; sign-in remains available. */
                });
            };
            window.addEventListener('pointerdown', onInteraction);
            window.addEventListener('keydown', onInteraction);
          }
        }
        if (!value.name && value.preview && !sessionStorage.getItem('signed-out'))
          value = await api.startPreview();
        return value;
      },
    );
  }, [run]);
  useEffect(() => {
    // Initialize the session once when the app connects to the backend.
    // oxlint-disable-next-line react/set-state-in-effect
    initialize();
  }, [initialize]);
  useEffect(() => {
    if (session === null) return;
    setSignedInHint(Boolean(session.name));
  }, [session]);
  useEffect(() => {
    if (!session?.name) return;
    let checking = false;
    const restore = async () => {
      if (checking || busy.current || document.visibilityState !== 'visible') return;
      checking = true;
      try {
        const current = await api.session();
        if (current.name) {
          setSession(current);
        } else if (current.firebase) {
          const { auth } = await firebaseAuth(current.firebase);
          await auth.authStateReady();
          if (auth.currentUser) {
            const restored = await api.signIn(await auth.currentUser.getIdToken());
            setSession(restored);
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
      () => {
        sessionStorage.removeItem('signed-out');
      },
    );
  const google = () =>
    void run(
      async () => {
        if (!session?.firebase) return null;
        try {
          const { auth, authModule } = await firebaseAuth(session.firebase);
          const provider = new authModule.GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          let timedOut = false;
          let timer: ReturnType<typeof setTimeout> | undefined;
          const popup = authModule.signInWithPopup(auth, provider).then(async (result) => {
            if (timedOut) {
              await authModule.signOut(auth);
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
      () => {
        sessionStorage.removeItem('signed-out');
      },
    );
  const googleRedirect = () =>
    void run(async () => {
      if (!session?.firebase) return null;
      const { auth, authModule } = await firebaseAuth(session.firebase);
      const provider = new authModule.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      sessionStorage.setItem('google-redirect', '1');
      try {
        await authModule.signInWithRedirect(auth, provider);
      } catch (error) {
        sessionStorage.removeItem('google-redirect');
        throw error;
      }
      return null;
    });
  const logout = () =>
    void run(
      async () => {
        if (session?.firebase) {
        const { auth, authModule } = await firebaseAuth(session.firebase);
        await authModule.signOut(auth);
      }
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
    logout,
    refresh,
  };
}
