import { expect, test } from '@playwright/test';

type EmailSession = {
  name: string | null;
  preview: boolean;
  firebase: null;
  subscription: null;
  sessionMarker: string | null;
  email: string | null;
  emailVerified: boolean;
  emailVerificationAvailable: boolean;
};

function session(overrides: Partial<EmailSession> = {}): EmailSession {
  return {
    name: 'Owner',
    preview: true,
    firebase: null,
    subscription: null,
    sessionMarker: 'owner-session',
    email: null,
    emailVerified: false,
    emailVerificationAvailable: true,
    ...overrides,
  };
}

const records = { properties: [], bookings: [], payments: [], expenses: [] };

test('owner without email saves one in Settings, resends, and sees privacy inline', async ({ page }) => {
  let current = session();
  const posts: Array<{ path: string; body: unknown }> = [];
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: current });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant/usage') {
      return route.fulfill({ json: { used: 0, limit: 10, resets: 'UTC' } });
    }
    if (path === '/api/account/email') {
      const body = route.request().postDataJSON() as { email: string };
      posts.push({ path, body });
      current = { ...current, email: body.email.trim().toLowerCase(), emailVerified: false };
      return route.fulfill({ json: { email: current.email, emailVerified: false, linkSent: true } });
    }
    if (path === '/api/account/email/resend') {
      posts.push({ path, body: route.request().postDataJSON() });
      return route.fulfill({ json: { email: current.email, emailVerified: false, linkSent: true } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Privacy', exact: true })).toBeVisible();
  await expect(page.getByText('Your records are stored on the server.')).toBeVisible();

  const email = page.getByLabel('Email address', { exact: true });
  const save = page.getByRole('button', { name: 'Save email', exact: true });
  await expect(email).toHaveValue('');
  await expect(save).toBeDisabled();
  await email.fill('Owner@Example.com');
  await expect(save).toBeEnabled();
  await save.click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toEqual({ path: '/api/account/email', body: { email: 'Owner@Example.com' } });
  await expect(page.getByText('Check your inbox to verify this address.')).toBeVisible();
  await expect(page.getByText('Not verified', { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  const resend = page.getByRole('button', { name: 'Resend link', exact: true });
  const box = await resend.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

  await resend.click();
  await expect.poll(() => posts.length).toBe(2);
  expect(posts[1].path).toBe('/api/account/email/resend');
  await expect(page.getByText('Verification email sent.')).toBeVisible();
});

test('verified email is quiet metadata and cannot be resubmitted unchanged', async ({ page }) => {
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') {
      return route.fulfill({ json: session({ email: 'owner@example.com', emailVerified: true }) });
    }
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant/usage') {
      return route.fulfill({ json: { used: 0, limit: 10, resets: 'UTC' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/settings');
  await expect(page.getByLabel('Email address', { exact: true })).toHaveValue('owner@example.com');
  await expect(page.getByText('Verified', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save email', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Resend link', exact: true })).toHaveCount(0);
});

test('unavailable email delivery disables the form without extra copy', async ({ page }) => {
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') {
      return route.fulfill({ json: session({ emailVerificationAvailable: false }) });
    }
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant/usage') {
      return route.fulfill({ json: { used: 0, limit: 10, resets: 'UTC' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/settings');
  await expect(page.getByLabel('Email address', { exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save email', exact: true })).toBeDisabled();
  await expect(page.getByText('Email verification is unavailable right now.')).toHaveCount(0);
});

test('signed-in Settings picks up a verification completed on another device', async ({ page }) => {
  let verified = false;
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') {
      return route.fulfill({ json: session({ email: 'owner@example.com', emailVerified: verified }) });
    }
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant/usage') {
      return route.fulfill({ json: { used: 0, limit: 10, resets: 'UTC' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/settings');
  await expect(page.getByText('Not verified', { exact: true })).toBeVisible();
  verified = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText('Verified', { exact: true })).toBeVisible();
});

test('verification link works signed out and submits the token once', async ({ page }) => {
  const token = 'T'.repeat(43);
  const posts: Array<{ path: string; body: unknown }> = [];
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') {
      return route.fulfill({ json: session({ name: null, preview: false, sessionMarker: null }) });
    }
    if (path === '/api/account/email/verify') {
      posts.push({ path, body: route.request().postDataJSON() });
      return route.fulfill({ json: { email: 'owner@example.com', emailVerified: true } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto(`/verify-email?token=${token}`);
  await expect(page.getByRole('heading', { name: 'Email verified', exact: true })).toBeVisible();
  await expect(page.getByText('owner@example.com is verified.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue to Staybook', exact: true })).toHaveAttribute('href', '/');
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toEqual({ path: '/api/account/email/verify', body: { token } });
});

test('verification refreshes a signed-in session and returns to Settings', async ({ page }) => {
  const token = 'S'.repeat(43);
  let current = session({ email: 'owner@example.com', emailVerified: false });
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: current });
    if (path === '/api/booking') return route.fulfill({ json: records });
    if (path === '/api/booking/assistant/usage') {
      return route.fulfill({ json: { used: 0, limit: 10, resets: 'UTC' } });
    }
    if (path === '/api/account/email/verify') {
      current = { ...current, emailVerified: true };
      return route.fulfill({ json: { email: 'owner@example.com', emailVerified: true } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto(`/verify-email?token=${token}`);
  await expect(page.getByRole('heading', { name: 'Email verified', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Continue to Staybook', exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByText('Verified', { exact: true })).toBeVisible();
});

test('invalid or expired verification links show a clear error', async ({ page }) => {
  const posts: unknown[] = [];
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') {
      return route.fulfill({ json: session({ name: null, preview: false, sessionMarker: null }) });
    }
    if (path === '/api/account/email/verify') {
      posts.push(route.request().postDataJSON());
      return route.fulfill({ status: 400, json: { message: 'This verification link is invalid or has expired.' } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/verify-email?token=expired');
  await expect(page.getByRole('heading', { name: 'Verify email', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('This verification link is invalid or has expired.');
  await expect(page.getByRole('link', { name: 'Back to Staybook', exact: true })).toHaveAttribute('href', '/');
  expect(posts).toEqual([{ token: 'expired' }]);
});
