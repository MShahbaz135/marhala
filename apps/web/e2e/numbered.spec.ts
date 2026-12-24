import { expect, test, type Page } from '@playwright/test';
import { getJson, PEOPLE, ready, signIn } from './helpers';

const LONG = { name: 'King Abdullah Economic City central distribution warehouse number 14, north gate for refrigerated and dry goods', address: `Building 7421, Prince Mohammed bin Salman bin Abdulaziz Road, ${'behind the second customs gate, '.repeat(6)}Rabigh 23965` };
type Page1 = { total: number; items: { id: string; number: string; vehicleCount: number; trucks: { plate: string; driverName: string }[] }[] };
const rows = (page: Page) => page.getByRole('table', { name: 'Bookings' }).locator('tbody tr');

/** Twelve bookings from a place with a very long name and address, so the list has more than one page. */
async function manyBookings(page: Page) {
  const token = await signIn(page, PEOPLE.shipper), headers = { authorization: `Bearer ${token}` }, inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
  const send = async (path: string, data: object) => { const r = await page.request.post(`http://localhost:4100/v1${path}`, { headers, data }); expect(r.ok(), await r.text()).toBeTruthy(); return await r.json() as { id: string }; };
  const { items: [to] } = await getJson<{ items: { id: string }[] }>(page, token, '/locations?search=Jeddah&limit=1');
  const from = await send('/locations', { ...LONG, cityId: 1, lat: 24.71, lng: 46.67, contactName: 'Sami', contactPhone: '0555000111' });
  for (let i = 0; i < 12; i++) await send('/bookings', { stops: [{ kind: 'pickup', locationId: from.id }, { kind: 'delivery', locationId: to!.id, receiverName: 'Huda', receiverPhone: '0555123456' }], vehicleType: 'flatbed', vehicleCount: i === 11 ? 3 : 1, goodsDescription: 'Page test', weightKg: 5000, pickupAt: inHours(48), closesAt: inHours(24), visibility: 'approved' });
  return token;
}

test('the booking list has pages, and keeps the page when a booking is opened', async ({ page }) => {
  const token = await manyBookings(page), { total } = await getJson<Page1>(page, token, '/bookings?limit=1'), last = Math.ceil(total / 10);
  await page.goto('/en/bookings'); await expect(rows(page)).toHaveCount(10); await expect(page.getByText(`1 to 10 of ${total}`)).toBeVisible();
  expect(await page.getByRole('columnheader').allTextContents()).toEqual(['Booking', 'Pickup', 'Delivery', 'Vehicle and driver', 'Pickup date and time', 'Status'].map((x) => x === 'Status' ? 'State' : x));
  await expect(rows(page).first()).toContainText('3 vehicles need a driver'); await expect(rows(page).first()).toContainText(/\d{1,2} [A-Z][a-z]+ 20\d\d\s*\d\d:\d\d/); await expect(rows(page).first()).not.toContainText('SAR');
  await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  await page.getByRole('button', { name: 'Next page' }).click(); await expect(page).toHaveURL(/\?page=2$/); await expect(page.getByText(`11 to ${Math.min(20, total)} of ${total}`)).toBeVisible(); await expect(page.getByRole('button', { name: 'Page 2', exact: true })).toHaveAttribute('aria-current', 'page');
  const first = await rows(page).first().getByRole('link').innerText(); await rows(page).first().getByRole('link').click(); await expect(page.locator('h1')).toContainText(first.trim());
  await page.getByRole('link', { name: 'Back', exact: true }).click(); await expect(page).toHaveURL(/\/bookings\?page=2$/); await expect(rows(page).first()).toContainText(first.trim());
  await page.reload(); await expect(rows(page).first()).toContainText(first.trim());
  // Another question starts at page 1, and the menu shows everything again.
  await page.getByLabel('Number, goods or place').fill('Page test'); await expect(page.getByText('1 to 10 of 12')).toBeVisible(); await expect(page).toHaveURL(/\?q=Page\+test$/);
  await page.getByRole('button', { name: 'Cancelled', exact: true }).click(); await expect(page.getByText('No booking matches.')).toBeVisible(); await expect(page).toHaveURL(/filter=cancelled/);
  await page.getByRole('navigation').getByRole('link', { name: 'Bookings', exact: true }).first().click(); await expect(page).toHaveURL(/\/bookings$/); await expect(page.getByLabel('Number, goods or place')).toHaveValue(''); await expect(page.getByText(`1 to 10 of ${total}`)).toBeVisible();
  await page.goto('/en/bookings?page=999'); await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled(); await expect(page).toHaveURL(new RegExp(`page=${last}$`));
});
test('the order list has the same pages', async ({ page }) => {
  const token = await signIn(page, PEOPLE.shipper), { total } = await getJson<{ total: number }>(page, token, '/orders?limit=1'), all = page.getByRole('table', { name: 'Orders' }).locator('tbody tr'); expect(total).toBeGreaterThan(20); // the bookings above
  await page.goto('/en/orders'); await expect(all).toHaveCount(10); await expect(page.getByText(`1 to 10 of ${total}`)).toBeVisible(); await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Page 2', exact: true }).click(); await expect(page).toHaveURL(/\/orders\?page=2$/); await expect(page.getByText(`11 to 20 of ${total}`)).toBeVisible();
  const number = (await all.first().getByRole('link').innerText()).trim(); await all.first().getByRole('link').click(); await expect(page.locator('h1')).toContainText(number);
  await page.getByRole('link', { name: 'Back', exact: true }).click(); await expect(page).toHaveURL(/\/orders\?page=2$/); await expect(all.first()).toContainText(number);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/orders.png`, fullPage: true });
  await page.getByRole('button', { name: 'On the road', exact: true }).click(); await expect(page).toHaveURL(/\/orders\?filter=on_road$/); const { total: moving } = await getJson<{ total: number }>(page, token, '/orders?active=true&limit=1'); await expect(page.getByText(`1 to ${Math.min(10, moving)} of ${moving}`)).toBeVisible();
  await page.getByLabel('Order, booking, driver, plate or place').fill('nothing here'); await expect(page).toHaveURL(/q=nothing\+here/); await expect(all).toHaveCount(0);
});
test('a very long place and address stay inside the row, in both languages and on every width', async ({ page }) => {
  await signIn(page, PEOPLE.shipper);
  for (const lang of ['en', 'ar']) {
    await page.goto(`/${lang}/bookings?q=Page+test`); await ready(page); const all = page.locator('tbody tr'); await expect(all).toHaveCount(10);
    for (const width of [1440, 1080, 768, 700, 390, 360]) {
      await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(150);
      expect(await page.evaluate(() => { const t = document.querySelector('table')!, box = t.parentElement!; return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, table: t.scrollWidth - box.clientWidth, tall: Math.max(...[...t.querySelectorAll('tbody tr')].map((r) => r.getBoundingClientRect().height)) < (innerWidth < 700 ? 420 : 150) }; }), `${lang} ${width}`).toEqual({ page: 0, table: 0, tall: true });
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${lang}-${width}.png`, fullPage: true });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  }
});
test('the list shows the plate and the driver to staff, shipper and carrier', async ({ browser }) => {
  for (const who of ['staff', 'shipper', 'carrier'] as const) {
    const page = await (await browser.newContext()).newPage(), token = await signIn(page, PEOPLE[who]), { items } = await getJson<Page1>(page, token, '/bookings?limit=100'), b = items.find((x) => x.trucks.length)!;
    await page.goto(`/en/bookings?q=${b.number}`); await expect(rows(page)).toHaveCount(1); await expect(rows(page).first()).toContainText(b.trucks[0]!.plate); await expect(rows(page).first()).toContainText(b.trucks[0]!.driverName);
    if (process.env.SHOTS) { await page.goto('/en/bookings?page=2'); await ready(page); await page.screenshot({ path: `${process.env.SHOTS}/${who}.png`, fullPage: true }); }
    await page.context().close();
  }
});
