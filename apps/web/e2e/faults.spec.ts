import { expect, test } from '@playwright/test';
import { getJson, PEOPLE, ready, signIn } from './helpers';

/** Faults that the test day found. Each one stays fixed. */
test('a booking refuses 0, 2.5 and a million vehicles instead of changing the number', async ({ page }) => {
  await signIn(page, PEOPLE.shipper); await page.goto('/en/bookings/new'); await ready(page); await page.getByLabel('Weight in each').fill('4000');
  for (const [typed, problem] of [['0', 'Must be 1 or more'], ['2.5', 'Use a whole number'], ['1000000', 'Must be 50 or less']] as const) {
    await page.getByLabel('How many').fill(typed); await expect(page.getByText('One booking can have 1 to 50 vehicles.')).toBeVisible();
    await page.getByRole('button', { name: 'Send the booking' }).click(); await expect(page.getByText(problem, { exact: true })).toBeVisible();
  }
});
test('a report never shows old figures for days that are the wrong way round', async ({ page }) => {
  await signIn(page, PEOPLE.staff); await page.goto('/en/reports'); await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
  await page.getByLabel('From day').fill('2031-05-01'); await expect(page.getByText('The first day must not be after the last day.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Summary' })).toHaveCount(0); await expect(page.getByRole('button', { name: 'Download for Excel' })).toBeDisabled();
});
test('the buttons of a row stay on the screen on a tablet', async ({ page }) => {
  await signIn(page, PEOPLE.staff); await page.setViewportSize({ width: 768, height: 900 });
  for (const path of ['users', 'staff', 'orders', 'bookings', 'invoices']) {
    await page.goto(`/en/${path}`); await ready(page);
    expect(await page.evaluate(() => [...document.querySelectorAll('table button, table a')].filter((b) => b.getBoundingClientRect().right > innerWidth - 8).map((b) => b.textContent)), path).toEqual([]);
  }
});
test('staff who sign in as a customer are told when a reload brings them back', async ({ page }) => {
  await signIn(page, PEOPLE.staff); await page.goto('/en/users'); await page.getByLabel('Name, phone or company').fill('0500000003'); await expect(page.getByRole('button', { name: 'Sign in as' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Sign in as' }).click(); await page.getByLabel('Reason').fill('He asked for help'); await page.getByRole('dialog').getByRole('button', { name: 'Sign in as' }).click();
  await expect(page.getByRole('button', { name: 'Back to my account' })).toBeVisible(); await page.reload(); await expect(page.getByText('You are back in your own account.')).toBeVisible();
  await page.goto('/en/activity'); await expect(page.getByRole('row').nth(1)).toContainText('Tariq Mahmoud');
});
test('a carrier can accept on the page of the booking', async ({ page }) => {
  const token = await signIn(page, PEOPLE.carrier), { items } = await getJson<{ items: { id: string }[] }>(page, token, '/bookings/open?limit=1');
  await page.goto(`/en/bookings/${items[0]!.id}`); await page.getByRole('button', { name: /^Accept for SAR/ }).click(); await page.getByRole('button', { name: 'Accept booking' }).click(); await expect(page.getByText('Booking accepted')).toBeVisible();
});
test('an unknown address says so in the language of the page', async ({ page }) => {
  await page.goto('/ar/nothing-here'); await expect(page.getByRole('heading', { name: 'الصفحة غير موجودة' })).toBeVisible();
  await signIn(page, PEOPLE.shipper); await page.goto('/en/orders/abc'); await expect(page.getByText('Not found.')).toBeVisible();
});
