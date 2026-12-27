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
const emptyRecords = {
  properties: [],
  archivedProperties: [],
  bookings: [],
  payments: [],
  expenses: [],
};

test('first-run owner is asked about their first apartment and confirms its creation', async ({ page }) => {
  const records = structuredClone(emptyRecords);
  const assistantBodies: Record<string, unknown>[] = [];
  const saved: unknown[] = [];
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking/assistant/usage')
      return route.fulfill({ json: { used: 0, limit: 5, resets: 'UTC' } });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      assistantBodies.push(body);
      return route.fulfill({
        json: {
          action: 'property',
          message: 'Review this apartment before adding it.',
          data: JSON.stringify({ name: 'Garden', address: '12 Main St', notes: '' }),
          propertyDraft: {
            operation: 'create',
            existingPropertyId: null,
            name: 'Garden',
            address: '12 Main St',
            notes: '',
          },
        },
      });
    }
    if (path === '/api/booking/property') {
      const body = route.request().postDataJSON() as typeof garden;
      saved.push(body);
      records.properties.push({ id: 'garden', ...body });
      return route.fulfill({ json: { id: 'garden' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });

  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();
  await expect(page.getByText(/You don't have any apartments yet/)).toBeVisible();
  expect(assistantBodies).toHaveLength(0);

  await page.getByLabel('Your message').fill('Garden, 12 Main St');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Review proposed new apartment')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm change' })).toBeVisible();
  expect(assistantBodies).toHaveLength(1);
  expect(assistantBodies[0].history).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ role: 'assistant', text: expect.stringContaining('first apartment') }),
    ]),
  );
  expect(saved).toHaveLength(0);

  await page.getByRole('button', { name: 'Confirm change' }).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toEqual({ name: 'Garden', address: '12 Main St', notes: '' });
  await expect(page.getByText('Apartment "Garden" added.')).toBeVisible();
});

test('owner with an archived apartment does not see first-run onboarding', async ({ page }) => {
  const records = {
    properties: [],
    archivedProperties: [{ id: 'old', name: 'Old House', address: '', notes: '' }],
    bookings: [],
    payments: [],
    expenses: [],
  };
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking/assistant/usage')
      return route.fulfill({ json: { used: 0, limit: 5, resets: 'UTC' } });
    if (path === '/api/booking') return route.fulfill({ json: records });
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();
  await expect(page.getByText(/You don't have any apartments yet/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Who’s arriving this week?' })).toBeVisible();
});

test('assistant edit choice is resolved without another normal call and saves only on confirm', async ({ page }) => {
  const records = {
    properties: [{ ...garden }, { ...loft }],
    archivedProperties: [],
    bookings: [],
    payments: [],
    expenses: [],
  };
  const bodies: Record<string, unknown>[] = [];
  const saves: unknown[] = [];
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking/assistant/usage')
      return route.fulfill({ json: { used: 0, limit: 5, resets: 'UTC' } });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      bodies.push(body);
      if (body.selection) {
        return route.fulfill({
          json: {
            action: 'property-edit',
            message: 'Review these apartment changes before saving them.',
            data: JSON.stringify({
              id: 'garden',
              data: { name: 'Sunset', address: '1 Main St', notes: 'Quiet' },
            }),
            propertyDraft: {
              operation: 'edit',
              existingPropertyId: 'garden',
              name: 'Sunset',
              address: '1 Main St',
              notes: 'Quiet',
            },
          },
        });
      }
      return route.fulfill({
        json: {
          action: 'none',
          message: 'Which apartment should I edit?',
          data: '',
          propertyDraft: {
            operation: 'edit',
            existingPropertyId: null,
            name: 'Sunset',
            address: '',
            notes: '',
          },
          choices: {
            field: 'propertyId',
            options: [
              { label: 'Garden', value: 'garden' },
              { label: 'Loft', value: 'loft' },
            ],
          },
        },
      });
    }
    if (path === '/api/booking/property-edit') {
      saves.push(route.request().postDataJSON());
      return route.fulfill({ json: { id: 'garden' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });

  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();
  await page.getByLabel('Your message').fill('Rename Garden to Sunset');
  await page.getByRole('button', { name: 'Send message' }).click();
  const options = page.getByRole('group', { name: 'Choose an apartment' });
  await expect(options.getByRole('button', { name: 'Garden' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Discard apartment change' })).toBeVisible();
  await options.getByRole('button', { name: 'Garden' }).click();
  await expect(page.getByText('Review proposed apartment changes')).toBeVisible();
  await expect(page.getByText('Sunset', { exact: true })).toBeVisible();
  expect(bodies).toHaveLength(2);
  expect(bodies[1]).toMatchObject({
    selection: { field: 'propertyId', value: 'garden' },
    propertyDraft: { operation: 'edit', existingPropertyId: null, name: 'Sunset' },
  });
  expect(saves).toHaveLength(0);

  await page.getByRole('button', { name: 'Confirm change' }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toEqual({
    id: 'garden',
    data: { name: 'Sunset', address: '1 Main St', notes: 'Quiet' },
  });
  await expect(page.getByText('Apartment renamed from "Garden" to "Sunset".')).toBeVisible();
});

test('discard apartment change clears a pending property draft without saving', async ({ page }) => {
  const records = {
    properties: [{ ...garden }],
    archivedProperties: [],
    bookings: [],
    payments: [],
    expenses: [],
  };
  const bodies: Record<string, unknown>[] = [];
  let saves = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking/assistant/usage')
      return route.fulfill({ json: { used: 0, limit: 5, resets: 'UTC' } });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      bodies.push(body);
      if (body.message === 'Hello') {
        return route.fulfill({ json: { action: 'none', message: 'Hello owner', data: '' } });
      }
      return route.fulfill({
        json: {
          action: 'none',
          message: 'What should I name the apartment?',
          data: '',
          propertyDraft: {
            operation: 'create',
            existingPropertyId: null,
            name: '',
            address: '',
            notes: '',
          },
        },
      });
    }
    if (path === '/api/booking/property') saves += 1;
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();
  await page.getByLabel('Your message').fill('Add an apartment');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('What should I name the apartment?')).toBeVisible();
  await page.getByRole('button', { name: 'Discard apartment change' }).click();
  await expect(page.getByText('What should I name the apartment?')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Discard apartment change' })).toHaveCount(0);
  await page.getByLabel('Your message').fill('Hello');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Hello owner')).toBeVisible();
  expect(bodies[1].propertyDraft).toBeUndefined();
  expect(saves).toBe(0);
});

test('assistant archive proposal warns about bookings and confirms through the archive endpoint', async ({ page }) => {
  const records = {
    properties: [{ ...garden }, { ...loft }],
    archivedProperties: [],
    bookings: [
      {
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
      },
    ],
    payments: [],
    expenses: [],
  };
  const saves: unknown[] = [];
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking/assistant/usage')
      return route.fulfill({ json: { used: 0, limit: 5, resets: 'UTC' } });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant') {
      return route.fulfill({
        json: {
          action: 'property-archive',
          message: 'Removing Garden archives it. 1 non-canceled booking will keep this apartment name.',
          data: JSON.stringify({ id: 'garden' }),
          propertyDraft: {
            operation: 'archive',
            existingPropertyId: 'garden',
            name: 'Garden',
            address: '1 Main St',
            notes: 'Quiet',
          },
        },
      });
    }
    if (path === '/api/booking/property-archive') {
      saves.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });

  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();
  await page.getByLabel('Your message').fill('Remove Garden');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Review proposed apartment removal')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy text' })).toBeVisible();
  await expect(
    page.getByText('Removing Garden archives it. 1 non-canceled booking will keep this apartment name.'),
  ).toBeVisible();
  await expect(page.getByText('1 booking will keep this apartment name')).toBeVisible();
  expect(saves).toHaveLength(0);
  await page.getByRole('button', { name: 'Confirm change' }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toEqual({ id: 'garden' });
  await expect(page.getByText('Apartment "Garden" removed.')).toBeVisible();
});

test('assistant abandon clears a pending apartment draft before the next message', async ({ page }) => {
  const records = structuredClone(emptyRecords);
  const bodies: Record<string, unknown>[] = [];
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking/assistant/usage')
      return route.fulfill({ json: { used: 0, limit: 5, resets: 'UTC' } });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      bodies.push(body);
      if (body.message === 'never mind') {
        return route.fulfill({
          json: { action: 'abandon', message: 'Apartment change abandoned.', data: '' },
        });
      }
      if (body.message === 'Hello again') {
        return route.fulfill({ json: { action: 'none', message: 'Hi again', data: '' } });
      }
      return route.fulfill({
        json: {
          action: 'none',
          message: 'What should I name the apartment?',
          data: '',
          propertyDraft: {
            operation: 'create',
            existingPropertyId: null,
            name: '',
            address: '',
            notes: '',
          },
        },
      });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });

  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();
  await page.getByLabel('Your message').fill('Add an apartment');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('What should I name the apartment?')).toBeVisible();
  await page.getByLabel('Your message').fill('never mind');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Apartment change abandoned.')).toBeVisible();
  expect(bodies[1].propertyDraft).toEqual({
    operation: 'create',
    existingPropertyId: null,
    name: '',
    address: '',
    notes: '',
  });
  await page.getByLabel('Your message').fill('Hello again');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Hi again')).toBeVisible();
  const last = bodies[bodies.length - 1];
  expect(last.propertyDraft).toBeUndefined();
});
