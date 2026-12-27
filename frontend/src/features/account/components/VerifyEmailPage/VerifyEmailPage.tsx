import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { paths } from '../../../../app/paths';
import { api } from '../../../../shared/services/client';
import type { EmailState } from '../../../../shared/types/models';
import type { useAccount } from '../../hooks/use-account';
import styles from './VerifyEmailPage.module.css';

const invalidMessage = 'This verification link is invalid or has expired.';
type Status =
  | { status: 'verifying' }
  | { status: 'success'; email: string | null }
  | { status: 'error'; message: string };

export function VerifyEmailPage({ account }: { account: ReturnType<typeof useAccount> }) {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [state, setState] = useState<Status>(() =>
    token ? { status: 'verifying' } : { status: 'error', message: invalidMessage },
  );
  const request = useRef<{ token: string; promise: Promise<EmailState> } | null>(null);
  const accountRef = useRef(account);
  useEffect(() => {
    accountRef.current = account;
  }, [account]);

  useEffect(() => {
    if (!token) return;
    if (request.current?.token !== token) {
      request.current = { token, promise: api.verifyEmail(token) };
    }
    let active = true;
    request.current.promise
      .then(async (result) => {
        if (!active) return;
        setState({ status: 'success', email: result.email });
        if (accountRef.current.session?.name) {
          try {
            await accountRef.current.refresh();
          } catch {
            /* The address is verified on the server; the next refresh will catch up. */
          }
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setState({ status: 'error', message: err instanceof Error ? err.message : invalidMessage });
      });
    return () => {
      active = false;
    };
  }, [token]);

  const signedIn = Boolean(account.session?.name);
  return (
    <main className={styles.page}>
      <h1>{state.status === 'success' ? 'Email verified' : 'Verify email'}</h1>
      {state.status === 'verifying' && <p role="status">Verifying your email…</p>}
      {state.status === 'success' &&
        (state.email ? <p>{state.email} is verified.</p> : <p>Your email address is verified.</p>)}
      {state.status === 'error' && (
        <p role="alert" className={styles.error}>
          {state.message}
        </p>
      )}
      {state.status === 'success' && (
        <Link className={styles.action} to={signedIn ? paths.settings : '/'}>
          Continue to Staybook
        </Link>
      )}
      {state.status === 'error' && (
        <Link className={styles.action} to={signedIn ? paths.settings : '/'}>
          Back to Staybook
        </Link>
      )}
    </main>
  );
}
