import { useEffect, useRef } from 'react';
import type { Session } from '../../../../shared/types/models';
import type { DialogPage } from '../../hooks/use-account';
import styles from './AccountDialog.module.css';
export function AccountDialog({
  page,
  close,
  session,
  pending,
  error,
  logout,
}: {
  page: DialogPage;
  close: () => void;
  session: Session | null;
  pending: boolean;
  error: string;
  logout: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (page && !dialog.open) dialog.showModal();
    if (!page && dialog.open) dialog.close();
  }, [page]);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClose={() => {
        if (!ref.current?.open) close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      aria-labelledby="modal-title"
    >
      <div className={styles.panel}>
        <button className={`${styles.quiet} ${styles.exit}`} aria-label="Close" onClick={close}>
          ×
        </button>
        {page === 'profile' && (
          <>
            <h2 id="modal-title">{session?.name}</h2>
            {session?.subscription && (
              <p className={styles.subscription}>
                <strong>{session.subscription.plan} plan</strong>{' '}
                <span>{session.subscription.status.replace('_', ' ')}</span>
              </p>
            )}
            <p>
              {session?.preview
                ? 'You’re running the app locally without Google sign-in.'
                : 'Signed in with Google.'}{' '}
              Sign out to clear your session.
            </p>
            <button className={styles.option} disabled={pending} onClick={logout}>
              Sign out
            </button>
          </>
        )}
        {page === 'privacy' && (
          <>
            <h2 id="modal-title">Privacy</h2>
            <p>
              Your records are stored on the server. Assistant requests send your message and property
              records to your connected AI provider.
            </p>
          </>
        )}
        {error && page !== 'privacy' && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </dialog>
  );
}
