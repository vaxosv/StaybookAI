import { useEffect, useRef, useState } from 'react';
import { BadgeCheck, Check } from 'lucide-react';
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
  {
    title: '1,000 requests a day',
    detail:
      '100× the free allowance for availability, guest messages, bookings and questions about your records.',
  },
  {
    title: 'One full month',
    detail: 'Active for 30 days from the moment you subscribe.',
  },
  {
    title: 'Cancel anytime',
    detail: 'Unsubscribe to return to the free plan immediately — your limit goes back to 10 a day.',
  },
  {
    title: 'Everything else stays the same',
    detail: 'Apartments, bookings, payments, expenses, reports and privacy work as usual.',
  },
];

const comparison: [string, string, string][] = [
  ['AI assistant requests per day', '10', '1,000'],
  ['Apartments, bookings, expenses & reports', 'Included', 'Included'],
  ['Daily usage reset', 'Midnight UTC', 'Midnight UTC'],
  ['Plan length', '—', '30 days'],
  ['Price', 'Free', 'No payment required'],
];

export function SubscriptionPage({ workspace }: { workspace: Workspace }) {
  const account = workspace.account;
  const subscription = account.session?.subscription;
  const active = activeSubscription(subscription);
  const usage = workspace.usage;
  const limit = usage?.limit ?? null;
  const unlimited = Boolean(usage && limit === null);
  const percent =
    usage && limit !== null && limit > 0
      ? Math.min(100, Math.round((usage.used / limit) * 100))
      : 0;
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
        <p>Choose how much your AI assistant can do each day.</p>
      </div>

      <div className={styles.grid}>
        <div className={`card ${styles.planCard}`}>
          <div className={styles.planTop}>
            <h3>{active ? 'Subscriber' : unlimited ? 'Unlimited' : 'Free'}</h3>
            {active && (
              <span className={styles.badgeActive}>
                <BadgeCheck size={15} aria-hidden="true" /> Active
              </span>
            )}
          </div>

          <div className={styles.metric}>
            <strong>{allowance}</strong>
            <span>requests per day</span>
          </div>

          {usage && limit !== null && (
            <div className={styles.usage}>
              <span>
                {usage.used} of {limit} used today
              </span>
              <div
                className={styles.track}
                role="progressbar"
                aria-label="AI usage today"
                aria-valuemin={0}
                aria-valuemax={limit}
                aria-valuenow={Math.min(usage.used, limit)}
              >
                <i style={{ width: `${percent}%` }} />
              </div>
            </div>
          )}

          <p className={styles.status}>
            {active
              ? `Active until ${endDate}. After that you’ll return to the free plan with 10 requests per day.`
              : unlimited
                ? 'Your account has unlimited AI assistant usage.'
                : 'You’re on the free plan with 10 AI assistant requests per day.'}
          </p>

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

          {!unlimited && (
            <p className={styles.note}>
              {active
                ? 'Unsubscribe to return to the free plan immediately.'
                : 'No payment required. Your plan starts immediately after you confirm.'}
            </p>
          )}
        </div>

        <section className={`card ${styles.benefitsCard}`} aria-labelledby="benefits-title">
          <h3 id="benefits-title">Why subscribe</h3>
          <ul className={styles.benefits}>
            {benefits.map(({ title, detail }) => (
              <li key={title}>
                <span className={styles.check} aria-hidden="true">
                  <Check size={15} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <span>{detail}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className={`card ${styles.tableCard}`} aria-labelledby="compare-title">
        <h3 id="compare-title">Free vs Subscriber</h3>
        <div className={styles.tableWrap}>
          <table className={styles.compareTable}>
            <thead>
              <tr>
                <th scope="col">Feature</th>
                <th scope="col">Free</th>
                <th scope="col" className={styles.subscriberCol}>
                  Subscriber
                </th>
              </tr>
            </thead>
            <tbody>
              {comparison.map(([label, free, subscriber]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{free}</td>
                  <td className={styles.subscriberCol}>{subscriber}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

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
