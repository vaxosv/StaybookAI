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
  expect(saved).toBe(false);
  await page.getByRole('button', { name: 'Confirm change' }).click();
  await expect.poll(() => saved).toBe(true);
});

for (const choice of ['tap', 'first one', "Taylor’s apartment"]) {
  test('apartment picker keeps a paid stay without another AI call: ' + choice, async ({page}) => {
    const properties = ["Taylor's apartment", "Taylor's apartment 2"].map((name,i)=>({id:'private-key-'+i,name,address:'Unit '+(i+1),notes:''}));
    let calls=0;
    const saves:unknown[]=[];
    const draft={guest:'Alex',contact:'',priceCents:10000,paymentStatus:'paid',notes:'',propertyId:'',checkIn:choice==='tap'?'':'2027-04-12',checkOut:'2027-04-13'};
    await page.route('**/api/**',route=>{
      const path = new URL(route.request().url()).pathname;
      if (path==='/api/session') return route.fulfill({json:{name:'Host',preview:false,firebase:null}});
      if (path==='/api/booking') return route.fulfill({json:{properties,bookings:[],expenses:[],payments:[]}});
      if (path==='/api/booking/assistant') {
        calls++;
        return route.fulfill({json:{action:'none',message:'Which apartment is this stay for?',data:'',bookingDraft:draft}});
      }
      if(path==='/api/booking/reservation'){
        saves.push(route.request().postDataJSON());
        return route.fulfill({json:{id:'saved'}});
      }
      return route.fulfill({status:404});
    });
    await page.goto('/dashboard');
    await page.getByRole('link', { name: 'AI Assistant' }).click();
    await page.getByLabel('Your message').fill('Alex will stay in the apartment, he payed 100$, he will leave tomorrow');
    await page.getByRole('button',{name:'Send message'}).click();
    await expect(page.getByText('Alex · $100.00 · paid')).toBeVisible();
    if(choice==='tap'){
      await page.getByRole('button',{name:/Unit 2/}).click();
      await page.getByLabel('Check-in',{exact:true}).fill('2027-04-12');
      await page.getByRole('button',{name:'Review booking'}).click();
    }else{
      await page.getByLabel('Apartment name or number').fill(choice);
      await page.getByRole('button',{name:'Select',exact:true}).click();
    }
    await expect(page.getByText('$100.00',{exact:true})).toBeVisible();
    await expect(page.getByText(/private-key/)).toHaveCount(0);
    expect(saves).toHaveLength(0);
    await page.getByRole('button',{name:'Confirm change'}).click();
    await expect.poll(()=>saves.length).toBe(1);
    expect(saves[0]).toEqual({data:{...draft,propertyId:properties[choice==='tap'?1:0].id,checkIn:'2027-04-12'}});
    expect(calls).toBe(1);
  });
}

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
        json: { action: 'none', message: 'Complete the missing details below.', data: '', bookingDraft: draft },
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
  await expect(page.getByLabel('Guest', { exact: true })).toHaveValue('Alex');
  await expect(page.getByLabel('Total price (USD)')).toBeVisible();
  await expect(composer).toBeVisible();
  await page.getByLabel('Total price (USD)').fill('150');
  await composer.fill('she will pay $800');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('$800.00', { exact: true })).toBeVisible();
  await expect(page.getByText('Checkout: 11:00 AM')).toBeVisible();
  await expect(page.getByLabel('Total price (USD)')).toHaveCount(0);
  expect(bodies).toHaveLength(2);
  expect(bodies[1].draft).toMatchObject({
    propertyId: 'p1',
    guest: 'Alex',
    priceCents: 15000,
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

test('owner can edit draft fields inline and only confirm after review', async ({ page }) => {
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
  const saves: unknown[] = [];
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { name: 'Owner' } });
    if (path === '/api/booking') return route.fulfill({ json: { properties, bookings: [], payments: [], expenses: [] } });
    if (path === '/api/booking/assistant')
      return route.fulfill({
        json: { action: 'none', message: 'Complete the missing details below.', data: '', bookingDraft: draft },
      });
    if (path === '/api/booking/reservation') {
      saves.push(route.request().postDataJSON());
      return route.fulfill({ json: { id: 'b' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  await page.getByLabel('Your message').fill('Alex will stay April 12 to 13');
  await page.getByRole('button', { name: 'Send message' }).click();
  const guest = page.getByLabel('Guest', { exact: true });
  await expect(guest).toHaveValue('Alex');
  await expect(page.getByLabel('Contact')).toBeVisible();
  await expect(page.getByLabel('Payment status')).toHaveValue('unpaid');
  await expect(page.getByLabel('Notes')).toBeVisible();
  await guest.fill('Alex Morgan');
  await page.getByLabel('Contact').fill('alex@example.com');
  await page.getByLabel('Total price (USD)').fill('150');
  await page.getByLabel('Payment status').selectOption('partial');
  await page.getByLabel('Notes').fill('Late arrival');
  await page.getByRole('button', { name: 'Review booking' }).click();
  await expect(page.getByText('Alex Morgan', { exact: true })).toBeVisible();
  await expect(page.getByText('$150.00', { exact: true })).toBeVisible();
  await expect(page.getByText('alex@example.com', { exact: true })).toBeVisible();
  await expect(page.getByText('Late arrival', { exact: true })).toBeVisible();
  expect(saves).toHaveLength(0);
  await page.getByRole('button', { name: 'Confirm change' }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toEqual({
    data: {
      propertyId: 'p1',
      guest: 'Alex Morgan',
      contact: 'alex@example.com',
      checkIn: '2027-04-12',
      checkOut: '2027-04-13',
      priceCents: 15000,
      paymentStatus: 'partial',
      notes: 'Late arrival',
    },
  });
});

test('complete reservation review reopens a prefilled editor and re-reviews edits', async ({ page }) => {
  const properties = [{ id: 'p1', name: 'Garden', address: '', notes: '' }];
  const draft = {
    existingBookingId: null,
    propertyId: 'p1',
    guest: 'Alex',
    contact: '',
    checkIn: '2027-04-12',
    checkOut: '2027-04-13',
    checkoutTime: '11:00 AM',
    priceCents: 80000,
    paymentStatus: 'unpaid',
    notes: 'Checkout: 11:00 AM',
  };
  const saves: unknown[] = [];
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
            data: { propertyId: 'p1', guest: 'Alex', contact: '', checkIn: '2027-04-12', checkOut: '2027-04-13', priceCents: 80000, paymentStatus: 'unpaid', notes: 'Checkout: 11:00 AM' },
          }),
          bookingDraft: draft,
        },
      });
    if (path === '/api/booking/reservation') {
      saves.push(route.request().postDataJSON());
      return route.fulfill({ json: { id: 'b' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  await page.getByLabel('Your message').fill('Book Garden for Alex');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('$800.00', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit booking' }).click();
  await expect(page.getByLabel('Guest', { exact: true })).toHaveValue('Alex');
  await expect(page.getByLabel('Total price (USD)')).toHaveValue('800');
  await page.getByLabel('Total price (USD)').fill('900');
  await page.getByLabel('Check-out', { exact: true }).fill('2027-04-15');
  await page.getByRole('button', { name: 'Review booking' }).click();
  await expect(page.getByText('$900.00', { exact: true })).toBeVisible();
  await expect(page.getByText('2027-04-15', { exact: true })).toBeVisible();
  expect(saves).toHaveLength(0);
  await page.getByRole('button', { name: 'Confirm change' }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toEqual({
    data: {
      propertyId: 'p1',
      guest: 'Alex',
      contact: '',
      checkIn: '2027-04-12',
      checkOut: '2027-04-15',
      priceCents: 90000,
      paymentStatus: 'unpaid',
      notes: 'Checkout: 11:00 AM',
    },
  });
});

test('Abandon booking clears the draft from the form without saving', async ({ page }) => {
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
      if (body.message.includes('summary'))
        return route.fulfill({ json: { action: 'none', message: 'Summary ready.', data: '' } });
      return route.fulfill({
        json: { action: 'none', message: 'Complete the missing details below.', data: '', bookingDraft: draft },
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
  await expect(page.getByLabel('Guest', { exact: true })).toHaveValue('Alex');
  await page.getByRole('button', { name: 'Abandon booking' }).click();
  await expect(page.getByLabel('Guest', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Abandon booking' })).toHaveCount(0);
  await page.getByLabel('Your message').fill('show summary');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Summary ready.')).toBeVisible();
  const second = bodies[1] as unknown as Record<string, unknown>;
  expect('draft' in second).toBe(false);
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
        json: { action: 'none', message: 'Complete the missing details below.', data: '', bookingDraft: draft },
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
  await expect(page.getByLabel('Guest', { exact: true })).toHaveValue('Alex');
  await page.getByLabel('Your message').fill('abandon booking');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Booking draft abandoned.')).toBeVisible();
  await expect(page.getByLabel('Guest', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Confirm change' })).toHaveCount(0);
  await page.getByLabel('Your message').fill('hello');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Sure.')).toBeVisible();
  const third = bodies[2] as unknown as Record<string, unknown>;
  expect('draft' in third).toBe(false);
  expect(saves).toBe(0);
});

test('editing an existing booking via chat keeps its id and edits through confirmation', async ({ page }) => {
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
      return route.fulfill({
        json: { action: 'none', message: 'Complete the missing details below.', data: '', bookingDraft: draft },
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
  await page.getByLabel('Your message').fill('Change Alex booking');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByLabel('Guest', { exact: true })).toHaveValue('Alex');
  await page.getByLabel('Your message').fill('she will pay $120');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('$120.00', { exact: true })).toBeVisible();
  await expect(page.getByText('Checkout: 11:00 AM')).toBeVisible();
  expect(bodies[1].draft).toMatchObject({ existingBookingId: 'prior', propertyId: 'p1', guest: 'Alex' });
  await page.getByRole('button', { name: 'Edit booking' }).click();
  await page.getByLabel('Contact').fill('alex@example.com');
  await page.getByRole('button', { name: 'Review booking' }).click();
  await expect(page.getByText('alex@example.com', { exact: true })).toBeVisible();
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

test('availability offers only free apartments and rechecks the full stay before review', async ({page}) => {
  const draft = {guest:'Lulu',checkIn:'2026-12-24',checkOut:'',propertyId:'',priceCents:null,contact:'',notes:'',paymentStatus:'unpaid'};
  const properties = ['Busy','Central','Tbilisi'].map(name=>({id:name,name,address:'',notes:''}));
  const bookings = [
    {propertyId:'Busy',checkIn:'2026-12-24',checkOut:'2026-12-26'},
    {propertyId:'Central',checkIn:'2026-12-23',checkOut:'2026-12-24'},
    {propertyId:'Central',checkIn:'2026-12-25',checkOut:'2026-12-27'},
    {propertyId:'Tbilisi',checkIn:'2026-12-24',checkOut:'2026-12-27',canceled:1}
  ].map((b,i)=>({guest:'Sample',contact:'',notes:'',paymentStatus:'paid',id:String(i),priceCents:1000,canceled:0,...b}));
  let calls=0;
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/api/session')return route.fulfill({json:{name:'Owner'}});
    if(path==='/api/booking')return route.fulfill({json:{properties,bookings,expenses:[],payments:[]}});
    if(path==='/api/booking/assistant'){
      calls++;
      return route.fulfill({json:{action:'none',message:'Select an apartment to start a booking.',data:'',bookingDraft:draft}});
    }
    return route.fulfill({status:404});
  });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  await page.getByLabel('Your message').fill('give me options');
  await page.getByRole('button',{name:'Send message'}).click();
  const options=page.getByRole('group',{name:'Choose an apartment'});
  await expect(options.getByRole('button')).toHaveCount(2);
  await options.getByRole('button',{name:'Central'}).click();
  await expect(page.getByLabel('Check-in',{exact:true})).toHaveValue('2026-12-24');
  await page.getByLabel('Check-out',{exact:true}).fill('2026-12-26');
  await page.getByLabel('Total price (USD)').fill('150');
  await expect(page.getByRole('button',{name:'Review booking'})).toBeDisabled();
  await page.getByRole('button',{name:'Central · Change'}).click();
  await expect(options.getByRole('button')).toHaveCount(1);
  await options.getByRole('button',{name:'Tbilisi'}).click();
  await expect(page.getByText('Lulu',{exact:true})).toBeVisible();
  await expect(page.getByText('$150.00',{exact:true})).toBeVisible();
  expect(calls).toBe(1);
});
