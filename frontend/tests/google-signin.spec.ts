import { test, expect } from '@playwright/test';
test('Google popup failure leaves a same-tab option available', async ({ page }) => {
  await page.route(/\/firebase_auth\.js(?:\?|$)/, route => route.fulfill({contentType:'application/javascript',body:`
    export const browserPopupRedirectResolver = {}, browserLocalPersistence = {};
    export class GoogleAuthProvider { setCustomParameters() {} }
    export function initializeAuth() { return { authStateReady: async () => {}, currentUser: null }; }
    export function getAuth() { return { authStateReady: async () => {}, currentUser: null }; }
    export async function signInWithPopup() { throw {code:'auth/popup-blocked'}; }
    export async function signInWithRedirect() { sessionStorage.setItem('redirect-called','yes'); }
    export async function getRedirectResult() { return null; }
    export async function signOut() {}
  `}));
  await page.route('**/api/session', route => route.fulfill({json:{name:null,preview:false,subscription:null,chatgpt:false,connection:null,firebase:{projectId:'test-project',apiKey:'test-key',authDomain:'test.firebaseapp.com'}}}));
  await page.goto('/');
  await page.getByRole('button',{name:'Sign in with Google',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('Allow pop-ups');
  await page.getByRole('button',{name:'Sign in with Google in this tab'}).click();
  await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('redirect-called'))).toBe('yes');
});


test('restores Google sign-in when the server session is lost and respects sign out', async ({ page }) => {
  const firebase = { projectId: 'test-project', apiKey: 'test-key', authDomain: 'test.firebaseapp.com' };
  let loggedIn = false;
  let signIns = 0;
  await page.route(/\/firebase_auth\.js(?:\?|$)/, route => route.fulfill({ contentType: 'application/javascript', body: `
    export const browserPopupRedirectResolver = {}, browserLocalPersistence = {};
    export class GoogleAuthProvider { setCustomParameters() {} }
    const user = { getIdToken: async () => 'saved-google-token' };
    const auth = { authStateReady: async () => {}, get currentUser() { return localStorage.getItem('mock-google-user') ? user : null; } };
    export function initializeAuth() { return auth; }
    export function getAuth() { return auth; }
    export async function signInWithPopup() { localStorage.setItem('mock-google-user','yes'); return { user }; }
    export async function signInWithRedirect() {}
    export async function getRedirectResult() { return null; }
    export async function signOut() { localStorage.removeItem('mock-google-user'); }
  ` }));
  const response = () => ({ name: loggedIn ? 'Owner' : null, preview: false, subscription: null, chatgpt: false, connection: loggedIn ? { id: 'local', provider: 'local', model: 'local', manage: null } : null, firebase });
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session') return route.fulfill({ json: response() });
    if (path === '/api/auth/google') { expect(route.request().postDataJSON().idToken).toBe('saved-google-token'); signIns++; loggedIn = true; return route.fulfill({ json: response() }); }
    if (path === '/api/auth/logout') { loggedIn = false; return route.fulfill({ json: response() }); }
    if (path === '/api/booking') return route.fulfill({ json: { properties: [], bookings: [], payments: [], expenses: [] } });
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in with Google', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Owner' })).toBeVisible();
  loggedIn = false; // Simulate a server restart.
  await page.reload();
  // The silent restore runs on first interaction, not on a timer.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Owner' })).toBeVisible();
  expect(signIns).toBe(2);
  await page.getByRole('button', { name: 'Owner' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in with Google', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign in with Google', exact: true })).toBeVisible();
  expect(signIns).toBe(2);
});
