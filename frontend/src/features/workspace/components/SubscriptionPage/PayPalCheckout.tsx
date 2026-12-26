import { createElement, useEffect, useEffectEvent, useState } from 'react';
import { api } from '../../../../shared/services/client';
import styles from './SubscriptionPage.module.css';

type CheckoutSession = {
  start(options: { presentationMode: 'auto' }, order: Promise<{ orderId: string }>): Promise<unknown>;
};

type PayPalSdk = {
  createInstance(options: { clientId: string; components: string[] }): Promise<{
    findEligibleMethods(): Promise<{ isEligible(method: string): boolean }>;
    createPayPalOneTimePaymentSession(callbacks: {
      onApprove(data: { orderId: string }): Promise<unknown>;
      onCancel(): void;
      onError(): void;
    }): Promise<CheckoutSession>;
  }>;
};

let sdkPromise: Promise<PayPalSdk> | undefined;

function loadSdk(mode: 'sandbox' | 'live') {
  sdkPromise ??= new Promise<PayPalSdk>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = mode === 'live'
      ? 'https://www.paypal.com/web-sdk/v6/core'
      : 'https://www.sandbox.paypal.com/web-sdk/v6/core';
    script.async = true;
    script.onload = () => {
      const sdk = (window as Window & { paypal?: PayPalSdk }).paypal;
      if (sdk) resolve(sdk);
      else reject(new Error('Could not load PayPal Checkout.'));
    };
    script.onerror = () => reject(new Error('Could not load PayPal Checkout.'));
    document.head.append(script);
  });
  return sdkPromise;
}

export function PayPalCheckout({ clientId, mode, returnOrderId, onCaptured }: {
  clientId: string;
  mode: 'sandbox' | 'live';
  returnOrderId: string | null;
  onCaptured(): Promise<void>;
}) {
  const [session, setSession] = useState<CheckoutSession>();
  const [pendingOrder, setPendingOrder] = useState(returnOrderId);
  const [busy, setBusy] = useState(Boolean(returnOrderId));
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function capture(orderId: string) {
    setBusy(true);
    setError('');
    setPendingOrder(orderId);
    try {
      const result = await api.captureSubscriptionOrder(orderId);
      setPendingOrder(null);
      setStatus('Payment confirmed.');
      await onCaptured();
      return result;
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not confirm your PayPal payment.');
    } finally {
      setBusy(false);
    }
  }

  const approve = useEffectEvent(capture);

  useEffect(() => {
    if (returnOrderId) return;
    let mounted = true;
    async function prepare() {
      const sdk = await loadSdk(mode);
      const instance = await sdk.createInstance({ clientId, components: ['paypal-payments'] });
      if (!(await instance.findEligibleMethods()).isEligible('paypal')) {
        throw new Error('PayPal is unavailable for this checkout.');
      }
      return instance.createPayPalOneTimePaymentSession({
        onApprove: ({ orderId }) => approve(orderId),
        onCancel: () => {
          setStatus('PayPal checkout was canceled.');
          setBusy(false);
        },
        onError: () => {
          setError(previous => previous || 'PayPal checkout could not finish. Please try again.');
          setBusy(false);
        },
      });
    }
    void prepare().then(
      checkout => { if (mounted) setSession(checkout); },
      error => { if (mounted) setError(error.message); },
    );
    return () => { mounted = false; };
  }, [clientId, mode, returnOrderId]);

  useEffect(() => {
    if (!returnOrderId) return;
    let mounted = true;
    void Promise.resolve().then(() => {
      if (mounted) return approve(returnOrderId);
    });
    return () => { mounted = false; };
  }, [returnOrderId]);

  async function start() {
    if (!session || busy) return;
    setBusy(true);
    setStatus('');
    setError('');
    try {
      await session.start(
        { presentationMode: 'auto' },
        api.createSubscriptionOrder().then(({ id }) => ({ orderId: id })),
      );
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not open PayPal Checkout.');
      setBusy(false);
    }
  }

  return (
    <div>
      <div className={styles.paymentAction} aria-busy={busy}>
        {!returnOrderId && !pendingOrder && session && !busy && createElement('paypal-button', {
          type: 'pay',
          className: `paypal-gold ${styles.paypalButton}`,
          onClick: () => void start(),
        })}
        {!returnOrderId && !pendingOrder && busy && <p role="status">Opening PayPal…</p>}
        {!returnOrderId && !session && !error && <p role="status">Loading PayPal…</p>}
        {pendingOrder && (
          <button className={`primary ${styles.primaryButton}`} disabled={busy} onClick={() => void capture(pendingOrder)}>
            {busy ? 'Confirming payment…' : 'Retry payment confirmation'}
          </button>
        )}
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {status && <p role="status" className={styles.note}>{status}</p>}
    </div>
  );
}
