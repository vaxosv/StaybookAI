import { expect, test } from '@playwright/test';

const session = {
  name: 'Owner',
  preview: true,
  firebase: null,
  chatgpt: false,
  connection: { id: 'local', provider: 'local', model: 'local', manage: null },
  subscription: null,
};
const garden = { id: 'garden', name: 'Garden', address: '1 Main St', notes: 'Quiet' };
const loft = { id: 'loft', name: 'Loft', address: '', notes: '' };
const booking = {
  id: 'b1',
  propertyId: 'garden',
  guest: 'Alex',
  contact: '',
  checkIn: '2027-06-10',
  checkOut: '2027-06-14',
  priceCents: 50000,
  paymentStatus: 'unpaid',
  notes: '',
  canceled: 0,
};

test('owner removes an apartment with a warning about remaining bookings', async ({ page }) => {
  const records = {
    properties: [{ ...garden }, { ...loft }],
    archivedProperties: [] as typeof garden[],
    bookings: [{ ...booking }],
    payments: [],
    expenses: [],
  };
  const archiveBodies: unknown[] = [];
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking/assistant/usage') return route.fulfill({ status: 503 });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/property-archive') {
      const body = route.request().postDataJSON() as { id: string };
      archiveBodies.push(body);
      const index = records.properties.findIndex((property) => property.id === body.id);
      if (index >= 0) {
        records.archivedProperties.push(records.properties[index]);
        records.properties.splice(index, 1);
      }
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });

  await page.goto('/apartments');
  await expect(page.getByRole('heading', { name: 'Apartments' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Garden' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove this apartment?' });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText('1 non-canceled booking will keep this apartment name.'),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Remove apartment' }).click();
  await expect.poll(() => archiveBodies.length).toBe(1);
  expect(archiveBodies[0]).toEqual({ id: 'garden' });
  await expect(page.getByRole('dialog', { name: 'Remove this apartment?' })).toBeHidden();
  await expect(page.getByText('Garden', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Loft', { exact: true })).toBeVisible();
});

test('archived apartment names stay readable and editable on existing bookings only', async ({ page }) => {
  const records = {
    properties: [{ ...loft }],
    archivedProperties: [{ ...garden }],
    bookings: [{ ...booking }],
    payments: [],
    expenses: [
      {
        id: 'e1',
        propertyId: 'garden',
        description: 'Cleaning',
        date: '2027-06-01',
        amountCents: 5000,
      },
    ],
  };
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking/assistant/usage') return route.fulfill({ status: 503 });
    if (path === '/api/booking') return route.fulfill({ json: records });
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });

  await page.goto('/bookings');
  await expect(page.getByText('Garden', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add booking' }).click();
  await expect(page.getByLabel('Apartment').locator('option')).toHaveText([
    'Select apartment',
    'Loft',
  ]);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Apartment')).toHaveValue('garden');
  await expect(
    page.getByLabel('Apartment').getByRole('option', { name: 'Garden (removed)' }),
  ).toBeAttached();

  await page.goto('/expenses');
  await expect(page.getByText('Cleaning')).toBeVisible();
  await expect(page.getByText('Garden', { exact: true })).toBeVisible();
});
