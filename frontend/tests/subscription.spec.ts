import { expect, test } from '@playwright/test';

const activeUntil = Date.now() + 30 * 24 * 60 * 60 * 1000;
const records = { properties: [], bookings: [], payments: [], expenses: [] };

type MockSubscription = { plan: string; status: string; periodEnd: number | null };

async function mockRoutes(
  page: import('@playwright/test').Page,
  state: {
    subscription: MockSubscription;
    calls: string[];
    checkoutUnavailable?: boolean;
    failSubscribe?: boolean;
    cancelCheckout?: boolean;
    failUnsubscribe?: boolean;
  },
) {
  await page.route('https://www.sandbox.paypal.com/web-sdk/v6/core', route => route.fulfill({
    contentType: 'application/javascript',
    body: `customElements.define('paypal-button', class extends HTMLElement {
      connectedCallback() {
        const button = document.createElement('button');
        button.textContent = 'Pay with PayPal';
        this.replaceChildren(button);
      }
    });
    window.paypal = { createInstance: async () => ({
      findEligibleMethods: async () => ({ isEligible: () => true }),
      createPayPalOneTimePaymentSession: async ({ onApprove, onCancel }) => ({
        start: async (_options, order) => {
          const { orderId } = await order;
          if (${Boolean(state.cancelCheckout)}) onCancel();
          else await onApprove({ orderId });
        }
      })
    }) };`,
  }));
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') {
      return route.fulfill({
        json: {
          name: 'Owner',
          sessionMarker: 'owner-session',
          preview: false,
          paypal: state.checkoutUnavailable ? null : { clientId: 'test-client-id', mode: 'sandbox', amount: '1.00', currency: 'USD' },
          subscription: state.subscription,
          firebase: null,
        },
      });
    }
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant/usage') {
      const limit = state.subscription.plan === 'free' ? 10 : 1000;
      return route.fulfill({ json: { used: 0, limit, resets: 'UTC' } });
    }
    if (path === '/api/subscription/paypal/orders') {
      state.calls.push('checkout');
      if (state.failSubscribe) {
        return route.fulfill({ status: 503, json: { message: 'Subscription is temporarily unavailable.' } });
      }
      return route.fulfill({ json: { id: 'TESTORDER' } });
    }
    if (path === '/api/subscription/paypal/capture') {
      state.calls.push('capture');
      expect(route.request().postDataJSON()).toEqual({ orderId: 'TESTORDER' });
      state.subscription = { plan: 'subscriber', status: 'active', periodEnd: activeUntil };
      return route.fulfill({ json: { completed: true } });
    }
    if (path === '/api/subscription/unsubscribe') {
      state.calls.push('unsubscribe');
      if (state.failUnsubscribe) {
        return route.fulfill({ status: 503, json: { message: 'Could not cancel the subscription right now.' } });
      }
      state.subscription = { plan: 'free', status: 'active', periodEnd: null };
      return route.fulfill({ json: state.subscription });
    }
    return route.fulfill({ status: 404 });
  });
}

test('subscription menu item sits before settings and opens the plan page', async ({ page }) => {
  const state = {
    subscription: { plan: 'free', status: 'active', periodEnd: null } as MockSubscription,
    calls: [] as string[],
    checkoutUnavailable: true,
  };
  await mockRoutes(page, state);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const menu = page.locator('#workspace-menu');
  await expect(menu.getByRole('link', { name: 'Subscription' })).toBeVisible();
  const labels = (await menu.locator('a').allTextContents()).map((label) => label.trim());
  expect(labels.indexOf('Subscription')).toBe(labels.indexOf('Settings') - 1);
  await menu.getByRole('link', { name: 'Subscription' }).click();
  await expect(page).toHaveURL(/\/subscription$/);
  await expect(page.getByRole('heading', { name: 'Subscription', exact: true, level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Free' })).toBeVisible();
  await expect(page.getByText('10', { exact: true })).toBeVisible();
  await expect(page.getByText('Checkout is currently unavailable.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pay with PayPal', exact: true })).toHaveCount(0);
});

test('PayPal approval captures the order automatically and unsubscribe asks for confirmation', async ({ page }) => {
  const state = {
    subscription: { plan: 'free', status: 'active', periodEnd: null } as MockSubscription,
    calls: [] as string[],
  };
  await mockRoutes(page, state);
  await page.goto('/subscription');
  await expect(page.getByRole('heading', { name: 'Subscription', exact: true, level: 2 })).toBeVisible();

  await page.getByRole('button', { name: 'Pay with PayPal', exact: true }).click();
  await expect(page.getByText(/Active until/)).toBeVisible();

  await page.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
  const confirmUnsubscribe = page.getByRole('dialog', { name: 'Unsubscribe?' });
  await expect(confirmUnsubscribe).toBeVisible();
  expect(state.calls).toEqual(['checkout', 'capture']);
  await confirmUnsubscribe.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
  await expect(confirmUnsubscribe).toBeHidden();
  expect(state.calls).toEqual(['checkout', 'capture', 'unsubscribe']);
  await expect(page.getByRole('button', { name: 'Unsubscribe', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pay with PayPal', exact: true })).toBeVisible();
  await expect(page.getByText(/Active until/)).toHaveCount(0);
});

test('canceling PayPal checkout leaves the plan unchanged and does not capture', async ({ page }) => {
  const state = {
    subscription: { plan: 'free', status: 'active', periodEnd: null } as MockSubscription,
    calls: [] as string[],
    cancelCheckout: true,
  };
  await mockRoutes(page, state);
  await page.goto('/subscription');
  await page.getByRole('button', { name: 'Pay with PayPal' }).click();
  await expect(page.getByRole('status')).toContainText('PayPal checkout was canceled.');
  await expect(page.getByRole('heading', { name: 'Free' })).toBeVisible();
  expect(state.calls).toEqual(['checkout']);
});

test('dismissing unsubscribe confirmation leaves the plan active', async ({ page }) => {
  const state = {
    subscription: { plan: 'subscriber', status: 'active', periodEnd: activeUntil } as MockSubscription,
    calls: [] as string[],
  };
  await mockRoutes(page, state);
  await page.goto('/subscription');
  await expect(page.getByText(/Active until/)).toBeVisible();
  await page.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
  const confirmUnsubscribe = page.getByRole('dialog', { name: 'Unsubscribe?' });
  await confirmUnsubscribe.getByRole('button', { name: 'Keep subscription' }).click();
  await expect(confirmUnsubscribe).toBeHidden();
  expect(state.calls).toEqual([]);
  await expect(page.getByRole('button', { name: 'Unsubscribe', exact: true })).toBeVisible();
});

test('a failed order shows an inline error and permits another attempt', async ({ page }) => {
  const state = {
    subscription: { plan: 'free', status: 'active', periodEnd: null } as MockSubscription,
    calls: [] as string[],
    failSubscribe: true,
  };
  await mockRoutes(page, state);
  await page.goto('/subscription');
  await page.getByRole('button', { name: 'Pay with PayPal', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Subscription is temporarily unavailable.');
  await expect(page.getByRole('button', { name: 'Pay with PayPal', exact: true })).toBeVisible();
});

test('a failed unsubscribe keeps the subscription active and closes the confirmation', async ({ page }) => {
  const state = {
    subscription: { plan: 'subscriber', status: 'active', periodEnd: activeUntil } as MockSubscription,
    calls: [] as string[],
    failUnsubscribe: true,
  };
  await mockRoutes(page, state);
  await page.goto('/subscription');
  await expect(page.getByText(/Active until/)).toBeVisible();
  await page.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
  const confirmUnsubscribe = page.getByRole('dialog', { name: 'Unsubscribe?' });
  await confirmUnsubscribe.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Could not cancel the subscription right now.');
  await expect(page.getByRole('button', { name: 'Unsubscribe', exact: true })).toBeVisible();
  await expect(confirmUnsubscribe).toHaveCount(0);
});

test('returning from hosted approval automatically confirms the order once', async ({ page }) => {
  const state = {
    subscription: { plan: 'free', status: 'active', periodEnd: null } as MockSubscription,
    calls: [] as string[],
  };
  await mockRoutes(page, state);
  await page.goto('/subscription?paypal=return&token=TESTORDER');
  await expect(page.getByText(/Active until/)).toBeVisible();
  await expect(page).toHaveURL(/\/subscription$/);
  expect(state.calls).toEqual(['capture']);
});
