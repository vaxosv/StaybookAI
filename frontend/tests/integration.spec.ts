import { test, expect } from '@playwright/test';
test.use({ viewport: { width: 390, height: 844 } });
test('local owner creates an apartment and reservation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Daily overview' })).toBeVisible();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('link', { name: 'apartments', exact: true }).click();
  const apartment = 'Integration ' + Date.now();
  await page.getByRole('button', { name: 'Add apartment', exact: true }).click();
  await page.getByPlaceholder('Apartment name').fill(apartment);
  await page.getByRole('button', { name: 'Save apartment' }).click();
  await expect(page.getByText(apartment, { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'bookings', exact: true }).click();
  await page.getByRole('button', { name: 'Add booking' }).click();
  await page
    .getByRole('combobox', { name: 'Apartment', exact: true })
    .selectOption({ label: apartment });
  await page.getByLabel('Guest name').fill('Test Guest');
  await page.getByLabel('Check-in').fill('2028-08-01');
  await page.getByLabel('Check-out').fill('2028-08-03');
  await page.getByLabel('Price (USD)').fill('250');
  await page.getByRole('button', { name: 'Add booking', exact: true }).click();
  await expect(page.getByText('Test Guest', { exact: true })).toBeVisible();
});
