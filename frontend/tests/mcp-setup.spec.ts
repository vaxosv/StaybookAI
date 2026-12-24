import { expect, test } from '@playwright/test';

const session = {
  name: 'Owner',
  preview: true,
  firebase: null,
  subscription: null,
  sessionMarker: 'test-marker',
};
const records = { properties: [], bookings: [], expenses: [], payments: [] };

test('MCP setup sits above Settings in the menu and opens from it', async ({ page }) => {
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant/usage') return route.fulfill({ json: { used: 0, limit: 10, resets: '' } });
    if (path === '/api/booking/mcp-token') return route.fulfill({ json: { connected: false, createdAt: null } });
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const menu = page.locator('#workspace-menu');
  await expect(menu.getByRole('link', { name: 'MCP setup' })).toBeVisible();
  const links = (await menu.getByRole('link').allTextContents()).map(text => text.trim());
  expect(links.indexOf('MCP setup')).toBeLessThan(links.indexOf('Settings'));
  expect(links.indexOf('Settings')).toBeLessThan(links.indexOf('Help'));
  await menu.getByRole('link', { name: 'MCP setup' }).click();
  await expect(page).toHaveURL(/\/mcp$/);
  await expect(page.getByRole('heading', { name: 'MCP setup' })).toBeVisible();
});

test('generating shows the token once, and regenerating asks first and rotates it', async ({ page }) => {
  let connected = false;
  let createdAt: string | null = null;
  let issued = 0;
  const postHeaders: Record<string, string>[] = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant/usage') return route.fulfill({ json: { used: 0, limit: 10, resets: '' } });
    if (path === '/api/booking/mcp-token' && request.method() === 'GET') return route.fulfill({ json: { connected, createdAt } });
    if (path === '/api/booking/mcp-token' && request.method() === 'POST') {
      postHeaders.push(request.headers());
      issued += 1;
      connected = true;
      createdAt ??= '2026-12-24T12:00:00.000Z';
      return route.fulfill({ json: { token: `stay_mcp_token${issued}` } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });

  await page.goto('/mcp');
  await expect(page.getByText('Not connected')).toBeVisible();
  await page.getByRole('button', { name: 'Generate connection' }).click();
  const config = page.getByLabel('Agent connection config');
  await expect(config).toBeVisible();
  await expect(config).toHaveValue(/Bearer stay_mcp_token1/);
  await expect(config).toHaveValue(/\/api\/mcp/);
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  expect(postHeaders[0]['x-staybook']).toBe('1');
  expect(postHeaders[0]['x-staybook-session']).toBe('test-marker');

  // The token is not shown again after a reload; only the connection status remains.
  await page.reload();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Agent connection config')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Regenerate connection' })).toBeVisible();

  await page.getByRole('button', { name: 'Regenerate connection' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Regenerate connection' })).toBeVisible();
  expect(issued).toBe(1);
  await page.getByRole('button', { name: 'Yes, regenerate' }).click();
  await expect(page.getByLabel('Agent connection config')).toHaveValue(/Bearer stay_mcp_token2/);
  expect(issued).toBe(2);

});

test('the setup note tells the agent to confirm changes first', async ({ page }) => {
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: session });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant/usage') return route.fulfill({ json: { used: 0, limit: 10, resets: '' } });
    if (path === '/api/booking/mcp-token') return route.fulfill({ json: { connected: false, createdAt: null } });
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/mcp');
  const note = page.getByLabel('Setup prompt');
  await expect(note).toBeVisible();
  await expect(note).toHaveValue(/ask me to confirm first/);

  await expect(page.getByRole('heading', { name: 'How to connect' })).toBeVisible();
  await expect(page.getByText(/MCP or connector settings/)).toBeVisible();
  await expect(page.getByText(/does not connect anything/)).toBeVisible();
  await expect(page.getByText(/does not connect this server to chats automatically/)).toBeVisible();
  await expect(page.getByText(/\/api\/mcp/).first()).toBeVisible();
});
