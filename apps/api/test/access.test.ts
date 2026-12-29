import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { desc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { complete, type Permission, PERMISSIONS } from '../src/common/access';
import * as t from '../src/db/schema';
import { inHours, PASSWORD, RIYADH, startApp, World } from './helpers';

let w: World, m: Awaited<ReturnType<World['market']>>, admin: Awaited<ReturnType<World['staff']>>;
beforeAll(async () => { w = await startApp(); m = await w.market(); admin = await w.staff(); });
afterAll(() => w.stop());

/** One staff agent with exactly these rights. */
async function agent(...permissions: Permission[]) {
  const a = await w.staff('staff_agent');
  await w.db.q.update(t.users).set({ permissions }).where(eq(t.users.id, a.user.id));
  return a;
}
const lastLog = async () => (await w.db.q.select().from(t.activityLog).orderBy(desc(t.activityLog.id)).limit(1))[0]!;
const forShipper = (path: string) => `${path}${path.includes('?') ? '&' : '?'}companyId=${m.shipper.company.id}`;
const forCarrier = (path: string) => `${path}${path.includes('?') ? '&' : '?'}companyId=${m.carrier.company.id}`;
let n = 0;
const company = (kind: 'shipper' | 'carrier') => { n++; return { company: { kind, nameEn: `New ${kind} ${n}`, nameAr: 'شركة جديدة', crNumber: String(4_000_000_000 + n) }, user: { fullName: 'First Person', phone: `05777000${String(n).padStart(2, '0')}`, email: `first${n}@example.com`, password: PASSWORD, locale: 'ar' } }; };
const newDriver = () => { n++; return { fullName: 'New Driver', phone: `05777000${String(n).padStart(2, '0')}`, nationalId: String(1_900_000_000 + n), licenseNumber: `N${n}`, licenseExpiresOn: '2031-01-01', password: PASSWORD }; };

describe('the staff admin', () => {
  it('adds a shipper and a carrier that can work at once', async () => {
    for (const kind of ['shipper', 'carrier'] as const) {
      const input = company(kind), { body } = await admin.api('post', '/companies', input, 201);
      expect(body).toMatchObject({ kind, status: 'approved', nameEn: input.company.nameEn });
      expect(await lastLog()).toMatchObject({ actorId: admin.user.id, action: 'company_added', entity: 'company', entityId: body.id, data: { person: 'First Person' } });
      const person = await w.signIn({ phone: `+966${input.user.phone.slice(1)}` });
      expect((await person.api('get', '/auth/me')).body).toMatchObject({ role: `${kind}_admin`, company: { status: 'approved' } });
      await admin.api('post', '/companies', input, 409);
    }
    await m.shipper.api('post', '/companies', company('shipper'), 403);
  });

  it('changes a company, also the number that the company cannot change, and its people', async () => {
    const { body: c } = await admin.api('post', '/companies', company('shipper'), 201), path = `/companies/${c.id}`;
    expect((await admin.api('patch', path, { crNumber: '4999999999', nameEn: 'Better Name' })).body).toMatchObject({ crNumber: '4999999999', nameEn: 'Better Name', status: 'approved' });
    expect(await lastLog()).toMatchObject({ action: 'company_changed', data: { fields: ['nameEn', 'crNumber'] } });
    n++;
    const { body: person } = await admin.api('post', `${path}/members`, { fullName: 'Second', phone: `05777000${String(n).padStart(2, '0')}`, email: `second${n}@example.com`, password: PASSWORD, role: 'member' }, 201);
    expect(person.role).toBe('shipper_member');
    expect(await lastLog()).toMatchObject({ action: 'person_added', entityId: person.id });
    expect((await admin.api('get', `${path}/members`)).body.items).toHaveLength(2);
    expect((await admin.api('patch', `${path}/members/${person.id}`, { role: 'admin' })).body.role).toBe('shipper_admin');
    expect((await admin.api('patch', `${path}/members/${person.id}`, { isActive: false })).body.isActive).toBe(false);
    expect((await w.db.q.select().from(t.users).where(eq(t.users.id, person.id)))[0]!.blockedByStaff).toBe(true);
    const fileId = await w.upload(admin.token), { body: paper } = await admin.api('post', `${path}/documents`, { kind: 'other', fileId }, 201);
    await admin.api('delete', `${path}/documents/${paper.id}`);
    expect(await lastLog()).toMatchObject({ action: 'company_paper_removed', entityId: c.id });
  });

  it('makes a booking for a shipper, accepts it for a carrier and chooses the driver', async () => {
    const { body: place } = await admin.api('post', forShipper('/locations'), { name: 'Staff place', address: 'Olaya', cityId: RIYADH, ...{ lat: 24.7, lng: 46.7 } }, 201);
    expect(await lastLog()).toMatchObject({ actorId: admin.user.id, action: 'place_added', entity: 'location', entityId: place.id, data: { company: { id: m.shipper.company.id } } });
    expect((await m.shipper.api('get', '/locations')).body.items.map((x: { id: string }) => x.id)).toContain(place.id);
    const { body: product } = await admin.api('post', forShipper('/products'), { sku: 'STAFF-1', nameEn: 'Pipe', nameAr: 'أنبوب' }, 201);

    const { body: b } = await admin.api('post', forShipper('/bookings'), m.body({ stops: m.stops(m.to.id, place.id), items: [{ vehicleNo: 1, productId: product.id, quantity: 2 }] }), 201);
    expect(b).toMatchObject({ status: 'open', shipper: { id: m.shipper.company.id } });
    expect(await lastLog()).toMatchObject({ action: 'booking_added', entity: 'booking', entityId: b.id });
    await m.shipper.api('get', `/bookings/${b.id}`);

    await admin.api('post', forCarrier(`/bookings/${b.id}/accept`), undefined, 200);
    expect((await admin.api('get', `/bookings/${b.id}`)).body).toMatchObject({ status: 'accepted', carrier: { id: m.carrier.company.id } });
    const orderId = b.orders[0].id as string;
    expect((await admin.api('get', forCarrier('/drivers/available'))).body.items[0].id).toBe(m.man.driver.id);
    expect((await admin.api('post', forCarrier(`/orders/${orderId}/assign`), { driverId: m.man.driver.id, vehicleId: m.truck.id }, 200)).body.status).toBe('assigned');
    expect(await lastLog()).toMatchObject({ action: 'driver_chosen', entity: 'order', entityId: orderId });
    // The booking and the step in the order carry the name of the staff person.
    expect((await w.db.q.select().from(t.bookings).where(eq(t.bookings.id, b.id)))[0]!.createdBy).toBe(admin.user.id);
  });

  it('looks after the fleet of a carrier', async () => {
    const { body: d } = await admin.api('post', forCarrier('/drivers'), newDriver(), 201);
    expect(d.companyId).toBe(m.carrier.company.id);
    const { body: v } = await admin.api('post', forCarrier('/vehicles'), { plate: 'STF 1', type: 'box', capacityKg: 4000, registrationExpiresOn: '2031-01-01' }, 201);
    expect((await admin.api('patch', forCarrier(`/vehicles/${v.id}`), { capacityKg: 5000 })).body.capacityKg).toBe(5000);
    const log = await lastLog();
    expect(log).toMatchObject({ action: 'vehicle_changed', data: { fields: ['capacityKg'] } });
    expect(JSON.stringify(await w.db.q.select().from(t.activityLog))).not.toContain(PASSWORD);
    const { body: paper } = await admin.api('post', forCarrier(`/drivers/${d.id}/documents`), { kind: 'id_card', fileId: await w.upload(admin.token) }, 201);
    await admin.api('delete', forCarrier(`/fleet-documents/${paper.id}`));
    await admin.api('patch', forCarrier(`/drivers/${d.id}`), { isActive: false });
    // Without a company staff see every fleet, and whose it is.
    const all = (await admin.api('get', '/drivers')).body.items;
    expect(all.find((x: { id: string }) => x.id === d.id).company).toMatchObject({ id: m.carrier.company.id });
    const other = await w.company('carrier');
    expect((await admin.api('get', `/drivers?companyId=${other.company.id}`)).body.items).toEqual([]);
    await admin.api('patch', `/drivers/${d.id}?companyId=${other.company.id}`, { isActive: true }, 404);
    expect((await m.carrier.api('get', '/drivers')).body.items[0]).not.toHaveProperty('company.id');
    expect((await admin.api('get', '/admin/activity-log?entity=driver')).body.items[0].subject).toEqual({ nameEn: 'New Driver', nameAr: 'New Driver' });
  });

  it('must say which company, of the right kind and approved', async () => {
    const pending = await w.company('shipper', 'pending');
    expect((await admin.api('get', '/locations', undefined, 400)).body.details).toEqual([{ field: 'companyId', problem: 'Choose a company first' }]);
    await admin.api('get', '/locations?companyId=1', undefined, 400);
    await admin.api('get', forCarrier('/locations'), undefined, 404);
    await admin.api('get', `/locations?companyId=${randomUUID()}`, undefined, 404);
    await admin.api('get', `/locations?companyId=${pending.company.id}`);
    expect((await admin.api('post', `/products?companyId=${pending.company.id}`, { sku: 'A', nameEn: 'Aa', nameAr: 'Aa' }, 400)).body.details[0].problem).toBe('Approve this company first');
  });

  it('does not log the test run of an import, and logs the real one', async () => {
    const at = (h: number) => new Date(Date.parse(inHours(h)) + 3 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');
    const csv = `ref,pickup,delivery,receiverName,receiverPhone,vehicleType,vehicles,goods,weightKg,pickupAt,closesAt,sku,quantity\nA1,${m.from.name},${m.to.name},Huda,0555123456,flatbed,1,Pumps,500,${at(30)},${at(20)},,`;
    const before = await lastLog();
    expect((await admin.api('post', forShipper('/bookings/import'), { csv, check: true }, 200)).body.saved).toBe(false);
    expect((await lastLog()).id).toBe(before.id);
    await admin.api('post', forShipper('/bookings/import'), { csv, check: false }, 200);
    expect(await lastLog()).toMatchObject({ action: 'bookings_imported', entity: 'company', entityId: m.shipper.company.id });
  });

  it('cannot accept for a carrier that the shipper did not choose', async () => {
    const other = await w.company('carrier'), b = await m.book({ visibility: 'chosen', carrierIds: [other.company.id] });
    expect((await admin.api('post', forCarrier(`/bookings/${b.id}/accept`), undefined, 409)).body.code).toBe('not_for_carrier');
    await m.carrier.api('post', `/bookings/${b.id}/accept`, undefined, 404); // the carrier itself only hears that there is nothing
  });
});

describe('a staff agent', () => {
  it('sees nothing without rights, except the lists of names', async () => {
    const a = await agent();
    for (const path of ['/dashboard/graphs', '/dashboard', '/admin/control-board', '/tracking/live', '/bookings', '/orders', '/companies', '/admin/users', '/drivers', '/vehicles', '/documents/expiring', '/delivery-rates', '/price-settings', '/invoices', '/reports/summary', '/settings', '/admin/activity-log', forShipper('/locations'), forShipper('/products')]) await a.api('get', path, undefined, 403);
    for (const path of ['/auth/me', '/company-choices', '/carriers', '/notifications']) await a.api('get', path);
    await a.api('get', '/admin/staff', undefined, 403);
    await a.api('get', '/admin/outbox', undefined, 403);
  });

  it('with read can look and not touch', async () => {
    const a = await agent(...PERMISSIONS.filter((p) => p.endsWith(':read'))), b = await m.book();
    for (const path of ['/dashboard/graphs', '/bookings', `/bookings/${b.id}`, '/orders', '/companies', `/companies/${m.shipper.company.id}`, '/drivers', '/admin/users', '/settings', '/reports/summary', forShipper('/locations'), forShipper('/product-categories')]) await a.api('get', path);
    await a.api('post', forShipper('/bookings'), m.body(), 403);
    await a.api('post', `/bookings/${b.id}/cancel`, { reason: 'Not allowed' }, 403);
    await a.api('post', '/companies', company('carrier'), 403);
    await a.api('post', `/companies/${m.carrier.company.id}/reject`, { reason: 'Not allowed' }, 403);
    await a.api('post', forCarrier('/drivers'), newDriver(), 403);
    await a.api('delete', forShipper(`/locations/${m.from.id}`), undefined, 403);
    await a.api('put', '/price-settings', { marginBps: 0, vatBps: 0, extraStopHalalas: 0 }, 403);
    await a.api('post', `/auth/login-as/${m.shipper.user.id}`, { reason: 'Not allowed' }, 403);
  });

  it('with write can add and change, but not take away', async () => {
    const a = await agent('fleet:write', 'products:write', 'users:write');
    const { body: v } = await a.api('post', forCarrier('/vehicles'), { plate: 'WRT 1', type: 'box', capacityKg: 4000, registrationExpiresOn: '2031-01-01' }, 201);
    await a.api('patch', forCarrier(`/vehicles/${v.id}`), { capacityKg: 4500 });
    await a.api('patch', forCarrier(`/vehicles/${v.id}`), { isActive: false }, 403);
    await a.api('patch', forCarrier(`/vehicles/${v.id}`), { capacityKg: 4600, isActive: false }, 403);
    await a.api('patch', forShipper(`/products/${m.item.id}`), { isActive: false }, 403);
    await a.api('patch', `/companies/${m.shipper.company.id}/members/${m.shipper.user.id}`, { isActive: false }, 403);
    await a.api('patch', `/admin/users/${m.shipper.user.id}`, { isActive: false }, 403);

    const d = await agent('fleet:delete');
    await d.api('patch', forCarrier(`/vehicles/${v.id}`), { capacityKg: 1000 }, 403);
    expect((await d.api('patch', forCarrier(`/vehicles/${v.id}`), { isActive: false })).body.isActive).toBe(false);
  });

  it('with the right to book can read the places and products of the booking form, and no more', async () => {
    const a = await agent('bookings:write');
    for (const path of ['/locations', '/products', '/carrier-groups', '/approved-carriers']) await a.api('get', forShipper(path));
    expect((await a.api('post', forShipper('/bookings'), m.body(), 201)).body.status).toBe('open');
    await a.api('post', forShipper('/products'), { sku: 'NO', nameEn: 'No no', nameAr: 'No no' }, 403);
    await a.api('get', '/drivers', undefined, 403);
  });

  it('opens only the files of the parts that it may read', async () => {
    const fileId = await w.upload(m.carrier.token);
    await m.carrier.api('post', `/drivers/${m.man.driver.id}/documents`, { kind: 'id_card', fileId }, 201);
    await (await agent('fleet:read')).api('get', `/files/${fileId}`);
    await (await agent('orders:read', 'companies:read')).api('get', `/files/${fileId}`, undefined, 404);
    await admin.api('get', `/files/${fileId}`);
  });

  it('hears only about work that it may do', async () => {
    const approver = await agent('companies:write'), other = await agent('bookings:write');
    await w.guest('post', '/auth/sign-up', company('shipper'), 201);
    expect((await approver.api('get', '/notifications/count')).body).toMatchObject({ unread: 1 });
    expect((await other.api('get', '/notifications/count')).body).toMatchObject({ unread: 0 });
  });
});

describe('the list of rights', () => {
  it('adds read to write and delete, in one order', () => {
    expect(complete(['fleet:delete', 'bookings:write', 'nothing:read'])).toEqual(['bookings:read', 'bookings:write', 'fleet:read', 'fleet:delete']);
    expect(complete(['login_as:write'])).toEqual(['login_as:write']);
  });
  it('changes the old yes and no rights into the new ones', async () => {
    const a = await w.staff('staff_agent'), b = await w.staff('staff_agent');
    await w.db.q.update(t.users).set({ permissions: ['companies', 'login_as'] }).where(eq(t.users.id, a.user.id));
    await w.db.q.update(t.users).set({ permissions: null }).where(eq(t.users.id, b.user.id));
    await w.db.q.execute(sql.raw(readFileSync('drizzle/0006_module_permissions.sql', 'utf8')));
    const now = async (x: typeof a) => (await x.api('get', '/auth/me')).body.permissions as string[];
    expect(await now(a)).toEqual(expect.arrayContaining(['bookings:read', 'companies:read', 'companies:write', 'companies:delete', 'login_as:write']));
    expect(await now(a)).not.toEqual(expect.arrayContaining(['bookings:delete']));
    expect(await now(b)).toEqual(expect.arrayContaining(['bookings:read', 'fleet:read']));
    expect((await now(b)).filter((p) => !p.endsWith(':read') || p.startsWith('reports'))).toEqual([]);
  });
});
