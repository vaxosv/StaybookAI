import { test, expect } from '@playwright/test';
test('AI connection dialog opens and provides provider options', async ({ page }) => {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session')
      return route.fulfill({
        json: {
          name: 'Owner',
          preview: false,
          subscription: null,
          chatgpt: true,
          openRouterModel: 'test',
          connection: null,
          firebase: null,
        },
      });
    if (path === '/api/booking')
      return route.fulfill({ json: { properties: [], bookings: [], payments: [], expenses: [] } });
    return route.fulfill({ status: 500, json: { message: 'Connection failed for testing' } });
  });
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'AI connection' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Connect AI' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Continue with ChatGPT/ })).toBeVisible();
  await dialog.getByRole('button', { name: /Continue with ChatGPT/ }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Connection failed for testing');
});
for (const viewport of [
  { width: 390, height: 600 },
  { width: 1440, height: 900 },
]) {
  test(`AI connection dialog stays centered at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/session')
        return route.fulfill({
          json: {
            name: 'Owner',
            preview: false,
            subscription: null,
            chatgpt: true,
            openRouterModel: 'test',
            connection: null,
            firebase: null,
          },
        });
      return route.fulfill({ json: { properties: [], bookings: [], payments: [], expenses: [] } });
    });
    await page.goto('/');
    const dialog = page.getByRole('dialog', { name: 'AI connection' });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(Math.abs(box!.x + box!.width / 2 - viewport.width / 2)).toBeLessThan(2);
    expect(Math.abs(box!.y + box!.height / 2 - viewport.height / 2)).toBeLessThan(2);
  });
}
test('AI connection can reopen if the browser closes its dialog', async ({ page }) => {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session')
      return route.fulfill({
        json: {
          name: 'Owner',
          preview: false,
          subscription: null,
          chatgpt: true,
          openRouterModel: 'test',
          connection: null,
          firebase: null,
        },
      });
    return route.fulfill({ json: { properties: [], bookings: [], payments: [], expenses: [] } });
  });
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'AI connection' });
  await expect(dialog).toBeVisible();
  await dialog.evaluate((element) => (element as HTMLDialogElement).close());
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Connect AI' }).click();
  await expect(dialog).toBeVisible();
});
