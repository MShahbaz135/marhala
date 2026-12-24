import { expect, test, type Page } from '@playwright/test';
import { checkScreen, getJson, PEOPLE, ready, signIn, watchErrors } from './helpers';

const SCREENS = {
  shipper: ['places', 'products', 'carriers', 'invoices', 'reports', 'company', 'team', 'profile', 'notifications'],
  carrier: ['browse', 'drivers', 'vehicles', 'papers', 'invoices', 'reports', 'drivers/:drivers', 'vehicles/:vehicles'],
  staff: ['companies', 'companies/:companies', 'users', 'pricing', 'reports', 'papers', 'staff', 'activity', 'messages', 'settings'],
} as const;

for (const [who, screens] of Object.entries(SCREENS)) {
  for (const screen of screens) {
    test(`${who}: ${screen} opens in English and Arabic`, async ({ page }) => {
      const errors = watchErrors(page), token = await signIn(page, PEOPLE[who as keyof typeof PEOPLE]);
      let path: string = screen;
      const [base, of] = screen.split('/:');
      if (of) path = `${base}/${(await getJson<{ items: { id: string }[] }>(page, token, `/${of}?limit=1`)).items[0]!.id}`;
      for (const lang of ['en', 'ar']) await checkScreen(page, `/${lang}/${path}`);
      expect(errors).toEqual([]);
    });
  }
}

const dialog = (page: Page) => page.getByRole('dialog');
const open = async (page: Page, path: string) => { await page.goto(`/en/${path}`); await ready(page); };
const said = (page: Page, text: string) => expect(page.getByText(text).first()).toBeVisible();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmMIQAAAABJRU5ErkJggg==', 'base64');

test('a shipper adds a place', async ({ page }) => {
  await signIn(page, PEOPLE.shipper);
  await open(page, 'places');
  await page.getByRole('button', { name: 'Add a place' }).first().click();
  const form = dialog(page);
  await form.getByLabel('Name', { exact: true }).fill('Test yard');
  await form.getByLabel('City').selectOption({ label: 'Riyadh' });
  await form.getByLabel('Address').fill('Industrial road 5');
  await form.getByRole('button', { name: 'Save place' }).click();
  await said(page, 'Place saved');
  await said(page, 'Test yard');
});

test('a shipper imports products: a wrong row saves nothing, a right file is saved', async ({ page }) => {
  await signIn(page, PEOPLE.shipper);
  await open(page, 'products');
  await page.getByRole('button', { name: 'Import' }).click();
  const form = dialog(page), header = 'sku,nameEn,nameAr,barcode,unitPriceSar,weightKg,unit,category';
  await form.getByLabel('Or paste the text here').fill(`${header}\nT-1,Test pump,مضخة,,10.00,1,piece,\nT-2,,صمام,,10.00,1,piece,`);
  await form.getByRole('button', { name: 'Import', exact: true }).click();
  await said(page, 'Nothing was saved');
  await form.getByLabel('Or paste the text here').fill(`${header}\nT-1,Test pump,مضخة,,10.00,1,piece,\nT-2,Test valve,صمام,,10.00,1,piece,`);
  await form.getByRole('button', { name: 'Import', exact: true }).click();
  await said(page, '2 added, 0 changed');
});

test('a shipper adds a carrier group', async ({ page }) => {
  await signIn(page, PEOPLE.shipper);
  await open(page, 'carriers');
  await page.getByRole('button', { name: 'Groups' }).click();
  await page.getByRole('button', { name: 'Add a group' }).first().click();
  await dialog(page).getByLabel('Name of the group').fill('Cold goods');
  await dialog(page).getByRole('checkbox').first().check({ force: true }); // the tick icon lies over the box
  await dialog(page).getByRole('button', { name: 'Save group' }).click();
  await said(page, 'Group saved');
  await said(page, 'Cold goods');
});

test('a carrier accepts a booking', async ({ page }) => {
  await signIn(page, PEOPLE.carrier);
  await open(page, 'browse');
  await page.locator('tbody tr').first().click();
  await dialog(page).getByRole('button', { name: /^Accept for/ }).click();
  await page.getByRole('button', { name: 'Accept booking' }).click();
  await expect(page).toHaveURL(/\/en\/bookings\/[0-9a-f-]{36}/); // the booking's page is the lead's
});

test('a carrier adds a driver with a document', async ({ page }) => {
  await signIn(page, PEOPLE.carrier);
  await open(page, 'drivers');
  await page.getByRole('button', { name: 'Add a driver' }).first().click();
  const form = dialog(page);
  await form.getByLabel('Name', { exact: true }).fill('Test Driver');
  await form.getByLabel('Phone').fill('+966519999001');
  await form.getByLabel('National ID or residence number').fill('1099999001');
  await form.getByLabel('Licence number').fill('LIC-TEST-1');
  await form.getByLabel('Licence expires').fill('2030-01-01');
  await form.getByLabel('First password').fill(`driver-${Date.now()}`);
  await form.getByRole('button', { name: 'Save driver' }).click();
  await said(page, 'Driver saved');
  await page.getByRole('link', { name: 'Test Driver' }).or(page.getByRole('cell', { name: 'Test Driver' })).first().click();
  await page.getByRole('button', { name: 'Add a document' }).click();
  await dialog(page).getByLabel('Kind of document').selectOption({ label: 'Driving licence' });
  await dialog(page).locator('input[type=file]').setInputFiles({ name: 'licence.png', mimeType: 'image/png', buffer: PNG });
  await dialog(page).getByRole('button', { name: 'Save document' }).click();
  await said(page, 'Document saved');
});

test('staff approve a company', async ({ page }) => {
  await signIn(page, PEOPLE.staff);
  await open(page, 'companies');
  await page.getByText('Wadi Cargo').first().click();
  await expect(page).toHaveURL(/\/companies\/[0-9a-f-]{36}/);
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Approve', exact: true }).click();
  await said(page, 'Company approved');
});

test('staff set a rate', async ({ page }) => {
  await signIn(page, PEOPLE.staff);
  await open(page, 'pricing');
  await page.getByRole('button', { name: 'Set a rate' }).click();
  await dialog(page).getByLabel('From', { exact: true }).selectOption({ label: 'Riyadh' });
  await dialog(page).getByLabel('To', { exact: true }).selectOption({ label: 'Jeddah' });
  await dialog(page).getByLabel('Carrier pay per vehicle').fill('2500.57');
  await dialog(page).getByRole('button', { name: 'Save rate' }).click();
  await said(page, 'Rate saved');
  await said(page, '2,500.57');
});

test('a new staff agent with one permission can do that and not the rest', async ({ page, browser }) => {
  const phone = '+966519999002', password = `agent-${Date.now()}`;
  await signIn(page, PEOPLE.staff);
  await open(page, 'staff');
  await page.getByRole('button', { name: 'Add a staff person' }).click();
  const form = dialog(page);
  await form.getByLabel('Name', { exact: true }).fill('Test Agent');
  await form.getByLabel('Phone').fill(phone);
  await form.getByLabel('Email').fill('test.agent@example.com');
  await form.getByLabel('Password').fill(password);
  await form.getByRole('checkbox', { name: /^Reports/ }).check({ force: true });
  await form.getByRole('button', { name: 'Save' }).click();
  await said(page, 'Test Agent');

  const context = await browser.newContext(), agent = await context.newPage();
  await signIn(agent, phone, password);
  await open(agent, 'reports');
  await expect(agent.getByRole('button', { name: 'Download for Excel' })).toBeVisible();
  await open(agent, 'pricing');
  await expect(agent.getByRole('button', { name: 'Set a rate' })).toHaveCount(0);
  await open(agent, 'users');
  await expect(agent.getByRole('button', { name: /^(Block|Sign in as)$/ })).toHaveCount(0);
  await open(agent, 'settings');
  await expect(agent.getByRole('button', { name: 'Save settings' })).toHaveCount(0);
  for (const path of ['staff', 'activity', 'messages']) { await open(agent, path); await said(agent, 'You may not see this page'); }
  await context.close();
});

test('staff sign in as a shipper and come back', async ({ page }) => {
  await signIn(page, PEOPLE.staff);
  await open(page, 'users');
  await page.getByRole('searchbox').fill('Reem');
  await expect(page.getByRole('button', { name: 'Sign in as' })).toHaveCount(1); // the search waits a moment before it filters
  await page.getByRole('button', { name: 'Sign in as' }).click();
  await dialog(page).getByLabel('Reason').fill('Helping with a booking');
  await dialog(page).getByRole('button', { name: 'Sign in as' }).click();
  await expect(page).toHaveURL(/\/en\/home/);
  await page.getByRole('button', { name: /^(Stop|Back)/ }).click();
  await expect(page).toHaveURL(/\/en\/users/);
  await ready(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Users');
});
