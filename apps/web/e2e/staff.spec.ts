import { expect, test, type Page } from '@playwright/test';
import { checkScreen, getJson, PEOPLE, pickAddress, ready, signIn, watchErrors } from './helpers';

/** A staff admin may do everything here, for every company. A staff agent does only what the admin ticked. */
const dialog = (page: Page) => page.getByRole('dialog');
const open = async (page: Page, path: string) => { await page.goto(`/en/${path}`); await ready(page); };
const said = (page: Page, text: string) => expect(page.getByText(text).first()).toBeVisible();
const choose = async (page: Page, label: string, text: string) => { const box = page.getByRole('combobox', { name: label, exact: true }).first(); await box.click(); await box.fill(text.slice(0, 5)); await page.getByRole('option', { name: new RegExp(text) }).click(); };
const tick = (page: Page, name: string) => dialog(page).getByRole('checkbox', { name, exact: true });
const companies = async (page: Page, token: string) => Object.fromEntries((await getJson<{ items: { id: string; nameEn: string }[] }>(page, token, '/company-choices')).items.map((c) => [c.nameEn, c.id])) as Record<string, string>;
const API = 'http://localhost:4100/v1', SHIPPER = 'Nakheel Trading', CARRIER = 'Rimal Transport';

for (const path of ['places', 'products', 'carriers', 'bookings/new', 'bookings/import', 'drivers', 'vehicles', 'drivers/:drivers', 'vehicles/:vehicles']) test(`staff: ${path} opens in English and Arabic`, async ({ page }) => {
  const errors = watchErrors(page), token = await signIn(page, PEOPLE.staff), ids = await companies(page, token), [base, of] = path.split('/:');
  const paths = of ? [`${base}/${(await getJson<{ items: { id: string }[] }>(page, token, `/${of}?limit=1`)).items[0]!.id}`] : [path, `${path}?company=${ids[/drivers|vehicles/.test(path) ? CARRIER : SHIPPER]}`];
  for (const p of paths) for (const lang of ['en', 'ar']) await checkScreen(page, `/${lang}/${p}`);
  expect(errors).toEqual([]);
});

test('a staff admin adds a shipper, and then its place, product and person', async ({ page }) => {
  await signIn(page, PEOPLE.staff); await open(page, 'companies'); await page.getByRole('button', { name: 'Add a company' }).click();
  await dialog(page).getByRole('button', { name: 'Save company' }).click(); await expect(dialog(page).getByText('Check the marked fields.')).toBeVisible(); // empty: the fields say what is missing
  await dialog(page).getByLabel('Kind').selectOption('shipper');
  for (const [label, value] of [['Name in English', 'Qamar Foods'], ['Name in Arabic', 'أغذية قمر'], ['Commercial registration number', '1010177001'], ['Name', 'Sami Test'], ['Phone', '0519999101'], ['Email', 'sami.test@example.com'], ['First password', `sami-${Date.now()}`]] as const) await dialog(page).getByLabel(label, { exact: true }).fill(value);
  await dialog(page).getByRole('button', { name: 'Save company' }).click(); await said(page, 'Company added'); await expect(page).toHaveURL(/\/companies\/[0-9a-f-]{36}/); await expect(page.locator('h1')).toContainText('Qamar Foods'); await said(page, 'Sami Test');
  const company = page.url();
  await page.getByRole('button', { name: 'Add a person' }).click();
  for (const [label, value] of [['Name', 'Mona Test'], ['Phone', '0519999102'], ['Email', 'mona.test@example.com']] as const) await dialog(page).getByLabel(label, { exact: true }).fill(value);
  await dialog(page).getByLabel(/assword/).fill(`mona-${Date.now()}`); await dialog(page).getByRole('button', { name: 'Save person' }).click(); await expect(page.getByRole('row', { name: /Mona Test/ })).toBeVisible();

  await page.getByRole('link', { name: 'Places', exact: true }).last().click(); await said(page, 'You work for Qamar Foods.');
  await page.getByRole('button', { name: 'Add a place' }).first().click(); await dialog(page).getByLabel('Name', { exact: true }).fill('Qamar yard'); await dialog(page).getByLabel('City').selectOption({ label: 'Riyadh' }); await dialog(page).getByLabel('Address').fill('Kharj road 7'); await dialog(page).getByRole('button', { name: 'Save place' }).click(); await said(page, 'Place saved'); await said(page, 'Qamar yard');
  await page.goto(company); await ready(page); await page.getByRole('link', { name: 'Products', exact: true }).last().click(); await said(page, 'You work for Qamar Foods.');
  await page.getByRole('button', { name: 'Add a product' }).first().click();
  for (const [label, value] of [['SKU', 'QF-1'], ['Name in English', 'Dates 1 kg'], ['Name in Arabic', 'تمر'], ['Price in SAR', '12.50']] as const) await dialog(page).getByLabel(label).fill(value);
  await dialog(page).getByRole('button', { name: 'Save product' }).click(); await said(page, 'Product saved'); await said(page, 'Dates 1 kg');
  // The things of one shipper are not in the list of another.
  await page.getByRole('button', { name: 'Choose another company' }).click(); await choose(page, 'Shipper', SHIPPER); await said(page, `You work for ${SHIPPER}.`); await said(page, 'Water pump 240 V'); await expect(page.getByText('Dates 1 kg')).toHaveCount(0);
});

test('a staff admin books for a shipper, accepts for a carrier and chooses the driver', async ({ page }) => {
  const token = await signIn(page, PEOPLE.staff), carrier = (await companies(page, token))[CARRIER]!; // the drivers of the demo data are all on a trip
  for (const [path, data] of [['drivers', { fullName: 'Free Driver', phone: '0519999105', nationalId: '1099999105', licenseNumber: 'LIC-FREE-1', licenseExpiresOn: '2030-01-01', password: `driver-${Date.now()}` }], ['vehicles', { plate: 'FRE 105', type: 'box', capacityKg: 9000, registrationExpiresOn: '2030-01-01' }]] as const) { const made = await page.request.post(`${API}/${path}?companyId=${carrier}`, { headers: { authorization: `Bearer ${token}` }, data }); expect(made.ok(), await made.text()).toBeTruthy(); }
  await open(page, 'bookings'); await page.getByRole('link', { name: 'New booking' }).click(); await choose(page, 'Shipper', SHIPPER); await said(page, `You work for ${SHIPPER}.`);
  await pickAddress(page, 'Pickup', 'Riyadh warehouse'); await pickAddress(page, 'Delivery', 'Jeddah branch'); await page.getByLabel('Who receives').fill('Huda Omar'); await page.getByLabel('Phone of the receiver').fill('0555123456');
  await page.getByRole('radio', { name: 'Box' }).check(); await page.getByLabel('Weight in each').fill('4000'); await page.getByLabel('What do you send?').fill('Staff test goods');
  await page.getByRole('button', { name: /Book for SAR/ }).click(); await expect(page).toHaveURL(/bookings\/[0-9a-f-]{36}/); await said(page, 'Open for carriers'); await said(page, SHIPPER);
  const booking = page.url(); await page.locator('tbody a').first().click(); await expect(page).toHaveURL(/orders\/[0-9a-f-]{36}/); await ready(page); await expect(page.getByRole('button', { name: 'Choose driver and vehicle' })).toHaveCount(0); await page.goto(booking); // no carrier yet, so no driver
  await page.getByRole('button', { name: 'Accept for a carrier' }).click(); await dialog(page).getByRole('button', { name: 'Accept booking' }).click(); await expect(dialog(page).getByText('Choose a company first')).toBeVisible();
  await choose(page, 'Carrier', CARRIER); await dialog(page).getByRole('button', { name: 'Accept booking' }).click(); await said(page, 'Booking accepted'); await expect(page.getByRole('button', { name: 'Accept for a carrier' })).toHaveCount(0);
  await page.locator('tbody a').first().click(); await expect(page).toHaveURL(/orders\/[0-9a-f-]{36}/); await page.getByRole('button', { name: 'Choose driver and vehicle' }).click();
  await dialog(page).getByText('Free Driver').click(); await dialog(page).getByText('FRE 105').click(); await dialog(page).getByRole('button', { name: 'Send to the driver' }).click(); await said(page, 'Driver chosen');
  await expect(page.getByRole('button', { name: 'Change driver or vehicle' })).toBeVisible();
  await open(page, 'activity'); for (const text of ['made a booking.', 'accepted a booking for a carrier.', 'chose the driver and vehicle of an order.']) await said(page, text);
  await said(page, `For ${SHIPPER}`); await said(page, `For ${CARRIER}`);
});

test('a staff admin adds a driver and a vehicle for a carrier, and switches the vehicle off and on', async ({ page }) => {
  await signIn(page, PEOPLE.staff); await open(page, 'drivers'); await expect(page.getByRole('columnheader', { name: 'Carrier' })).toBeVisible(); await page.getByRole('button', { name: 'Add a driver' }).first().click();
  for (const [label, value] of [['Name', 'Staff Driver'], ['Phone', '0519999103'], ['National ID or residence number', '1099999103'], ['Licence number', 'LIC-STAFF-1'], ['Licence expires', '2030-01-01'], ['First password', `driver-${Date.now()}`]] as const) await dialog(page).getByLabel(label, { exact: true }).fill(value);
  await dialog(page).getByRole('button', { name: 'Save driver' }).click(); await expect(dialog(page).getByText('Choose a company first')).toBeVisible();
  await dialog(page).getByRole('combobox', { name: 'Carrier' }).click(); await page.getByRole('option', { name: CARRIER }).click(); await dialog(page).getByRole('button', { name: 'Save driver' }).click(); await said(page, 'Driver saved');
  await expect(page.getByRole('row', { name: /Staff Driver/ })).toContainText(CARRIER);
  await choose(page, 'Carrier', CARRIER); await expect(page).toHaveURL(/\?company=/); await expect(page.getByRole('row', { name: /Staff Driver/ })).toBeVisible(); await expect(page.getByRole('columnheader', { name: 'Carrier' })).toHaveCount(0); // one carrier: the column says nothing new
  await open(page, 'vehicles'); await page.getByRole('button', { name: 'Add a vehicle' }).first().click(); await dialog(page).getByRole('combobox', { name: 'Carrier' }).click(); await page.getByRole('option', { name: CARRIER }).click();
  await dialog(page).getByLabel('Plate').fill('STF 103'); await dialog(page).getByLabel('Kind').selectOption('box'); await dialog(page).getByLabel('Load in kg').fill('9000'); await dialog(page).getByLabel('Registration expires').fill('2030-01-01'); await dialog(page).getByRole('button', { name: 'Save vehicle' }).click(); await said(page, 'Vehicle saved');
  const its = page.getByRole('switch', { name: 'STF 103 is active' }), toast = page.getByRole('status'); await its.click(); await expect(toast).toContainText('Switched off'); await expect(its).toHaveCount(0); // it leaves the list of active vehicles
  await page.getByRole('button', { name: 'Switched off', exact: true }).click(); await its.click(); await expect(toast).toContainText('Switched on');
});

test('the admin ticks read, write and delete, and the agent gets exactly that', async ({ page, browser }) => {
  const phone = '+966519999104', password = `agent-${Date.now()}`; await signIn(page, PEOPLE.staff); await open(page, 'staff'); await page.getByRole('button', { name: 'Add a staff person' }).click();
  for (const [label, value] of [['Name', 'Book Agent'], ['Phone', phone], ['Email', 'book.agent@example.com'], ['Password', password]] as const) await dialog(page).getByLabel(label, { exact: true }).fill(value);
  await tick(page, 'Bookings: Write').check({ force: true }); await expect(tick(page, 'Bookings: Read')).toBeChecked(); await expect(tick(page, 'Bookings: Delete')).not.toBeChecked(); // write brings read
  await tick(page, 'Places: Delete').check({ force: true }); await tick(page, 'Places: Read').uncheck({ force: true }); await expect(tick(page, 'Places: Delete')).not.toBeChecked(); // without read there is no delete
  await expect(tick(page, 'Invoices: Write')).toHaveCount(0); await dialog(page).getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.getByRole('row', { name: /Book Agent/ })).toContainText('1 of 15 parts'); await expect(page.getByRole('row', { name: /Book Agent/ })).toContainText('May change: Bookings');

  const context = await browser.newContext(), agent = await context.newPage(), errors = watchErrors(agent), token = await signIn(agent, phone, password), ids = await companies(agent, token); await open(agent, 'home'); await said(agent, 'Choose a part of the platform in the menu.');
  expect((await agent.getByRole('navigation', { name: 'Main menu' }).getByRole('link').allTextContents())).toEqual(['Home', 'Bookings']);
  await open(agent, `bookings/new?company=${ids[SHIPPER]}`); await said(agent, `You work for ${SHIPPER}.`); await pickAddress(agent, 'Pickup', 'Riyadh warehouse'); // booking needs the addresses, so they are found without the right to see the places
  await open(agent, 'bookings'); await agent.getByRole('button', { name: 'Open', exact: false }).first().click(); await agent.locator('tbody a').first().click(); await ready(agent); await expect(agent.getByRole('button', { name: 'Cancel booking' })).toHaveCount(0);
  for (const path of ['places', 'companies', 'drivers', 'orders', 'tracking', 'pricing', 'settings', 'staff', 'activity']) { await open(agent, path); await said(agent, 'You may not see this page'); }
  for (const lang of ['en', 'ar']) await checkScreen(agent, `/${lang}/home`);
  expect(errors).toEqual([]);

  // The admin gives one more right, and it works from the next page on.
  await page.getByRole('row', { name: /Book Agent/ }).getByRole('button', { name: 'Change' }).click(); await tick(page, 'Bookings: Delete').check({ force: true }); await dialog(page).getByRole('button', { name: 'Save', exact: true }).click(); await said(page, 'Saved');
  await open(agent, 'bookings'); await agent.getByRole('button', { name: 'Open', exact: false }).first().click(); await agent.locator('tbody a').first().click(); await expect(agent.getByRole('button', { name: 'Cancel booking' })).toBeVisible(); await context.close();
});

test('the access table follows the rules on a desk and a phone, in both languages', async ({ page }) => {
  await signIn(page, PEOPLE.staff);
  for (const [lang, add] of [['en', 'Add a staff person'], ['ar', 'إضافة موظف']] as const) for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto(`/${lang}/staff`); await ready(page); await page.getByRole('button', { name: add }).click(); await expect(dialog(page).getByRole('checkbox')).toHaveCount(30);
    expect(await dialog(page).locator('.overflow-y-auto').evaluate((e) => e.scrollWidth - e.clientWidth), `${lang} ${width}`).toBeLessThanOrEqual(0);
  }
});
