import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { getJson, PEOPLE, pickAddress, ready, signIn, watchErrors } from './helpers';

/** The addresses of a new booking: open fields, a map, and what was used before. */
const field = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true }), dialog = (page: Page) => page.getByRole('dialog');
const start = async (page: Page, lang = 'en') => { await page.goto(`/${lang}/bookings/new`); await ready(page); };
const clean = async (page: Page, what: string) => { await page.waitForTimeout(700); const { violations } = await new AxeBuilder({ page }).analyze(); expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`), what).toEqual([]); };
// li: the lists of the browser itself, such as the kind of vehicle, have options too.
const API = 'http://localhost:4100/v1';

test('pickup and delivery stay, and only stops between them come and go', async ({ page }) => {
  await signIn(page, PEOPLE.shipper); await start(page);
  const labels = () => page.locator('ol label').allTextContents();
  expect((await labels()).filter((x) => /Pickup|Stop|Delivery/.test(x))).toEqual(['Pickup', 'Delivery']); await expect(page.getByRole('button', { name: /Remove stop/ })).toHaveCount(0);
  const add = page.getByRole('button', { name: 'Add a stop' }); await add.click(); await expect(page.getByRole('button', { name: 'Move earlier' })).toHaveCount(0); await add.click();
  expect((await labels()).filter((x) => /Pickup|Stop|Delivery/.test(x))).toEqual(['Pickup', 'Stop 2', 'Stop 3', 'Delivery']);
  await pickAddress(page, 'Stop 2', 'Buraydah branch'); await pickAddress(page, 'Stop 3', 'Hail branch');
  await expect(page.getByRole('button', { name: 'Move earlier' }).first()).toBeDisabled(); await expect(page.getByRole('button', { name: 'Move later' }).last()).toBeDisabled(); // never before the pickup or after the delivery
  await page.getByRole('button', { name: 'Move later' }).first().click(); await expect(field(page, 'Stop 2')).toHaveValue(/Hail branch/); await expect(field(page, 'Stop 3')).toHaveValue(/Buraydah branch/);
  await page.getByRole('button', { name: 'Remove stop 2' }).click(); await expect(field(page, 'Stop 2')).toHaveValue(/Buraydah branch/); await expect(field(page, 'Stop 3')).toHaveCount(0);
});

test('a new address gets its point on the map, and the next booking suggests it', async ({ page }) => {
  const errors = watchErrors(page); await signIn(page, PEOPLE.shipper); await start(page);
  await field(page, 'Pickup').fill('Gate 77, Second Industrial City, Ri'); await expect(page.locator('li[role=option]')).toHaveCount(2); await page.getByRole('option', { name: 'Gate 77, Second Industrial City, Riyadh' }).click();
  await expect(dialog(page).getByLabel('Address')).toHaveValue('Gate 77, Second Industrial City, Riyadh'); await expect(dialog(page).getByRole('button', { name: 'Use this point' })).toBeDisabled(); // the centre of a city is not the place
  await clean(page, 'the map'); await dialog(page).getByLabel('Coordinates').fill('24.5700, 46.8600'); await expect(dialog(page).getByText('25 km south-east of Riyadh')).toBeVisible(); await dialog(page).getByRole('button', { name: 'Use this point' }).click();
  await expect(dialog(page)).toHaveCount(0); await expect(page.getByText('25 km south-east of Riyadh')).toBeVisible();

  await page.getByRole('button', { name: 'Delivery: Choose on the map' }).click(); const map = page.getByRole('application'), before = await map.boundingBox(); // no text at all: the map alone is enough
  await map.click({ position: { x: before!.width * 0.3, y: before!.height * 0.6 } }); await expect(dialog(page).getByLabel('Coordinates')).not.toHaveValue(''); const seen = await dialog(page).getByLabel('Coordinates').inputValue();
  await map.focus(); await page.keyboard.press('ArrowUp'); await expect(dialog(page).getByLabel('Coordinates')).not.toHaveValue(seen); await dialog(page).getByRole('button', { name: 'Use this point' }).click();
  await expect(field(page, 'Delivery')).toHaveValue(/(km .* of|Centre of) .*, \d\d\.\d{4} \d\d\.\d{4}/);
  await field(page, 'Delivery').fill('Shop 88, Al Rawdah Street, Jeddah'); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Delivery: Choose on the map' }).click(); // own words for the chosen point
  await dialog(page).getByLabel('Coordinates').fill('21.5600, 39.1500'); await dialog(page).getByRole('button', { name: 'Use this point' }).click();
  await page.getByLabel('Who receives').fill('Huda Omar'); await page.getByLabel('Phone of the receiver').fill('0555123456'); await page.getByRole('radio', { name: 'Box' }).check(); await page.getByLabel('Weight in each').fill('4000'); await page.getByLabel('What do you send?').fill('Open address goods');
  await page.getByRole('button', { name: /Book for SAR/ }).click(); await expect(page).toHaveURL(/bookings\/[0-9a-f-]{36}/); await expect(page.getByText('Gate 77', { exact: true })).toBeVisible(); await expect(page.getByText('Al Rawdah Street, Jeddah')).toBeVisible();

  await start(page); await field(page, 'Delivery').fill('rawdah'); await page.getByRole('option', { name: /Shop 88, Al Rawdah Street, Jeddah Used before/ }).click();
  await expect(page.getByLabel('Who receives')).toHaveValue('Huda Omar'); await expect(page.getByLabel('Phone of the receiver')).toHaveValue('+966555123456'); await expect(page.getByRole('button', { name: 'Choose the point on the map' })).toHaveCount(0);
  await field(page, 'Delivery').fill('Shop 89, Al Rawdah Street, Jeddah'); await page.keyboard.press('Escape'); await expect(page.getByRole('button', { name: 'Choose the point on the map' })).toBeVisible(); // another address does not keep the old point
  await page.getByRole('button', { name: /Send the booking|Book for/ }).click(); await expect(page.getByText('Write an address or choose it on the map')).toBeVisible();
  await expect(page.locator('ol').getByText('Choose the point on the map').first()).toBeVisible(); expect(errors.filter((e) => !e.includes('400'))).toEqual([]);
});

test('a press on the wide map gives the point, and the map shows the whole route', async ({ page }) => {
  await signIn(page, PEOPLE.shipper); await start(page); const map = page.getByRole('img', { name: 'Map of the route' }), size = (await map.boundingBox())!;
  await expect(page.getByText('Press the map to choose: Pickup')).toBeVisible(); await map.click({ position: { x: size.width * 0.52, y: size.height * 0.5 } });
  await expect(dialog(page).getByRole('heading', { name: 'Pickup' })).toBeVisible(); await dialog(page).getByRole('button', { name: 'Use this point' }).click(); await expect(field(page, 'Pickup')).not.toHaveValue('');
  await expect(page.getByText('Press the map to choose: Delivery')).toBeVisible(); await expect(map.locator('[data-pin]')).toHaveCount(1); await expect(map.locator('[data-route]')).toHaveCount(0);
  await pickAddress(page, 'Pickup', 'Riyadh warehouse'); await field(page, 'Delivery').fill('Shop 5, Jeddah'); await page.keyboard.press('Escape'); await expect(map.locator('[data-pin]')).toHaveCount(2); await expect(map.locator('[data-route]')).toHaveCount(1); // the city is enough to see the road and the price
  await expect(page.getByRole('button', { name: /Book for SAR/ })).toBeVisible(); await pickAddress(page, 'Delivery', 'Jeddah branch'); await expect(page.getByText(/About 8\d\d km by road/)).toBeVisible();
});
test('every date can be chosen, and the closing time follows the pickup until somebody types it', async ({ page }) => {
  await signIn(page, PEOPLE.shipper); await start(page); const at = page.getByLabel('Pickup', { exact: true }).and(page.locator('[type=datetime-local]')), by = page.getByLabel(/Deliver by/), closes = page.getByLabel('Carriers can accept until');
  for (const x of [at, by, closes]) { expect(await x.getAttribute('min')).toBeNull(); expect(await x.getAttribute('max')).toBeNull(); }
  await at.fill('2031-03-10T09:30'); await expect(closes).toHaveValue('2031-03-09T18:00'); await by.fill('2031-04-02T23:15'); await closes.fill('2031-03-05T12:00'); await at.fill('2031-03-20T06:00'); await expect(closes).toHaveValue('2031-03-05T12:00');
  await start(page); await pickAddress(page, 'Pickup', 'Riyadh warehouse'); await pickAddress(page, 'Delivery', 'Jeddah branch'); await page.getByRole('radio', { name: 'Box' }).check(); await page.getByLabel('Weight in each').fill('4000'); await page.getByLabel('What do you send?').fill('Old date');
  await page.getByLabel('Who receives').fill('Huda Omar'); await page.getByLabel('Phone of the receiver').fill('0555123456'); await at.fill('2020-01-01T08:00'); await page.getByRole('button', { name: /Book for/ }).click();
  await expect(page.getByText('This time has passed')).toBeInViewport(); await expect(at).toHaveAttribute('aria-invalid', 'true');
});
test('a saved place is suggested only after it was used, and "Book again" keeps the addresses', async ({ page }) => {
  const token = await signIn(page, PEOPLE.shipper), made = await page.request.post(`${API}/locations`, { headers: { authorization: `Bearer ${token}` }, data: { name: 'Quiet yard', address: 'Third Road, Riyadh', cityId: 1, lat: 24.6, lng: 46.7 } }); expect(made.ok()).toBeTruthy();
  await start(page); await field(page, 'Pickup').fill('Quiet yard'); await page.waitForTimeout(900); await expect(page.locator('li[role=option]')).toHaveCount(1); await expect(page.locator('li[role=option]')).toHaveText('Choose on the map');
  const { items } = await getJson<{ items: { id: string; stops: { name: string }[] }[] }>(page, token, '/bookings?limit=1'); await page.goto(`/en/bookings/new?copy=${items[0]!.id}`); await ready(page);
  await expect(field(page, 'Pickup')).toHaveValue(new RegExp(items[0]!.stops[0]!.name)); await expect(page.getByRole('button', { name: 'Choose the point on the map' })).toHaveCount(0);
});

test('the address field works by keyboard, on a phone and in Arabic', async ({ page }) => {
  await signIn(page, PEOPLE.shipper); await page.setViewportSize({ width: 360, height: 780 }); await start(page, 'ar');
  await field(page, 'تحميل').fill('warehouse riyadh'); const first = page.getByRole('option', { name: /Riyadh warehouse/ }); await expect(first).toBeVisible(); await clean(page, 'the suggestions');
  await page.keyboard.press('ArrowDown'); await expect(first).toHaveAttribute('aria-selected', 'true'); await page.keyboard.press('Enter'); await expect(field(page, 'تحميل')).toHaveValue(/Riyadh warehouse/); await expect(page.locator('li[role=option]')).toHaveCount(0);
  await page.getByRole('button', { name: 'أضف محطة' }).click(); await page.getByRole('button', { name: 'المحطة 2: اختر على الخريطة' }).click(); await expect(dialog(page)).toBeVisible(); await clean(page, 'the map on a phone');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
