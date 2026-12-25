import { useEffect, useRef, useState } from 'react';
import { api } from '../../../../shared/services/client';
import type { Subscription } from '../../../../shared/types/models';
import type { Workspace } from '../../hooks/use-workspace';
import styles from './SubscriptionPage.module.css';

function activeSubscription(subscription: Subscription | null | undefined) {
  return Boolean(
    subscription &&
      subscription.status === 'active' &&
      subscription.plan !== 'free' &&
      subscription.periodEnd !== null &&
      subscription.periodEnd > Date.now(),
  );
}

function formatDate(value: number) {
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function SubscriptionPage({ workspace }: { workspace: Workspace }) {
  const account = workspace.account;
  const subscription = account.session?.subscription;
  const active = activeSubscription(subscription);
  const usage = workspace.usage;
  const limit = usage?.limit ?? null;
  const unlimited = Boolean(usage && limit === null);
  const endDate = subscription?.periodEnd ? formatDate(subscription.periodEnd) : null;
  const allowance = active ? '1,000' : '10';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<'subscribe' | 'unsubscribe' | null>(null);
  const confirmRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = confirmRef.current;
    if (!dialog) return;
    if (confirm && !dialog.open) dialog.showModal();
    if (!confirm && dialog.open) dialog.close();
  }, [confirm]);

  async function changePlan(action: () => Promise<Subscription>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
      try {
        await account.refresh();
      } catch {
        /* The plan changed on the server; the next session refresh will catch up. */
      }
      await workspace.refreshUsage();
      setConfirm(null);
    } catch (err) {
      setConfirm(null);
      setError(err instanceof Error ? err.message : 'Could not update the subscription.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.page}>
      <div className={styles.heading}>
        <h2>Subscription</h2>
      </div>

      <div className={`card ${styles.card} ${active ? styles.cardActive : ''}`}>
        <div className={styles.row}>
          <div>
            <span className={styles.label}>Current plan</span>
            <h3>{active ? 'Subscriber' : unlimited ? 'Unlimited' : 'Free'}</h3>
          </div>
          {!unlimited && (
            <div className={styles.limit}>
              <strong>{allowance}</strong>
              <span>requests per day</span>
            </div>
          )}
        </div>

        {active && endDate && <p className={styles.status}>Active until {endDate}</p>}

        {usage && limit !== null && (
          <p className={styles.usageLine}>
            {usage.used} of {limit} used today
          </p>
        )}

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <div className={styles.actions}>
          {active ? (
            <button
              className={styles.secondaryButton}
              disabled={busy}
              onClick={() => setConfirm('unsubscribe')}
            >
              Unsubscribe
            </button>
          ) : !unlimited ? (
            <button
              className={`primary ${styles.primaryButton}`}
              disabled={busy}
              onClick={() => setConfirm('subscribe')}
            >
              Subscribe
            </button>
          ) : null}
        </div>

        {!active && !unlimited && <p className={styles.note}>No payment required.</p>}
      </div>

      {confirm && (
        <dialog
          ref={confirmRef}
          className={styles.dialog}
          aria-labelledby="subscription-confirm-title"
          onCancel={(event) => {
            if (busy) event.preventDefault();
            else setConfirm(null);
          }}
          onClose={() => {
            if (!confirmRef.current?.open) setConfirm(null);
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget && !busy) setConfirm(null);
          }}
        >
          <div className={styles.dialogPanel}>
            <h2 id="subscription-confirm-title">
              {confirm === 'unsubscribe' ? 'Unsubscribe?' : 'Start your subscription?'}
            </h2>
            {confirm === 'unsubscribe' ? (
              <>
                <p>
                  You’ll return to the free plan immediately and get 10 AI assistant requests per
                  day.
                </p>
                <div className={styles.dialogActions}>
                  <button type="button" disabled={busy} onClick={() => setConfirm(null)}>
                    Keep subscription
                  </button>
                  <button
                    type="button"
                    className={styles.dangerButton}
                    disabled={busy}
                    onClick={() => void changePlan(() => api.unsubscribe())}
                  >
                    {busy ? 'Canceling…' : 'Unsubscribe'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>You’ll get 1,000 AI assistant requests per day for 30 days.</p>
                <div className={styles.dialogActions}>
                  <button type="button" disabled={busy} onClick={() => setConfirm(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() => void changePlan(() => api.subscribe())}
                  >
                    {busy ? 'Activating…' : 'Subscribe'}
                  </button>
                </div>
              </>
            )}
          </div>
        </dialog>
      )}
    </section>
  );
}
