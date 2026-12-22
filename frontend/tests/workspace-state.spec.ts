import { expect, test } from '@playwright/test';

const session = (name: string | null) => ({
  name,
  preview: true,
  firebase: null,
  chatgpt: false,
  openRouterModel: 'test',
  connection: { id: 'local', provider: 'local', model: 'local', manage: null },
  subscription: null,
});

const records = (name: string) => ({
  properties: [{ id: name, name, address: '', notes: '' }],
  bookings: [],
  payments: [],
  expenses: [],
});

test('waits for a returning owner without showing the landing page', async ({ page }) => {
  await page.route('**/api/booking', (route) => route.fulfill({ json: records('Garden') }));
  await page.route('**/api/booking/assistant/usage', (route) => route.fulfill({ status: 503 }));
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route('**/api/session', async (route) => {
    await promise;
    await route.fulfill({ json: session('Owner') });
  });
  await page.goto('/');
  await expect(page.getByRole('status', { name: 'Loading Staybook' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0);
  resolve();
  await expect(page.getByRole('button', { name: 'Owner' })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Loading Staybook' })).toHaveCount(0);
});

test.describe('calendar date', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('opens the month in the device timezone', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-03-01T00:30:00Z'));
    await page.route('**/api/**', (route) =>
      route.fulfill({
        json:
          new URL(route.request().url()).pathname === '/api/session'
            ? session('Owner')
            : records('Garden'),
      }),
    );
    await page.goto('/');
    await expect(page.getByLabel('Month')).toHaveValue('2027-02');
  });
});

test('ignores an earlier account’s records after switching accounts', async ({ page }) => {
  let releaseFirstRequest!: () => void;
  const firstRequest = new Promise<void>((resolve) => {
    releaseFirstRequest = resolve;
  });
  let recordRequests = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session('First owner') });
    if (path === '/api/auth/logout') return route.fulfill({ json: session(null) });
    if (path === '/api/auth/local') return route.fulfill({ json: session('Second owner') });
    if (path === '/api/booking') {
      recordRequests += 1;
      if (recordRequests === 1) {
        await firstRequest;
        return route.fulfill({ json: records('First apartment') });
      }
      return route.fulfill({ json: records('Second apartment') });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto('/');
  await expect.poll(() => recordRequests).toBe(1);
  await page.getByRole('button', { name: 'First owner' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Start local session' }).click();
  await page.getByRole('link', { name: 'apartments', exact: true }).click();
  await expect(page.getByText('Second apartment')).toBeVisible();
  const firstResponse = page.waitForResponse((response) => response.url().endsWith('/api/booking'));
  releaseFirstRequest();
  await firstResponse;
  await expect(page.getByText('First apartment')).toHaveCount(0);
  await expect(page.getByText('Second apartment')).toBeVisible();
});

test('protected links survive refresh and browser history without flashing empty totals', async ({
  page,
}) => {
  const auth = Promise.withResolvers<void>();
  const data = Promise.withResolvers<void>();
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') {
      await auth.promise;
      return route.fulfill({ json: session('Owner') });
    }
    await data.promise;
    return route.fulfill({ json: records('Garden') });
  });
  await page.goto('/reports');
  await expect(page.getByRole('status', { name: 'Loading workspace' })).toBeVisible();
  await expect(page.getByText('Owner')).toHaveCount(0);
  auth.resolve();
  await expect(page.getByRole('button', { name: 'Owner' })).toBeVisible();
  await expect(page.getByText('Booking value')).toHaveCount(0);
  data.resolve();
  await expect(page.getByText('Payments received')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Payments received')).toBeVisible();
  await page.getByRole('link', { name: 'expenses' }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await page.goBack();
  await expect(page.getByText('Payments received')).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('link', { name: 'expenses' })).toHaveAttribute('aria-current', 'page');
});

test('a signed-out visitor opening a private link returns home without fetching records', async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    return route.fulfill({ json: { ...session(null), preview: false } });
  });
  await page.goto('/bookings');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page).toHaveURL('/');
  expect(requests).toEqual(['/api/session']);
});
