import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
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

const benefits = [
  '1,000 AI assistant requests per day',
  'Active for 30 days from the moment you subscribe',
  'Cancel anytime to return to the free plan',
  'Apartments, bookings, expenses and reports stay the same',
];

export function SubscriptionPage({ workspace }: { workspace: Workspace }) {
  const account = workspace.account;
  const subscription = account.session?.subscription;
  const active = activeSubscription(subscription);
  const usage = workspace.usage;
  const limit = usage?.limit ?? null;
  const unlimited = Boolean(usage && limit === null);
  const endDate = subscription?.periodEnd ? formatDate(subscription.periodEnd) : null;
  const allowance = unlimited ? 'Unlimited' : active ? '1,000' : '10';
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
        <p>Get 1,000 AI assistant requests a day for 30 days.</p>
      </div>

      <div className={`card ${styles.card} ${active ? styles.cardActive : ''}`}>
        <div className={styles.row}>
          <div>
            <span className={styles.label}>Current plan</span>
            <h3>{active ? 'Subscriber' : unlimited ? 'Unlimited' : 'Free'}</h3>
          </div>
          <div className={styles.limit}>
            <strong>{allowance}</strong>
            <span>requests per day</span>
          </div>
        </div>

        <p className={styles.status}>
          {active
            ? `Active until ${endDate}. Your plan reverts to 10 requests a day after that.`
            : unlimited
              ? 'Your account has unlimited AI assistant usage.'
              : 'You have 10 AI assistant requests per day.'}
        </p>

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

        <p className={styles.note}>
          {active
            ? 'Cancel anytime to return to the free plan immediately.'
            : 'No payment required. One click activates 30 days.'}
        </p>

        <hr className={styles.divider} />

        <div className={styles.benefits}>
          <h3>What you get</h3>
          <ul>
            {benefits.map((benefit) => (
              <li key={benefit}>
                <span className={styles.check} aria-hidden="true">
                  <Check size={15} />
                </span>
                {benefit}
              </li>
            ))}
          </ul>
        </div>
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
                <p>
                  You’ll get 1,000 AI assistant requests per day for 30 days. No payment required
                  right now.
                </p>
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
