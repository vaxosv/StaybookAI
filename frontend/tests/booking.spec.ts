import { test, expect } from '@playwright/test';
test.use({ viewport: { width: 390, height: 844 } });
test('owner can add an apartment and see it on a phone', async ({ page }) => {
  const properties: { id: string; name: string; address: string; notes: string }[] = [];
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/session')
      return route.fulfill({
        json: {
          name: 'Owner',
          preview: true,
          firebase: null,
          chatgpt: false,
          openRouterModel: 'test',
          connection: { id: 'local', provider: 'local', model: 'local', manage: null },
          subscription: null,
        },
      });
    if (url.pathname === '/api/booking/property') {
      properties.push({ id: 'one', ...route.request().postDataJSON() });
      return route.fulfill({ json: { id: 'one' } });
    }
    if (url.pathname === '/api/booking/property-edit') {
      const { id, data } = route.request().postDataJSON();
      const index = properties.findIndex((p) => p.id === id);
      properties[index] = { id, ...data };
      return route.fulfill({ json: { id } });
    }
    if (url.pathname === '/api/booking')
      return route.fulfill({ json: { properties, bookings: [], payments: [], expenses: [] } });
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('link', { name: 'apartments', exact: true }).click();
  await page.getByRole('button', { name: 'Add apartment', exact: true }).click();
  await page.getByPlaceholder('Apartment name').fill('Garden');
  await page.getByLabel('Address').fill('123 Main Street');
  await page.getByLabel('Notes').fill('Third floor');
  await page.getByRole('button', { name: 'Save apartment' }).click();
  await expect(page.getByText('Garden', { exact: true })).toBeVisible();
  await expect(page.getByText('123 Main Street')).toBeVisible();
  await expect(page.getByText('Third floor')).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Address')).toHaveValue('123 Main Street');
  await page.getByLabel('Notes').fill('Fourth floor');
  await page.getByRole('button', { name: 'Save apartment' }).click();
  await expect(page.getByText('Fourth floor')).toBeVisible();
  await page.getByRole('link', { name: 'reports', exact: true }).click();
  await expect(page.getByText('Payments received').first()).toBeVisible();
});

test('overview highlights relevant bookings and opens the selected record', async ({ page }) => {
  const now = new Date();
  const day = (offset: number) => { const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { name: 'Owner', preview: true, firebase: null, chatgpt: false, openRouterModel: 'test', connection: { id: 'local', provider: 'local', model: 'local', manage: null }, subscription: null } });
    if (path === '/api/booking') return route.fulfill({ json: { properties: [{ id: 'p', name: 'Garden', address: '', notes: '' }], bookings: [
      { id: 'a', propertyId: 'p', guest: 'Alex', contact: '', checkIn: day(0), checkOut: day(2), priceCents: 10000, paymentStatus: 'unpaid', notes: '', canceled: 0 },
      { id: 'b', propertyId: 'p', guest: 'Sam', contact: 'sam@example.com', checkIn: day(-2), checkOut: day(0), priceCents: 10000, paymentStatus: 'paid', notes: '', canceled: 0 },
      { id: 'c', propertyId: 'p', guest: 'Canceled', contact: '', checkIn: day(0), checkOut: day(1), priceCents: 10000, paymentStatus: 'unpaid', notes: '', canceled: 1 },
    ], payments: [], expenses: [] } });
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/');
  const overview = page.getByRole('region', { name: 'Daily overview' });
  await expect(overview.getByRole('button', { name: /Alex.*Garden/ })).toBeVisible();
  await expect(overview.getByRole('button', { name: /Sam.*Garden/ })).toBeVisible();
  await expect(overview.getByText('Canceled')).toHaveCount(0);
  await overview.getByRole('button', { name: /Alex.*Garden/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Alex' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit booking' }).click();
  await expect(page.getByLabel('Guest name')).toHaveValue('Alex');
});

test('assistant displays booking proposal in readable form and confirms only on request', async ({ page }) => {
  let saved = false;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { name: 'Owner', preview: true, firebase: null, chatgpt: false, openRouterModel: 'test', connection: { id: 'ai', provider: 'openrouter', model: 'test', manage: null }, subscription: null } });
    if (path === '/api/booking') return route.fulfill({ json: { properties: [{ id: 'p', name: 'Garden', address: '', notes: '' }], bookings: [], payments: [], expenses: [] } });
    if (path === '/api/booking/assistant') return route.fulfill({ json: { message: 'Please review the booking.', action: 'reservation', data: JSON.stringify({ data: { propertyId: 'p', guest: 'Alex', contact: '', checkIn: '2027-06-10', checkOut: '2027-06-14', priceCents: 80000, paymentStatus: 'unpaid', notes: '' } }) } });
    if (path === '/api/booking/reservation') { saved = true; return route.fulfill({ json: { id: 'b' } }); }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  await page.getByLabel('Your message').fill('Book Garden for Alex');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('$800.00')).toBeVisible();
  await expect(page.getByText('2027-06-10')).toBeVisible();
  await expect(page.getByLabel('Guest', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Total price (USD)')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit booking' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Abandon booking' })).toBeVisible();
  expect(saved).toBe(false);
  await page.getByRole('button', { name: 'Confirm change' }).click();
  await expect.poll(() => saved).toBe(true);
});

test('assistant asks for the missing apartment with selectable options and reviews after chat', async ({ page }) => {
  const properties = [
    { id: 'p1', name: 'Garden', address: '1 Main St', notes: '' },
    { id: 'p2', name: 'Loft', address: '2 Main St', notes: '' },
  ];
  const draft = {
    existingBookingId: null,
    propertyId: '',
    guest: 'Alex',
    contact: '',
    checkIn: '',
    checkOut: '',
    checkoutTime: '',
    priceCents: null,
    paymentStatus: 'unpaid',
    notes: '',
  };
  const drafts: { message: string; draft?: unknown }[] = [];
  const selections: unknown[] = [];
  const saves: unknown[] = [];
  let normalCalls = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { name: 'Owner' } });
    if (path === '/api/booking')
      return route.fulfill({ json: { properties, bookings: [], payments: [], expenses: [] } });
    if (path === '/api/booking/assistant') {
      const body = route.request().postDataJSON();
      if (body.selection) {
        selections.push(body);
        return route.fulfill({
          json: {
            action: 'none',
            message: 'What date is check-in?',
            data: '',
            bookingDraft: { ...draft, propertyId: 'p1' },
          },
        });
      }
      normalCalls += 1;
      drafts.push(body);
      if (normalCalls === 1)
        return route.fulfill({
          json: {
            action: 'none',
            message: 'Which apartment is this stay for?',
            data: '',
            bookingDraft: draft,
            choices: {
              field: 'propertyId',
              options: properties.map((property) => ({ label: property.name, value: property.id })),
            },
          },
        });
      return route.fulfill({
        json: {
          action: 'reservation',
          message: 'Review this booking before saving it.',
          data: JSON.stringify({
            data: {
              propertyId: 'p1',
              guest: 'Alex',
              contact: '',
              checkIn: '2027-04-12',
              checkOut: '2027-04-13',
              priceCents: 12000,
              paymentStatus: 'unpaid',
              notes: '',
            },
          }),
          bookingDraft: {
            ...draft,
            propertyId: 'p1',
            checkIn: '2027-04-12',
            checkOut: '2027-04-13',
            priceCents: 12000,
          },
        },
      });
    }
    if (path === '/api/booking/reservation') {
      saves.push(route.request().postDataJSON());
      return route.fulfill({ json: { id: 'saved' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  const composer = page.getByLabel('Your message');
  await composer.fill('Alex will stay in April');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Which apartment is this stay for?')).toBeVisible();
  await expect(page.getByLabel('Guest', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Check-in', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Total price (USD)')).toHaveCount(0);
  const options = page.getByRole('group', { name: 'Choose an apartment' });
  await expect(options.getByRole('button')).toHaveCount(2);
  await expect(options.getByRole('button', { name: 'Garden' })).toBeVisible();
  await expect(composer).toBeVisible();
  await options.getByRole('button', { name: 'Garden' }).click();
  await expect(page.getByText('What date is check-in?')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Choose an apartment' })).toHaveCount(0);
  expect(selections).toHaveLength(1);
  expect(selections[0]).toMatchObject({
    message: 'Garden',
    selection: { field: 'propertyId', value: 'p1' },
    draft,
  });
  await expect(composer).toBeVisible();
  await composer.fill('April 12');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('$120.00', { exact: true })).toBeVisible();
  await expect(page.getByText('2027-04-12', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm change' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abandon booking' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit booking' })).toHaveCount(0);
  await expect(page.getByLabel('Total price (USD)')).toHaveCount(0);
  expect(drafts).toHaveLength(2);
  expect(drafts[1]).toMatchObject({ message: 'April 12', draft: { ...draft, propertyId: 'p1' } });
  expect(saves).toHaveLength(0);
  await page.getByRole('button', { name: 'Confirm change' }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toEqual({
    data: {
      propertyId: 'p1',
      guest: 'Alex',
      contact: '',
      checkIn: '2027-04-12',
      checkOut: '2027-04-13',
      priceCents: 12000,
      paymentStatus: 'unpaid',
      notes: '',
    },
  });
});

test('chat follow-up merges into the pending booking draft and refreshes confirmation', async ({ page }) => {
  const properties = [{ id: 'p1', name: 'Garden', address: '', notes: '' }];
  const draft = {
    existingBookingId: null,
    propertyId: 'p1',
    guest: 'Alex',
    contact: '',
    checkIn: '2027-04-12',
    checkOut: '2027-04-13',
    checkoutTime: '11:00 AM',
    priceCents: null,
    paymentStatus: 'unpaid',
    notes: 'Checkout: 11:00 AM',
  };
  const bodies: { message: string; draft?: unknown }[] = [];
  let saves = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { name: 'Owner' } });
    if (path === '/api/booking') return route.fulfill({ json: { properties, bookings: [], payments: [], expenses: [] } });
    if (path === '/api/booking/assistant') {
      const body = route.request().postDataJSON();
      bodies.push(body);
      if (body.message.includes('Alex Morgan')) {
        return route.fulfill({
          json: {
            action: 'reservation',
            message: 'Review this booking before saving it.',
            data: JSON.stringify({
              data: { propertyId: 'p1', guest: 'Alex Morgan', contact: '', checkIn: '2027-04-12', checkOut: '2027-04-13', priceCents: 80000, paymentStatus: 'unpaid', notes: 'Checkout: 11:00 AM' },
            }),
            bookingDraft: { ...draft, guest: 'Alex Morgan', priceCents: 80000 },
          },
        });
      }
      if (body.message.includes('800')) {
        return route.fulfill({
          json: {
            action: 'reservation',
            message: 'Review this booking before saving it.',
            data: JSON.stringify({
              data: { propertyId: 'p1', guest: 'Alex', contact: '', checkIn: '2027-04-12', checkOut: '2027-04-13', priceCents: 80000, paymentStatus: 'unpaid', notes: 'Checkout: 11:00 AM' },
            }),
            bookingDraft: { ...draft, priceCents: 80000 },
          },
        });
      }
      return route.fulfill({
        json: { action: 'none', message: 'What is the total booking price in USD?', data: '', bookingDraft: draft },
      });
    }
    if (path === '/api/booking/reservation') {
      saves += 1;
      return route.fulfill({ json: { id: 'b' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  const composer = page.getByLabel('Your message');
  await composer.fill('Alex will come at 11 today');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('What is the total booking price in USD?')).toBeVisible();
  await expect(page.getByLabel('Guest', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Total price (USD)')).toHaveCount(0);
  await expect(composer).toBeVisible();
  await composer.fill('she will pay $800');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('$800.00', { exact: true })).toBeVisible();
  await expect(page.getByText('Checkout: 11:00 AM')).toBeVisible();
  await expect(page.getByLabel('Total price (USD)')).toHaveCount(0);
  expect(bodies).toHaveLength(2);
  expect(bodies[1].draft).toMatchObject({
    propertyId: 'p1',
    guest: 'Alex',
    priceCents: null,
    checkoutTime: '11:00 AM',
    existingBookingId: null,
  });
  await composer.fill('make the guest Alex Morgan');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Alex Morgan', { exact: true })).toBeVisible();
  await expect(page.getByText('$800.00', { exact: true })).toBeVisible();
  expect(bodies).toHaveLength(3);
  expect(bodies[2].draft).toMatchObject({ priceCents: 80000, guest: 'Alex' });
  expect(saves).toBe(0);
});

test('availability choices come from the assistant and update without saving', async ({ page }) => {
  const properties = ['Busy', 'Central', 'Tbilisi'].map((name) => ({ id: name, name, address: '', notes: '' }));
  const draft = {
    existingBookingId: null,
    propertyId: '',
    guest: 'Lulu',
    contact: '',
    checkIn: '2026-12-24',
    checkOut: '',
    checkoutTime: '',
    priceCents: null,
    paymentStatus: 'unpaid',
    notes: '',
  };
  const bodies: { message: string; selection?: unknown; draft?: unknown }[] = [];
  let saves = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { name: 'Owner' } });
    if (path === '/api/booking')
      return route.fulfill({ json: { properties, bookings: [], payments: [], expenses: [] } });
    if (path === '/api/booking/assistant') {
      const body = route.request().postDataJSON();
      bodies.push(body);
      if (body.selection?.value === 'Central')
        return route.fulfill({
          json: {
            action: 'none',
            message: 'What date is check-out?',
            data: '',
            bookingDraft: { ...draft, propertyId: 'Central' },
          },
        });
      if (body.selection?.value === 'Tbilisi')
        return route.fulfill({
          json: {
            action: 'none',
            message: 'What is the total booking price in USD?',
            data: '',
            bookingDraft: { ...draft, propertyId: 'Tbilisi', checkOut: '2026-12-26' },
          },
        });
      if (body.message === 'give me options')
        return route.fulfill({
          json: {
            action: 'none',
            message: 'Which apartment is this stay for?',
            data: '',
            bookingDraft: draft,
            choices: {
              field: 'propertyId',
              options: [
                { label: 'Central', value: 'Central' },
                { label: 'Tbilisi', value: 'Tbilisi' },
              ],
            },
          },
        });
      return route.fulfill({
        json: {
          action: 'none',
          message: 'That apartment is already booked for those dates. Which apartment should I use?',
          data: '',
          bookingDraft: { ...draft, propertyId: 'Central', checkOut: '2026-12-26' },
          choices: {
            field: 'propertyId',
            options: [{ label: 'Tbilisi', value: 'Tbilisi' }],
          },
        },
      });
    }
    if (path === '/api/booking/reservation') {
      saves += 1;
      return route.fulfill({ json: { id: 'b' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  const composer = page.getByLabel('Your message');
  await composer.fill('give me options');
  await page.getByRole('button', { name: 'Send message' }).click();
  const options = page.getByRole('group', { name: 'Choose an apartment' });
  await expect(options.getByRole('button')).toHaveCount(2);
  await expect(options.getByRole('button', { name: 'Busy' })).toHaveCount(0);
  await expect(page.getByLabel('Guest', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Check-in', { exact: true })).toHaveCount(0);
  await options.getByRole('button', { name: 'Central' }).click();
  await expect(page.getByText('What date is check-out?')).toBeVisible();
  await expect(options).toHaveCount(0);
  await composer.fill('December 26');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('That apartment is already booked for those dates. Which apartment should I use?')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Choose an apartment' }).getByRole('button')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Central' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Confirm change' })).toHaveCount(0);
  await expect(composer).toBeVisible();
  expect(bodies.filter((body) => !body.selection)).toHaveLength(2);
  expect(bodies.filter((body) => !body.selection)[1].draft).toMatchObject({
    propertyId: 'Central',
    checkIn: '2026-12-24',
  });
  await page.getByRole('group', { name: 'Choose an apartment' }).getByRole('button', { name: 'Tbilisi' }).click();
  await expect(page.getByText('What is the total booking price in USD?')).toBeVisible();
  const selections = bodies.filter((body) => body.selection);
  expect(selections).toHaveLength(2);
  expect(selections[0]).toMatchObject({ selection: { field: 'propertyId', value: 'Central' } });
  expect(selections[1]).toMatchObject({
    selection: { field: 'propertyId', value: 'Tbilisi' },
    draft: { propertyId: 'Central', checkOut: '2026-12-26' },
  });
  expect(saves).toBe(0);
});

test('Abandon booking clears a pending question without saving', async ({ page }) => {
  const properties = [{ id: 'p1', name: 'Garden', address: '', notes: '' }];
  const draft = {
    existingBookingId: null,
    propertyId: '',
    guest: 'Alex',
    contact: '',
    checkIn: '2027-04-12',
    checkOut: '2027-04-13',
    checkoutTime: '',
    priceCents: null,
    paymentStatus: 'unpaid',
    notes: '',
  };
  const bodies: { message: string; draft?: unknown }[] = [];
  let saves = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { name: 'Owner' } });
    if (path === '/api/booking') return route.fulfill({ json: { properties, bookings: [], payments: [], expenses: [] } });
    if (path === '/api/booking/assistant') {
      const body = route.request().postDataJSON();
      bodies.push(body);
      if (body.message.includes('summary'))
        return route.fulfill({ json: { action: 'none', message: 'Summary ready.', data: '' } });
      return route.fulfill({
        json: {
          action: 'none',
          message: 'Which apartment is this stay for?',
          data: '',
          bookingDraft: draft,
          choices: {
            field: 'propertyId',
            options: [{ label: 'Garden', value: 'p1' }],
          },
        },
      });
    }
    if (path === '/api/booking/reservation') {
      saves += 1;
      return route.fulfill({ json: { id: 'b' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  const composer = page.getByLabel('Your message');
  await composer.fill('Alex will stay April 12 to 13');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('group', { name: 'Choose an apartment' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abandon booking' })).toBeVisible();
  await page.getByRole('button', { name: 'Abandon booking' }).click();
  await expect(page.getByRole('group', { name: 'Choose an apartment' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Abandon booking' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Confirm change' })).toHaveCount(0);
  await composer.fill('show summary');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Summary ready.')).toBeVisible();
  const second = bodies[1] as unknown as Record<string, unknown>;
  expect('draft' in second).toBe(false);
  expect(saves).toBe(0);
});

test('Abandon booking on a review card clears the draft without saving', async ({ page }) => {
  const properties = [{ id: 'p1', name: 'Garden', address: '', notes: '' }];
  let saves = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { name: 'Owner' } });
    if (path === '/api/booking') return route.fulfill({ json: { properties, bookings: [], payments: [], expenses: [] } });
    if (path === '/api/booking/assistant')
      return route.fulfill({
        json: {
          action: 'reservation',
          message: 'Review this booking before saving it.',
          data: JSON.stringify({
            data: { propertyId: 'p1', guest: 'Alex', contact: '', checkIn: '2027-04-12', checkOut: '2027-04-13', priceCents: 80000, paymentStatus: 'unpaid', notes: '' },
          }),
        },
      });
    if (path === '/api/booking/reservation') {
      saves += 1;
      return route.fulfill({ json: { id: 'b' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  await page.getByLabel('Your message').fill('Book Garden for Alex');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('button', { name: 'Confirm change' })).toBeVisible();
  await page.getByRole('button', { name: 'Abandon booking' }).click();
  await expect(page.getByRole('button', { name: 'Confirm change' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Abandon booking' })).toHaveCount(0);
  expect(saves).toBe(0);
});

test('chat abandon ends an in-process booking without saving', async ({ page }) => {
  const properties = [{ id: 'p1', name: 'Garden', address: '', notes: '' }];
  const draft = {
    existingBookingId: null,
    propertyId: 'p1',
    guest: 'Alex',
    contact: '',
    checkIn: '2027-04-12',
    checkOut: '2027-04-13',
    checkoutTime: '',
    priceCents: null,
    paymentStatus: 'unpaid',
    notes: '',
  };
  const bodies: { message: string; draft?: unknown }[] = [];
  let saves = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { name: 'Owner' } });
    if (path === '/api/booking') return route.fulfill({ json: { properties, bookings: [], payments: [], expenses: [] } });
    if (path === '/api/booking/assistant') {
      const body = route.request().postDataJSON();
      bodies.push(body);
      if (body.message === 'abandon booking')
        return route.fulfill({
          json: { action: 'abandon', message: 'Booking draft abandoned.', reservation: null, data: '' },
        });
      if (body.message === 'hello')
        return route.fulfill({ json: { action: 'none', message: 'Sure.', data: '' } });
      return route.fulfill({
        json: { action: 'none', message: 'What is the total booking price in USD?', data: '', bookingDraft: draft },
      });
    }
    if (path === '/api/booking/reservation') {
      saves += 1;
      return route.fulfill({ json: { id: 'b' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  await page.getByLabel('Your message').fill('Alex will stay April 12 to 13');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('What is the total booking price in USD?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abandon booking' })).toBeVisible();
  await expect(page.getByLabel('Guest', { exact: true })).toHaveCount(0);
  await page.getByLabel('Your message').fill('abandon booking');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Booking draft abandoned.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abandon booking' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Confirm change' })).toHaveCount(0);
  await page.getByLabel('Your message').fill('hello');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Sure.')).toBeVisible();
  const third = bodies[2] as unknown as Record<string, unknown>;
  expect('draft' in third).toBe(false);
  expect(saves).toBe(0);
});

test('editing an existing booking via chat keeps its id and confirms from review', async ({ page }) => {
  const properties = [{ id: 'p1', name: 'Garden', address: '', notes: '' }];
  const bookings = [
    { id: 'prior', propertyId: 'p1', guest: 'Alex', contact: '', checkIn: '2027-04-12', checkOut: '2027-04-13', priceCents: 10000, paymentStatus: 'unpaid', notes: '', canceled: 0 },
  ];
  const draft = {
    existingBookingId: 'prior',
    propertyId: 'p1',
    guest: 'Alex',
    contact: '',
    checkIn: '2027-04-12',
    checkOut: '2027-04-13',
    checkoutTime: '11:00 AM',
    priceCents: null,
    paymentStatus: 'unpaid',
    notes: 'Checkout: 11:00 AM',
  };
  const bodies: { message: string; draft?: unknown }[] = [];
  const saves: unknown[] = [];
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { name: 'Owner' } });
    if (path === '/api/booking')
      return route.fulfill({ json: { properties, bookings, payments: [], expenses: [] } });
    if (path === '/api/booking/assistant') {
      const body = route.request().postDataJSON();
      bodies.push(body);
      if (body.message.includes('120'))
        return route.fulfill({
          json: {
            action: 'reservation',
            message: 'Review these changes before saving them.',
            data: JSON.stringify({
              id: 'prior',
              data: { propertyId: 'p1', guest: 'Alex', contact: '', checkIn: '2027-04-12', checkOut: '2027-04-13', priceCents: 12000, paymentStatus: 'unpaid', notes: 'Checkout: 11:00 AM' },
            }),
          },
        });
      if (body.message.includes('alex@example.com'))
        return route.fulfill({
          json: {
            action: 'reservation',
            message: 'Review these changes before saving them.',
            data: JSON.stringify({
              id: 'prior',
              data: { propertyId: 'p1', guest: 'Alex', contact: 'alex@example.com', checkIn: '2027-04-12', checkOut: '2027-04-13', priceCents: 12000, paymentStatus: 'unpaid', notes: 'Checkout: 11:00 AM' },
            }),
          },
        });
      return route.fulfill({
        json: { action: 'none', message: 'What is the total booking price in USD?', data: '', bookingDraft: draft },
      });
    }
    if (path === '/api/booking/reservation') {
      saves.push(route.request().postDataJSON());
      return route.fulfill({ json: { id: 'prior' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  const composer = page.getByLabel('Your message');
  await composer.fill('Change Alex booking');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('What is the total booking price in USD?')).toBeVisible();
  await expect(page.getByLabel('Guest', { exact: true })).toHaveCount(0);
  await composer.fill('she will pay $120');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('$120.00', { exact: true })).toBeVisible();
  await expect(page.getByText('Checkout: 11:00 AM')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit booking' })).toHaveCount(0);
  await expect(page.getByLabel('Total price (USD)')).toHaveCount(0);
  expect(bodies[1].draft).toMatchObject({ existingBookingId: 'prior', propertyId: 'p1', guest: 'Alex' });
  await composer.fill('contact is alex@example.com');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('alex@example.com', { exact: true })).toBeVisible();
  await expect(page.getByText('$120.00', { exact: true })).toBeVisible();
  expect(bodies[2].draft).toMatchObject({
    existingBookingId: 'prior',
    priceCents: 12000,
    checkoutTime: '11:00 AM',
  });
  expect(saves).toHaveLength(0);
  await page.getByRole('button', { name: 'Confirm change' }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toEqual({
    id: 'prior',
    data: {
      propertyId: 'p1',
      guest: 'Alex',
      contact: 'alex@example.com',
      checkIn: '2027-04-12',
      checkOut: '2027-04-13',
      priceCents: 12000,
      paymentStatus: 'unpaid',
      notes: 'Checkout: 11:00 AM',
    },
  });
});

test('booking review keeps notes line breaks visible', async ({ page }) => {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session')
      return route.fulfill({
        json: {
          name: 'Owner',
          preview: true,
          firebase: null,
          chatgpt: false,
          openRouterModel: 'test',
          connection: { id: 'local', provider: 'local', model: 'local', manage: null },
          subscription: null,
        },
      });
    if (path === '/api/booking')
      return route.fulfill({
        json: {
          properties: [{ id: 'p', name: 'Garden', address: '', notes: '' }],
          bookings: [],
          payments: [],
          expenses: [],
        },
      });
    if (path === '/api/booking/assistant')
      return route.fulfill({
        json: {
          message: 'Please review the booking.',
          action: 'reservation',
          data: JSON.stringify({
            data: {
              propertyId: 'p',
              guest: 'Alex',
              contact: '',
              checkIn: '2026-12-25',
              checkOut: '2026-12-27',
              priceCents: 20000,
              paymentStatus: 'unpaid',
              notes: 'she is nce girl\nLate arrival',
            },
          }),
        },
      });
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  await page.getByLabel('Your message').fill('Book Garden for Alex');
  await page.getByRole('button', { name: 'Send message' }).click();
  const notes = page.locator('dd').filter({ hasText: 'Late arrival' });
  await expect(notes).toBeVisible();
  expect(await notes.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe('pre-line');
});

test('super admin sees usage without a limit number', async ({ page }) => {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session')
      return route.fulfill({
        json: {
          name: 'Owner',
          preview: true,
          firebase: null,
          chatgpt: false,
          openRouterModel: 'test',
          connection: { id: 'local', provider: 'local', model: 'local', manage: null },
          subscription: null,
        },
      });
    if (path === '/api/booking')
      return route.fulfill({ json: { properties: [], bookings: [], payments: [], expenses: [] } });
    if (path === '/api/booking/assistant/usage')
      return route.fulfill({ json: { used: 3, limit: null, resets: 'UTC' } });
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  await expect(page.getByText('3 used', { exact: true })).toBeVisible();
  await expect(page.getByText('3 of', { exact: false })).toHaveCount(0);
});
