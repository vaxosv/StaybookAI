import { Modal } from '../../../../shared/components/Modal/Modal';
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
  if (!page) return null;

  if (page === 'privacy') {
    return (
      <Modal title="Privacy" onDismiss={close} showClose>
        <p>Your records are stored on the server.</p>
        <p>When you use the assistant, it sends your message and property records to the AI provider.</p>
      </Modal>
    );
  }

  const subscription = session?.subscription;
  return (
    <Modal
      title={session?.name || 'Account'}
      onDismiss={close}
      showClose
      dismissDisabled={pending}
      actions={
        <button type="button" disabled={pending} onClick={logout}>
          {pending ? 'Signing out…' : 'Sign out'}
        </button>
      }
    >
      <p>{session?.preview ? 'Local preview' : 'Signed in with Google'}</p>
      {subscription && (
        <dl className={styles.details}>
          <dt>Plan</dt>
          <dd>{subscription.plan}</dd>
          <dt>Status</dt>
          <dd>{subscription.status.replace('_', ' ')}</dd>
        </dl>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </Modal>
  );
}
