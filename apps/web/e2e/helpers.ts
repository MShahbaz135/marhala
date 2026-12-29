import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** The people of the demo data (apps/api/src/db/seed.ts). */
export const PEOPLE = { staff: '+966500000001', shipper: '+966500000002', carrier: '+966500000003' } as const;
const DEMO_PASSWORD = 'demo-password-1';
const API = 'http://localhost:4100/v1';

/** Signs in through the API. The refresh cookie lands in the page's browser context. Gives back a token for direct API calls. */
export async function signIn(page: Page, phone: string, password = DEMO_PASSWORD) {
  const headers = { origin: 'http://localhost:3100' };
  const step = await page.request.post(`${API}/auth/login`, { headers, data: { login: phone, password } });
  expect(step.ok(), await step.text()).toBeTruthy();
  const { challengeId } = await step.json() as { challengeId: string };
  const sent = await (await page.request.get(`${API}/dev/messages?limit=1&recipient=${encodeURIComponent(phone)}`)).json() as { items: { body: string }[] };
  const done = await page.request.post(`${API}/auth/verify-code`, { headers, data: { challengeId, code: sent.items[0]!.body.match(/\d{6}/)![0], client: 'web' } });
  expect(done.ok(), await done.text()).toBeTruthy();
  return (await done.json() as { accessToken: string }).accessToken;
}

/** Types a few words in an address field and takes the address that was used before. */
export async function pickAddress(page: Page, label: string, words: string, whole = new RegExp(words)) {
  const box = page.getByRole('combobox', { name: label, exact: true }); await box.click(); await box.fill(words);
  await page.getByRole('option', { name: whole }).click(); await expect(box).toHaveValue(whole);
}

export async function getJson<T>(page: Page, token: string, path: string) {
  return await (await page.request.get(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } })).json() as T;
}

/** Collects console and page errors from now on. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  // The menu links to /bookings, which the lead builds. Until that page exists, only its prefetch answers 404.
  page.on('console', (m) => { if (m.type() === 'error' && !m.location().url.includes('/bookings?_rsc=')) errors.push(`${m.text()} ${m.location().url}`); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Waits until the page has its heading and nothing is loading. The app keeps a live connection open, so the network is never idle. */
export async function ready(page: Page) {
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('[role=status][aria-label]')).toHaveCount(0);
  await page.waitForTimeout(600);
}

/** The rules every screen keeps: one h1, no sideways scroll on a desk or a phone, nothing serious for axe. */
export async function checkScreen(page: Page, path: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(path);
  await ready(page);
  await expect(page.locator('h1'), path).toHaveCount(1);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: `${path} scrolls sideways at ${width}` }).toBeLessThanOrEqual(0);
    await page.waitForTimeout(400); // colours fade in; axe must see the final ones
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`), `${path} at ${width}`).toEqual([]);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}
