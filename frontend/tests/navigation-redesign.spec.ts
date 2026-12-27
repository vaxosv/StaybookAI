import { expect, test } from '@playwright/test';

const session = {
  name: 'Owner',
  preview: true,
  firebase: null,
  subscription: null,
  sessionMarker: 'test',
};
const booking = {
  id: 'b1',
  propertyId: 'p1',
  guest: 'Alex',
  contact: '',
  checkIn: '2026-12-23',
  checkOut: '2026-12-26',
  priceCents: 48000,
  paymentStatus: 'paid',
  notes: '',
  canceled: 0,
};
const records = {
  properties: [{ id: 'p1', name: 'Garden', address: '12 Garden Street', notes: '' }],
  bookings: [booking],
  expenses: [],
  payments: [],
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant/usage')
      return route.fulfill({ json: { used: 0, limit: 10, resets: '' } });
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
});

test('desktop sidebar persists and assistant opens as a floating chat', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const sidebar = page.getByRole('navigation', { name: 'All workspace sections' });
  await expect(sidebar.getByRole('link', { name: 'apartments' })).toBeVisible();
  await page.reload();
  await expect(sidebar.getByRole('link', { name: 'apartments' })).toBeVisible();
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();
  await expect(page.getByLabel('Your message')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open AI Assistant' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close assistant' }).click();
  await expect(page.getByRole('button', { name: 'Open AI Assistant' })).toBeVisible();
});

test('desktop assistant shines again 20 minutes after the most recent opening', async ({ page }) => {
  await page.clock.install();
  await page.goto('/dashboard');
  const launcher = page.getByRole('button', { name: 'Open AI Assistant' });
  const shine = () => launcher.evaluate((button) => getComputedStyle(button, '::before').animationName);

  await expect(launcher).toBeVisible();
  await expect.poll(shine).toContain('assistant-shine');
  await launcher.click();
  await page.getByRole('button', { name: 'Close assistant' }).click();
  await expect.poll(shine).toBe('none');

  await page.clock.fastForward(15 * 60_000);
  await launcher.click();
  await page.getByRole('button', { name: 'Close assistant' }).click();
  await page.reload();
  await expect(launcher).toBeVisible();
  await page.clock.fastForward(10 * 60_000);
  await expect.poll(shine).toBe('none');
  await page.clock.fastForward(10 * 60_000);
  await expect.poll(shine).toContain('assistant-shine');
});

test('mobile navigation opens assistant and booking details with a return path', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/bookings');
  await page.getByRole('button', { name: 'View details' }).click();
  await expect(page.getByRole('heading', { name: 'Alex' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to bookings' }).click();
  const launcher = page.getByRole('link', { name: 'AI Assistant' });
  const shine = () => launcher.locator('span').first().evaluate((icon) => getComputedStyle(icon, '::before').animationName);
  await expect(page.getByRole('button', { name: 'Open AI Assistant' })).toHaveCount(0);
  await expect.poll(shine).toContain('assistant-shine');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(shine).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await launcher.click();
  await expect(page.getByLabel('Your message')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toBeHidden();
  await page.getByRole('button', { name: 'Back to workspace' }).click();
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toBeVisible();
  await expect.poll(shine).toBe('none');
});

test('editing a booking focuses the guest name without opening the apartment picker', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/bookings');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const apartment = page.getByRole('combobox', { name: 'Apartment', exact: true });
  await expect(apartment).toHaveValue('p1');
  await expect(page.getByLabel('Guest name')).toBeFocused();
  await expect(apartment).not.toBeFocused();
  await apartment.focus();
  await expect(apartment).toBeFocused();
});

test('apartment forms and assistant focus their text inputs on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/apartments');
  await page.getByRole('button', { name: 'Add apartment' }).click();
  await expect(page.getByLabel('Apartment name')).toBeFocused();
  await page.getByRole('button', { name: 'Back to apartments' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Apartment name')).toBeFocused();
  await page.getByRole('link', { name: 'AI Assistant' }).click();
  await expect(page.getByLabel('Your message')).toBeFocused();
});

for (const { path, action, heading, focus } of [
  { path: '/bookings', action: 'Add booking', heading: 'Add a booking', focus: 'Guest name' },
  { path: '/bookings', action: 'Record payment', heading: 'Record payment', focus: 'Amount (USD)' },
  { path: '/expenses', action: 'Add expense', heading: 'Add expense', focus: 'Description' },
]) {
  test(`${heading} focuses a text field instead of a picker on mobile`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await page.getByRole('button', { name: action, exact: true }).click();
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByLabel(focus, { exact: true })).toBeFocused();
    await expect(page.locator('form select:focus, form input[type="date"]:focus')).toHaveCount(0);
  });
}

test('cancellation requires an explicit confirmation', async ({ page }) => {
  await page.goto('/bookings');
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  await cancel.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Alex')).toBeVisible();
  const keep = dialog.getByRole('button', { name: 'Keep booking' });
  await expect(keep).toBeFocused();
  await keep.click();
  await expect(dialog).toBeHidden();
  await expect(cancel).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Alex' })).toBeVisible();
});

test('privacy is inline on Settings and the account dialog dismisses on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Privacy', exact: true })).toBeVisible();
  await expect(page.getByText('Your records are stored on the server.')).toBeVisible();
  await expect(page.getByText('When you use the assistant, it sends your message and property records to the AI provider.')).toBeVisible();

  const menu = page.getByRole('button', { name: 'Open menu' });
  await menu.click();
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  const profile = page.getByRole('dialog', { name: 'Owner' });
  await expect(profile.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(profile).toBeHidden();
  await expect(menu).toBeFocused();

  await menu.click();
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  await profile.getByRole('button', { name: 'Close' }).click();
  await expect(menu).toBeFocused();
});

test('booking form submits the guest and price and returns to the list', async ({ page }) => {
  let submitted: unknown;
  await page.route('**/api/booking/reservation', (route) => {
    submitted = route.request().postDataJSON();
    return route.fulfill({ json: { id: 'new-booking' } });
  });
  await page.goto('/bookings');
  await page.getByRole('button', { name: 'Add booking', exact: true }).click();
  await page.getByRole('combobox', { name: 'Apartment', exact: true }).selectOption('p1');
  await page.getByLabel('Guest name').fill('Taylor');
  await page.getByLabel('Check-in').fill('2027-01-01');
  await page.getByLabel('Check-out').fill('2027-01-03');
  await page.getByLabel('Price (USD)').fill('125.50');
  await page.getByRole('button', { name: 'Add booking', exact: true }).click();
  await expect
    .poll(() => submitted)
    .toMatchObject({ data: { guest: 'Taylor', priceCents: 12550, propertyId: 'p1' } });
  await expect(page.getByRole('searchbox')).toBeVisible();
});

for (const width of [375, 430]) {
  test(`report date inputs fit inside their card at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 });
    await page.goto('/reports');
    const card = page.getByRole('region', { name: 'Report period' });
    const cardBox = await card.boundingBox();
    expect(cardBox).not.toBeNull();
    for (const label of ['From', 'To']) {
      const input = page.getByLabel(label, { exact: true });
      await expect(input).toBeVisible();
      const inputBox = await input.boundingBox();
      expect(inputBox).not.toBeNull();
      expect(inputBox!.x).toBeGreaterThan(cardBox!.x);
      expect(inputBox!.x + inputBox!.width).toBeLessThan(cardBox!.x + cardBox!.width);
    }
    await page.getByLabel('From', { exact: true }).fill('2026-02-01');
    await expect(page.getByLabel('From', { exact: true })).toHaveValue('2026-02-01');
  });
}
