import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../../../../shared/services/client';
import type { Subscription } from '../../../../shared/types/models';
import type { Workspace } from '../../hooks/use-workspace';
import { PayPalCheckout } from './PayPalCheckout';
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
  const periodEnd = subscription?.periodEnd;
  const showCheckout = !active && !unlimited;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [params, setParams] = useSearchParams();
  const paypal = account.session?.paypal;
  const price = paypal && new Intl.NumberFormat(undefined, {
    style: 'currency', currency: paypal.currency,
  }).format(Number(paypal.amount));
  const checkoutResult = params.get('paypal');
  const orderId = checkoutResult === 'return' ? params.get('token') : null;
  const confirmRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = confirmRef.current;
    if (!dialog) return;
    if (confirm && !dialog.open) dialog.showModal();
    if (!confirm && dialog.open) dialog.close();
  }, [confirm]);

  async function changePlan(action: () => Promise<unknown>) {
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
      setConfirm(false);
    } catch (err) {
      setConfirm(false);
      setError(err instanceof Error ? err.message : 'Could not update the subscription.');
    } finally {
      setBusy(false);
    }
  }

  async function refreshPlan() {
    await account.refresh();
    await workspace.refreshUsage();
  }

  return (
    <section className={styles.page}>
      <div className={styles.heading}>
        <h2>Subscription</h2>
      </div>

      <div className={showCheckout ? styles.layout : styles.singlePlan}>
        {showCheckout && (
          <section className={`card ${styles.offer}`} aria-labelledby="subscriber-offer">
            <h3 id="subscriber-offer">Subscriber</h3>
            {paypal && (
              <p className={styles.price}>
                <strong>{price}</strong> <span>{paypal.currency} for 30 days</span>
              </p>
            )}
            <p className={styles.benefit}>Higher daily AI assistant limit</p>

            {paypal ? (
              <div className={styles.checkout}>
                {checkoutResult === 'cancel' && (
                  <p role="status" className={styles.note}>PayPal checkout was canceled.</p>
                )}
                <PayPalCheckout
                  clientId={paypal.clientId}
                  mode={paypal.mode}
                  returnOrderId={orderId}
                  onCaptured={async () => {
                    setParams({}, { replace: true });
                    await refreshPlan();
                  }}
                />
                <p className={styles.note}>{paypal.mode === 'sandbox' ? 'Sandbox payment. No real charge or automatic renewal.' : 'One-time payment. No automatic renewal.'}</p>
              </div>
            ) : (
              <p className={styles.unavailable}>Checkout is currently unavailable.</p>
            )}
          </section>
        )}

        <section
          className={showCheckout ? styles.planSummary : `card ${styles.activePlan}`}
          aria-labelledby="current-subscription"
        >
          <h3 id="current-subscription">{active ? 'Subscriber' : unlimited ? 'Unlimited' : 'Free'}</h3>
          {active && periodEnd && (
            <p className={styles.status}>Active until <time dateTime={new Date(periodEnd).toISOString()}>{formatDate(periodEnd)}</time></p>
          )}

          {usage && limit !== null && (
            <div className={styles.usage}>
              <div className={styles.usageHeading}>
                <span id="subscription-usage-label">AI requests today</span>
                <p><strong>{usage.used.toLocaleString()}</strong> / <span>{limit.toLocaleString()}</span></p>
              </div>
              {limit > 0 && (
                <meter
                  aria-labelledby="subscription-usage-label"
                  min={0}
                  max={limit}
                  value={Math.min(usage.used, limit)}
                />
              )}
            </div>
          )}

          {active && (
            <button className={styles.secondaryButton} disabled={busy} onClick={() => setConfirm(true)}>
              Unsubscribe
            </button>
          )}
          {error && <p className={styles.error} role="alert">{error}</p>}
        </section>
      </div>

      {confirm && (
        <dialog
          ref={confirmRef}
          className={styles.dialog}
          aria-labelledby="subscription-confirm-title"
          onCancel={(event) => {
            if (busy) event.preventDefault();
            else setConfirm(false);
          }}
          onClose={() => {
            if (!confirmRef.current?.open) setConfirm(false);
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget && !busy) setConfirm(false);
          }}
        >
          <div className={styles.dialogPanel}>
            <h2 id="subscription-confirm-title">Unsubscribe?</h2>
            <p>You’ll return to the free plan immediately. Ending access does not issue a refund.</p>
            <div className={styles.dialogActions}>
              <button type="button" disabled={busy} onClick={() => setConfirm(false)}>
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
          </div>
        </dialog>
      )}
    </section>
  );
}
