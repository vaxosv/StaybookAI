import { expect, test } from '@playwright/test';

test('shared assistant sends a message without a provider connection dialog', async ({ page }) => {
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: { name: 'Owner', sessionMarker: 'owner-session', preview: false, subscription: null, firebase: null } });
    if (path === '/api/booking') return route.fulfill({ json: { properties: [], bookings: [], payments: [], expenses: [] } });
    if (path === '/api/booking/assistant/usage') return route.fulfill({ json: { used: 1, limit: 10, resets: 'UTC' } });
    if (path === '/api/booking/assistant') {
      expect(route.request().headers()['x-staybook-session']).toBe('owner-session');
      expect(route.request().headers()['x-staybook-request']).toMatch(/^[0-9a-f-]{36}$/);
      return route.fulfill({ json: { action: 'none', data: '', message: 'Hello owner' } });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();
  await expect(page.getByText('1 of 10 used')).toBeVisible();
  await page.getByLabel('Your message').fill('Hello');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Hello owner')).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
});
