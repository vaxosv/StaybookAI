import { expect, test } from '@playwright/test';

const session = (name: string | null) => ({
  name,
  preview: true,
  firebase: null,
  chatgpt: false,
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
  await page.addInitScript(() => localStorage.setItem('staybook-signed-in', '1'));
  await page.goto('/');
  await expect(page.getByRole('status', { name: 'Loading workspace' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0);
  resolve();
  await expect(page.getByRole('button', { name: 'Owner' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Daily overview' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'All time' })).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Loading workspace' })).toHaveCount(0);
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
    await expect(page.getByLabel('Month', { exact: true })).toHaveValue('2027-02');
  });
});

test('calendar filters, booking search and report dates stay in the URL', async ({ page }) => {
  await page.route('**/api/**', (route) =>
    route.fulfill({
      json:
        new URL(route.request().url()).pathname === '/api/session'
          ? session('Owner')
          : records('Garden'),
    }),
  );
  await page.goto('/dashboard');
  await page.getByRole('button', { name: /Arrivals/ }).click();
  await expect(page).toHaveURL(/filter=0/);
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
  const month = new URL(page.url()).searchParams.get('month');
  expect(month).toBeTruthy();
  await expect(page.getByLabel('Month', { exact: true })).toHaveValue(month!);
  await page.reload();
  await expect(page.getByLabel('Month', { exact: true })).toHaveValue(month!);
  await expect(page.getByRole('button', { name: /Arrivals/ })).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/bookings');
  await page.getByRole('searchbox').fill('Alex');
  await expect(page).toHaveURL(/q=Alex/);
  await page.reload();
  await expect(page.getByRole('searchbox')).toHaveValue('Alex');

  await page.goto('/reports');
  await page.getByLabel('From', { exact: true }).fill('2026-02-01');
  await expect(page).toHaveURL(/from=2026-02-01/);
  await page.reload();
  await expect(page.getByLabel('From', { exact: true })).toHaveValue('2026-02-01');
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
  await page.getByRole('button', { name: 'Open menu' }).click();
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
  await expect(page.getByText('Payments received').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'All-time overview' })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Payments received').first()).toBeVisible();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('link', { name: 'expenses' }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await page.goBack();
  await expect(page.getByText('Payments received').first()).toBeVisible();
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

test('help opens separately and preserves the calendar month and unsent chat', async ({ page }) => {
  await page.route('**/api/**', (route) =>
    route.fulfill({
      json: route.request().url().endsWith('/session') ? session('Owner') : records('Studio'),
    }),
  );
  await page.goto('/dashboard');
  const month = page.getByLabel('Month', { exact: true });
  const original = await month.inputValue();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(month).not.toHaveValue(original);
  const next = await month.inputValue();
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();
  await page.getByLabel('Your message').fill('Check availability');
  await page.getByRole('link', { name: 'Help', exact: true }).click();
  await expect(page).toHaveURL('/help');
  await page.getByText('Bookings and payments', { exact: true }).click();
  await expect(page.getByText(/Marking a stay paid/)).toBeVisible();
  await page.getByText('AI assistant', { exact: true }).click();
  await expect(
    page.getByText(/Free accounts get 5 assistant requests a day; active subscribers get 20\./),
  ).toBeVisible();
  await page.goBack();
  await expect(month).toHaveValue(next);
  await expect(page.getByLabel('Your message')).toHaveValue('Check availability');
});

test('booking, payment and expense forms open only on request', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/session', (route) => route.fulfill({ json: session('Owner') }));
  await page.route('**/api/booking', (route) => route.fulfill({ json: records('Garden') }));
  await page.route('**/api/booking/assistant/usage', (route) => route.fulfill({ status: 503 }));
  await page.route('**/api/booking/expense', (route) => route.fulfill({ json: { id: 'test' } }));
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  const guest = page.getByLabel('Guest name');
  const amount = page.getByLabel('Amount (USD)');
  await page.goto('/bookings');
  await expect(page.getByRole('searchbox')).toBeVisible();
  await expect(guest).toBeHidden();
  await expect(amount).toBeHidden();
  await click('Add booking');
  await expect(guest).toBeVisible();
  await expect(amount).toBeHidden();
  await click('Cancel');
  await click('Record payment');
  await expect(amount).toBeVisible();
  await expect(guest).toBeHidden();
  await click('Cancel');
  await page.getByRole('link', { name: 'Calendar' }).click();
  await click('Add booking');
  await expect(guest).toBeVisible();
  await page.getByRole('link', { name: 'Expenses' }).click();
  await expect(page.getByRole('heading', { name: 'Expenses' })).toBeVisible();
  await expect(amount).toBeHidden();
  await click('Add expense');
  await page.getByLabel('Description').fill('Cleaning');
  await click('Cancel');
  await click('Add expense');
  await expect(page.getByLabel('Description')).toHaveValue('');
  await page.getByLabel('Description').fill('Cleaning');
  await page.getByLabel('Date', { exact: true }).fill('2026-12-23');
  await amount.fill('20');
  await click('Add expense');
  await expect(amount).toBeHidden();
  await page.getByRole('link', { name: 'Bookings' }).click();
  await expect(page.getByRole('searchbox')).toBeVisible();
  await expect(guest).toBeHidden();
});

test('booking details lists payments recorded for that guest', async ({ page }) => {
  await page.route('**/api/session', (route) => route.fulfill({ json: session('Owner') }));
  await page.route('**/api/booking/assistant/usage', (route) => route.fulfill({ status: 503 }));
  await page.route('**/api/booking', (route) =>
    route.fulfill({
      json: {
        properties: [{ id: 'p', name: 'Garden', address: '', notes: '' }],
        bookings: [
          {
            id: 'b1',
            propertyId: 'p',
            guest: 'Alex',
            contact: '',
            checkIn: '2027-06-10',
            checkOut: '2027-06-14',
            priceCents: 80000,
            paymentStatus: 'partial',
            notes: '',
            canceled: 0,
          },
          {
            id: 'b2',
            propertyId: 'p',
            guest: 'Sam',
            contact: '',
            checkIn: '2027-07-01',
            checkOut: '2027-07-03',
            priceCents: 99900,
            paymentStatus: 'paid',
            notes: '',
            canceled: 0,
          },
        ],
        payments: [
          { id: 'pay1', bookingId: 'b1', date: '2027-06-01', amountCents: 30000 },
          { id: 'pay2', bookingId: 'b1', date: '2027-05-20', amountCents: 15000 },
          { id: 'pay3', bookingId: 'b2', date: '2027-06-02', amountCents: 99900 },
        ],
        expenses: [],
      },
    }),
  );
  await page.goto('/bookings');
  const alexCard = page.locator('article').filter({ hasText: 'Alex' });
  await expect(alexCard.getByText('$450.00')).toBeVisible();
  await alexCard.getByRole('button', { name: 'View details' }).click();
  const payments = page.getByRole('region', { name: 'Payments' });
  await expect(payments.getByText('$450.00 received in 2 payments')).toBeVisible();
  await expect(payments.getByText('Jun 1, 2027')).toBeVisible();
  await expect(payments.getByText('$300.00')).toBeVisible();
  await expect(payments.getByText('May 20, 2027')).toBeVisible();
  await expect(payments.getByText('$150.00')).toBeVisible();
  await expect(payments.getByText('$999.00')).toHaveCount(0);
});
