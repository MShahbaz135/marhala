import { expect, test, type Page } from '@playwright/test';
import { checkScreen, getJson, PEOPLE, ready, signIn, watchErrors, pickAddress } from './helpers';

const API = 'http://localhost:4100/v1';
type Order = { id: string; number: string; status: string; stops: { id: string; kind: string; lat: number; lng: number; name: string }[]; packages: { code: string; pickupStatus: string; pickupStopId: string }[] };
const post = async (page: Page, token: string, path: string, data: object) => { const r = await page.request.post(`${API}${path}`, { headers: { authorization: `Bearer ${token}` }, data }); expect(r.ok(), await r.text()).toBeTruthy(); return r.json(); };
const card = (page: Page, number: string) => page.locator('[data-slot]', { hasText: number });

test.describe('signing in', () => {
  test('asks for the password and the code, and then opens the page that was asked for', async ({ page }) => {
    await page.goto('/en/orders'); await expect(page).toHaveURL(/login\?next=/);
    await page.getByLabel('Phone or email').fill('0500000002'); await page.getByLabel('Password', { exact: true }).fill('wrong password'); await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('p[role=alert]')).toContainText('not correct');
    await page.getByLabel('Password', { exact: true }).fill('demo-password-1'); await page.getByRole('button', { name: 'Sign in' }).click();
    const code = (await page.getByText('Your code is').innerText()).match(/\d{6}/)![0];
    await page.getByLabel('6-digit code').fill(code); // sends itself after the sixth digit
    await expect(page).toHaveURL(/\/en\/orders$/); await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
    await page.getByRole('button', { name: 'Reem Al Shehri' }).click(); await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/login/); await page.goto('/en/home'); await expect(page).toHaveURL(/login/);
  });
  test('registers a company that can sign in, but waits for approval', async ({ page }) => {
    await page.goto('/en/sign-up'); await page.getByText('Has trucks').click();
    await page.getByRole('button', { name: 'Send for approval' }).click(); await expect(page.getByText('Ten digits')).toBeVisible();
    for (const [label, value] of [['Company name in English', 'Desert Lines'], ['Company name in Arabic', 'خطوط الصحراء'], ['Commercial registration number', '1010555666'], ['Your name', 'Salem Ali'], ['Phone', '0533334444'], ['Email', 'salem@example.com'], ['Password', 'a long password']] as const) await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByRole('button', { name: 'Send for approval' }).click(); await expect(page.getByRole('heading', { name: 'Your company is registered' })).toBeVisible();
    await signIn(page, '+966533334444', 'a long password'); await page.goto('/en/home');
    await expect(page.getByRole('heading', { name: 'Our team checks your company' })).toBeVisible(); await expect(page.getByRole('link', { name: 'Find work' })).toHaveCount(0);
  });
  test('the trucks behind the card drive, and stand still when a person asks for less motion', async ({ page }) => {
    const places = () => page.locator('.truck').evaluateAll((all) => all.map((e) => getComputedStyle(e).transform));
    await page.goto('/en/login'); await ready(page); const before = await places(); expect(before.length).toBeGreaterThan(10);
    await expect.poll(async () => (await places()).every((at, n) => at !== before[n])).toBe(true);
    await page.emulateMedia({ reducedMotion: 'reduce' }); const still = await places(); await page.waitForTimeout(500); expect(await places()).toEqual(still);
  });
  test('shows and hides the password, and the card stays inside the window', async ({ page }) => {
    for (const lang of ['en', 'ar']) for (const width of [360, 800, 1100, 1900]) {
      await page.setViewportSize({ width, height: 900 }); await page.goto(`/${lang}/login`); await ready(page);
      const card = (await page.locator('main').boundingBox())!, at = `${lang} at ${width}`; expect(card.x, at).toBeGreaterThanOrEqual(0); expect(card.x + card.width, at).toBeLessThanOrEqual(width);
    }
    await page.goto('/en/login'); const field = page.getByLabel('Password', { exact: true }), eye = page.getByRole('button', { name: 'Show password' });
    await field.fill('something'); await expect(field).toHaveAttribute('type', 'password'); await eye.click(); await expect(field).toHaveAttribute('type', 'text'); await expect(eye).toHaveAttribute('aria-pressed', 'true'); await eye.click(); await expect(field).toHaveAttribute('type', 'password');
  });
  for (const path of ['login', 'sign-up', 'forgot']) test(`${path} follows the rules in both languages`, async ({ page }) => { for (const lang of ['en', 'ar']) await checkScreen(page, `/${lang}/${path}`); });
});

test.describe('the dashboard', () => {
  const card = (page: Page, name: string) => page.getByRole('link').filter({ has: page.getByRole('heading', { name, exact: true }) });
  test('shows each person the numbers of their own work', async ({ browser }) => {
    for (const [who, cards, graph] of [
      ['staff', ['New shippers', 'New carriers', 'Waiting for approval', 'Accepted bookings'], 'New companies'],
      ['shipper', ['Accepted by carriers', 'Waiting for a carrier', 'On the road', 'Delivered orders'], 'Your bookings'],
      ['carrier', ['Bookings you can accept', 'Accepted by you', 'Free drivers', 'Income from finished orders'], 'Work for you'],
    ] as const) {
      const page = await (await browser.newContext()).newPage(); await signIn(page, PEOPLE[who]);
      for (const lang of ['en', 'ar']) {
        await page.goto(`/${lang}/home`); await ready(page);
        if (lang === 'en') { for (const name of cards) await expect(card(page, name)).toBeVisible(); await expect(page.getByRole('heading', { name: graph, exact: true })).toBeVisible(); }
        for (const width of [1440, 1080, 360]) { // no number or text is wider than its card
          await page.setViewportSize({ width, height: 900 });
          expect(await page.locator('main a:has(h2)').evaluateAll((all) => all.filter((a) => [...a.querySelectorAll('h2, bdi, span')].some((x) => { const i = x.getBoundingClientRect(), o = a.getBoundingClientRect(); return i.width > 0 && (i.left < o.left - 0.5 || i.right > o.right + 0.5); })).map((a) => a.textContent)), `${who} ${lang} ${width}`).toEqual([]);
        }
        await page.setViewportSize({ width: 1440, height: 900 });
      }
      await page.context().close();
    }
  });
  test('changes every graph with the period, and shows the numbers of a bar by mouse and by keyboard', async ({ page }) => {
    const token = await signIn(page, PEOPLE.shipper), { series } = await getJson<{ series: Record<'booked' | 'accepted', { now: number[] }> }>(page, token, '/dashboard/graphs'), booked = series.booked.now.at(-1)!, accepted = series.accepted.now.at(-1)!;
    expect(booked).toBeGreaterThan(accepted); expect(accepted).toBeGreaterThan(0); await page.goto('/en/home'); const bars = page.getByRole('list', { name: 'Your bookings' }).getByRole('button');
    await expect(bars).toHaveCount(7); await expect(card(page, 'Accepted by carriers')).toContainText(String(accepted)); await expect(bars.last()).toHaveAccessibleName(new RegExp(`Booked ${booked}, Accepted ${accepted}$`));
    await page.getByRole('button', { name: '12 months' }).click(); await expect(bars).toHaveCount(12); await page.getByRole('button', { name: '8 weeks' }).click(); await expect(bars).toHaveCount(8);
    const tip = page.locator('main').getByText(/^Week of/); await expect(tip).toHaveCount(0); await bars.last().hover(); await expect(tip).toBeVisible(); await page.locator('h1').hover(); await expect(tip).toHaveCount(0);
    await bars.first().focus(); await expect(tip).toBeVisible();
    await card(page, 'Waiting for a carrier').click(); await expect(page).toHaveURL(/\/en\/bookings$/);
  });
  test('a carrier opens a booking from the list and can accept it', async ({ page }) => {
    await signIn(page, PEOPLE.carrier); await page.goto('/en/home'); await page.locator('main li a[href*="/bookings/"]').first().click();
    await expect(page).toHaveURL(/\/en\/bookings\/[0-9a-f-]{36}/); await expect(page.getByRole('button', { name: /Accept/ }).first()).toBeVisible();
  });
});

test.describe('the main screens', () => {
  for (const [who, paths] of [['shipper', ['home', 'bookings', 'bookings/new', 'bookings/import', 'orders', 'tracking']], ['carrier', ['home', 'bookings', 'orders', 'tracking']], ['staff', ['home', 'bookings', 'orders', 'tracking']]] as const)
    for (const path of paths) test(`${who}: ${path} opens in English and Arabic`, async ({ page }) => { const errors = watchErrors(page); await signIn(page, PEOPLE[who]); for (const lang of ['en', 'ar']) await checkScreen(page, `/${lang}/${path}`); expect(errors).toEqual([]); });
  test('one booking and one order open in English and Arabic', async ({ page }) => {
    const errors = watchErrors(page), token = await signIn(page, PEOPLE.shipper), { items } = await getJson<{ items: { id: string; bookingId?: string }[] }>(page, token, '/orders?active=true&limit=1'), order = await getJson<{ bookingId: string }>(page, token, `/orders/${items[0]!.id}`);
    for (const lang of ['en', 'ar']) { await checkScreen(page, `/${lang}/orders/${items[0]!.id}`); await checkScreen(page, `/${lang}/bookings/${order.bookingId}`); }
    expect(errors).toEqual([]);
  });
});

test.describe('live tracking', () => {
  test('shows every truck with its event, and never a word such as late', async ({ page }) => {
    await signIn(page, PEOPLE.shipper); await page.goto('/en/tracking'); await expect(page.locator('[data-slot]')).toHaveCount(8);
    await expect(card(page, 'ZQO0000003')).toContainText('Arriving'); await expect(card(page, 'ZQO0000007')).toContainText('Loading');
    expect(await page.locator('main').innerText()).not.toMatch(/\blate\b|on time|no signal|marhala/i);
    await page.getByRole('button', { name: 'Loading 1' }).click(); await expect(page.locator('[data-slot]')).toHaveCount(1);
    await page.getByRole('button', { name: 'All 8' }).click(); await page.getByLabel('Find an order').fill('hail'); await expect(page.locator('[data-slot]')).toHaveCount(1);
    await page.getByLabel('Find an order').fill('nothing here'); await page.getByRole('button', { name: 'Show all' }).click(); await expect(page.locator('[data-slot]')).toHaveCount(8);
  });
  test('opens a trip with several stops, and pulling the truck back replays it', async ({ page }) => {
    await signIn(page, PEOPLE.shipper); await page.goto('/en/tracking'); const open = card(page, 'ZQO0000005'); await open.locator('.head').click();
    await expect(open).toContainText('Stop 3 of 4'); for (const place of ['Riyadh warehouse', 'Buraydah branch', 'Hail branch', 'Tabuk branch']) await expect(open).toContainText(place);
    const rail = open.getByRole('slider'); await expect(rail).toBeEnabled({ timeout: 10_000 }); await rail.fill('500');
    await expect(page.getByRole('button', { name: /Back to now/ })).toBeVisible(); await expect(open).toContainText('Was here at');
    await page.getByRole('button', { name: /Back to now/ }).click(); await expect(open).toContainText('Arrives'); await page.keyboard.press('Escape'); await expect(open).toHaveAttribute('data-on', 'false');
  });
  test('moves a truck and changes its event without a reload', async ({ page }) => {
    const driver = await signIn(page, '+966510000001'); await page.context().clearCookies(); await signIn(page, PEOPLE.shipper); await page.goto('/en/tracking'); await expect(card(page, 'ZQO0000001')).toContainText('In transit');
    const { active } = await getJson<{ active: Order }>(page, driver, '/driver/trip'), to = active.stops[1]!; await page.waitForTimeout(4000); // the demo points are only seconds old
    const at = (lat: number, s: number) => post(page, driver, '/driver/locations', { orderId: active.id, pings: [{ lat, lng: to.lng, speedKmh: 40, recordedAt: new Date(Date.now() - s * 1000).toISOString() }] });
    // The truck cannot jump 300 km: three points that agree with each other correct an old position.
    for (const s of [2, 1, 0]) await at(to.lat + 0.0135, s); await expect(card(page, 'ZQO0000001')).toContainText('Arriving', { timeout: 15_000 });
    await page.waitForTimeout(3500); for (const s of [2, 1, 0]) await at(to.lat, s); await expect(card(page, 'ZQO0000001')).toContainText('Unloading', { timeout: 15_000 });
  });
});

test('a booking with two pickups goes from the form to the driver', async ({ page }) => {
  await signIn(page, PEOPLE.shipper); await page.goto('/en/bookings/new'); await ready(page);
  const choose = async (label: string, nth: number, text: string) => { const box = page.getByRole('combobox', { name: label, exact: true }).nth(nth); await box.click(); await box.fill(text.slice(0, 5)); await page.getByRole('option', { name: new RegExp(text) }).click(); await expect(box).toHaveValue(text); };
  await page.getByRole('button', { name: /Send the booking/ }).click(); await expect(page.locator('p[role=alert]')).toBeVisible(); // empty: the fields say what is missing
  await pickAddress(page, 'Pickup', 'Riyadh warehouse'); await page.getByRole('button', { name: 'Add a stop' }).click(); await page.getByRole('button', { name: 'Pick up here' }).click(); await pickAddress(page, 'Stop 2', 'Dammam warehouse'); await pickAddress(page, 'Delivery', 'Jeddah branch');
  await page.getByLabel('Who receives').fill('Huda Omar'); await page.getByLabel('Phone of the receiver').fill('0555123456');
  await page.getByRole('radio', { name: 'Box' }).check(); await page.getByLabel('Weight in each').fill('4000'); await page.getByLabel('What do you send?').fill('Test pumps');
  for (const [n, product, from] of [[0, 'Water pump 240 V', '1. Riyadh warehouse'], [1, 'Valve 80 mm', '2. Dammam warehouse']] as const) { await page.getByRole('button', { name: 'Add a product' }).click(); await choose('Product', n, product); await page.getByLabel('Pieces').nth(n).fill('2'); await page.getByLabel('Load at').nth(n).selectOption({ label: from }); }
  await expect(page.getByRole('button', { name: 'Book for SAR 3,225.75' })).toBeVisible(); // (2,400 + 150) + 10% + 15%
  await page.getByRole('button', { name: /Book for/ }).click(); await expect(page).toHaveURL(/bookings\/[0-9a-f-]{36}/); await expect(page.getByText('Open for carriers', { exact: true })).toBeVisible(); const url = page.url();

  await page.context().clearCookies(); await signIn(page, PEOPLE.carrier); await page.goto(url.replace(/.*\/en/, '/en')); await ready(page);
  const id = url.split('/').at(-1)!, token = await signIn(page, PEOPLE.carrier); await post(page, token, `/bookings/${id}/accept`, {});
  await post(page, token, '/drivers', { fullName: 'Nasser Test', phone: '0544445555', nationalId: '1099887766', licenseNumber: 'T-1', licenseExpiresOn: '2030-01-01', password: 'driver password' }); await post(page, token, '/vehicles', { plate: 'TST 100', type: 'box', capacityKg: 9000, registrationExpiresOn: '2030-01-01' });
  await page.reload(); await page.getByRole('table', { name: 'Orders' }).getByRole('link').click(); await page.getByRole('button', { name: 'Choose driver and vehicle' }).click();
  const panel = page.getByRole('dialog'); await panel.getByText('Nasser Test').click(); await panel.getByText('TST 100').click(); await panel.getByRole('button', { name: 'Send to the driver' }).click();
  await expect(page.getByText('Driver chosen. He gets a message now.')).toBeVisible(); await expect(page.locator('h1')).toContainText('Waiting for the driver');

  const driver = await signIn(page, '+966544445555', 'driver password'), { waiting } = await getJson<{ waiting: Order[] }>(page, driver, '/driver/trip'); expect(waiting).toHaveLength(1); expect(waiting[0]!.stops.map((s) => s.kind)).toEqual(['pickup', 'pickup', 'delivery']);
});

test('the papers of an order open as a PDF', async ({ page }) => {
  const token = await signIn(page, PEOPLE.shipper), { items } = await getJson<{ items: { id: string }[] }>(page, token, '/orders?active=true&limit=1');
  for (const paper of ['labels', 'transport', 'report']) { const r = await page.request.get(`${API}/orders/${items[0]!.id}/${paper}.pdf`, { headers: { authorization: `Bearer ${token}` } }); expect(r.headers()['content-type']).toBe('application/pdf'); expect((await r.body()).length).toBeGreaterThan(5000); }
  await page.goto(`/en/orders/${items[0]!.id}`); const [tab] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Print labels' }).click()]); await expect.poll(() => tab.url()).toMatch(/^blob:|about:blank/);
});
