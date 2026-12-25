import { expect, test } from '@playwright/test';

const activeUntil = Date.parse('2027-01-24T12:00:00Z');
const records = { properties: [], bookings: [], payments: [], expenses: [] };

type MockSubscription = { plan: string; status: string; periodEnd: number | null };

async function mockRoutes(
  page: import('@playwright/test').Page,
  state: {
    subscription: MockSubscription;
    calls: string[];
    failSubscribe?: boolean;
    failUnsubscribe?: boolean;
  },
) {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') {
      return route.fulfill({
        json: {
          name: 'Owner',
          sessionMarker: 'owner-session',
          preview: false,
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
    if (path === '/api/subscription/subscribe') {
      state.calls.push('subscribe');
      if (state.failSubscribe) {
        return route.fulfill({ status: 503, json: { message: 'Subscription is temporarily unavailable.' } });
      }
      state.subscription = { plan: 'subscriber', status: 'active', periodEnd: activeUntil };
      return route.fulfill({ json: state.subscription });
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

test('subscription menu item sits before settings and opens the plan page with benefits', async ({ page }) => {
  const state = {
    subscription: { plan: 'free', status: 'active', periodEnd: null } as MockSubscription,
    calls: [] as string[],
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
  await expect(page.getByRole('heading', { name: 'Why subscribe' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Free vs Subscriber' })).toBeVisible();
  await expect(page.getByText('1,000 requests a day', { exact: true })).toBeVisible();
});

test('subscribing and unsubscribing require confirmation and update the plan after backend success', async ({ page }) => {
  const state = {
    subscription: { plan: 'free', status: 'active', periodEnd: null } as MockSubscription,
    calls: [] as string[],
  };
  await mockRoutes(page, state);
  await page.goto('/subscription');
  await expect(page.getByRole('heading', { name: 'Subscription', exact: true, level: 2 })).toBeVisible();

  await page.getByRole('button', { name: 'Subscribe', exact: true }).click();
  const confirmSubscribe = page.getByRole('dialog', { name: 'Start your subscription?' });
  await expect(confirmSubscribe).toBeVisible();
  expect(state.calls).toEqual([]);
  await confirmSubscribe.getByRole('button', { name: 'Subscribe', exact: true }).click();
  await expect(confirmSubscribe).toBeHidden();
  expect(state.calls).toEqual(['subscribe']);
  await expect(page.getByRole('button', { name: 'Subscribe', exact: true })).toHaveCount(0);
  await expect(page.getByText(/Active until/)).toBeVisible();

  await page.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
  const confirmUnsubscribe = page.getByRole('dialog', { name: 'Unsubscribe?' });
  await expect(confirmUnsubscribe).toBeVisible();
  expect(state.calls).toEqual(['subscribe']);
  await confirmUnsubscribe.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
  await expect(confirmUnsubscribe).toBeHidden();
  expect(state.calls).toEqual(['subscribe', 'unsubscribe']);
  await expect(page.getByRole('button', { name: 'Unsubscribe', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Subscribe', exact: true })).toBeVisible();
  await expect(page.getByText(/Active until/)).toHaveCount(0);
});

test('dismissing confirmation dialogs leaves the plan unchanged', async ({ page }) => {
  const state = {
    subscription: { plan: 'free', status: 'active', periodEnd: null } as MockSubscription,
    calls: [] as string[],
  };
  await mockRoutes(page, state);
  await page.goto('/subscription');
  await page.getByRole('button', { name: 'Subscribe', exact: true }).click();
  const confirmSubscribe = page.getByRole('dialog', { name: 'Start your subscription?' });
  await confirmSubscribe.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirmSubscribe).toBeHidden();
  expect(state.calls).toEqual([]);
  await expect(page.getByRole('button', { name: 'Subscribe', exact: true })).toBeVisible();

  state.subscription = { plan: 'subscriber', status: 'active', periodEnd: activeUntil };
  await page.reload();
  await expect(page.getByText(/Active until/)).toBeVisible();
  await page.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
  const confirmUnsubscribe = page.getByRole('dialog', { name: 'Unsubscribe?' });
  await confirmUnsubscribe.getByRole('button', { name: 'Keep subscription' }).click();
  await expect(confirmUnsubscribe).toBeHidden();
  expect(state.calls).toEqual([]);
  await expect(page.getByRole('button', { name: 'Unsubscribe', exact: true })).toBeVisible();
});

test('a failed subscribe shows an inline error and closes the confirmation', async ({ page }) => {
  const state = {
    subscription: { plan: 'free', status: 'active', periodEnd: null } as MockSubscription,
    calls: [] as string[],
    failSubscribe: true,
  };
  await mockRoutes(page, state);
  await page.goto('/subscription');
  await page.getByRole('button', { name: 'Subscribe', exact: true }).click();
  const confirmSubscribe = page.getByRole('dialog', { name: 'Start your subscription?' });
  await confirmSubscribe.getByRole('button', { name: 'Subscribe', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Subscription is temporarily unavailable.');
  await expect(page.getByRole('button', { name: 'Subscribe', exact: true })).toBeVisible();
  await expect(confirmSubscribe).toHaveCount(0);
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
