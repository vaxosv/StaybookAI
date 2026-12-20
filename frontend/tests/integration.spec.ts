import { test, expect } from '@playwright/test';
test.use({ viewport: { width: 390, height: 844 } });
test('local owner creates an apartment and reservation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Your stays, in one place.')).toBeVisible();
  await page.getByRole('button', { name: 'apartments', exact: true }).click();
  const apartment = 'Integration ' + Date.now();
  await page.getByRole('button', { name: 'Add apartment', exact: true }).click();
  await page.getByPlaceholder('Apartment name').fill(apartment);
  await page.getByRole('button', { name: 'Save apartment' }).click();
  await expect(page.getByText(apartment, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'bookings', exact: true }).click();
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
