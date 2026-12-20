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
  await page.getByRole('button', { name: 'apartments', exact: true }).click();
  await expect(page.getByText('Second apartment')).toBeVisible();
  const firstResponse = page.waitForResponse((response) =>
    response.url().endsWith('/api/booking'),
  );
  releaseFirstRequest();
  await firstResponse;
  await expect(page.getByText('First apartment')).toHaveCount(0);
  await expect(page.getByText('Second apartment')).toBeVisible();
});
