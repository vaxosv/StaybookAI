export type SubscriptionStatus = 'active' | 'past_due' | 'canceled' | 'expired';

export interface SubscriptionState {
  plan: string;
  status: SubscriptionStatus;
  periodEnd: number | null;
}

export const subscriptionPeriodMs = 30 * 24 * 60 * 60 * 1000;

/** A subscription is usable only while paid/active, non-free and not past its period end. */
export function isSubscriptionActive(
  subscription: SubscriptionState | null | undefined,
  now = Date.now(),
) {
  return Boolean(
    subscription &&
      subscription.status === 'active' &&
      subscription.plan !== 'free' &&
      subscription.periodEnd !== null &&
      subscription.periodEnd > now,
  );
}
