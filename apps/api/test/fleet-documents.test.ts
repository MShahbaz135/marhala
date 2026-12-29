import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { todayInRiyadh } from '../src/common/numbers';
import * as t from '../src/db/schema';
import { startApp, World } from './helpers';

let w: World;
beforeAll(async () => { w = await startApp(); });
afterAll(() => w.stop());

const day = (offset: number) => todayInRiyadh(new Date(Date.now() + offset * 86_400_000));
type Who = Awaited<ReturnType<World['company']>>;
const file = (who: { token: string }) => w.upload(who.token);
const download = (who: { token: string }, id: string) => w.http.get(`/v1/files/${id}`).set('Authorization', `Bearer ${who.token}`);

describe('driver and vehicle documents', () => {
  it('saves, lists and removes, and only the owner and staff can open the file', async () => {
    const carrier: Who = await w.company('carrier'), other = await w.company('carrier'), staff = await w.staff('staff_agent');
    const colleague = await w.signIn(await w.user('carrier_member', carrier.company.id));
    const man = await w.driver(carrier.company.id), truck = await w.vehicle(carrier.company.id);
    for (const path of [`/drivers/${man.driver.id}/documents`, `/vehicles/${truck.id}/documents`]) {
      const fileId = await file(carrier);
      const { body } = await carrier.api('post', path, { kind: 'insurance', fileId, expiresOn: day(400) }, 201);
      expect(body).toMatchObject({ kind: 'insurance', fileId, expiresOn: day(400) });
      expect((await carrier.api('get', path)).body.items).toHaveLength(1);
      expect((await staff.api('get', path)).body.items).toHaveLength(1);
      expect((await download(colleague, fileId)).status).toBe(200);
      expect((await download(staff, fileId)).status).toBe(200);
      expect((await download(other, fileId)).status).toBe(404);
      expect((await download(man, fileId)).status).toBe(404);

      await other.api('get', path, undefined, 404);
      await other.api('post', path, { kind: 'other', fileId: await file(other) }, 404);
      await carrier.api('post', path, { kind: 'other', fileId: await file(other) }, 404); // not my file
      await carrier.api('post', path, { kind: 'passport', fileId }, 400);
      await staff.api('post', path, { kind: 'other', fileId }, 400); // staff must say for which carrier
      await other.api('delete', `/fleet-documents/${body.id}`, undefined, 404);
      await staff.api('delete', `/fleet-documents/${body.id}`, undefined, 400);
      await carrier.api('delete', `/fleet-documents/${body.id}`);
      expect((await carrier.api('get', path)).body.items).toEqual([]);
    }
  });

  it('lists what has expired or expires soon, oldest first', async () => {
    const carrier = await w.company('carrier'), other = await w.company('carrier'), shipper = await w.company('shipper'), staff = await w.staff();
    const man = await w.driver(carrier.company.id, { fullName: 'سائق أحمد', licenseExpiresOn: day(30) });
    await w.driver(carrier.company.id, { licenseExpiresOn: day(31) });
    await w.driver(carrier.company.id, { licenseExpiresOn: day(-5), isActive: true });
    const truck = await w.vehicle(carrier.company.id, { plate: 'أ ب ج 1', registrationExpiresOn: day(-1) });
    await w.vehicle(carrier.company.id, { registrationExpiresOn: day(-9), isActive: false });
    await carrier.api('post', `/vehicles/${truck.id}/documents`, { kind: 'periodic_inspection', fileId: await file(carrier), expiresOn: day(0) }, 201);
    await carrier.api('post', `/vehicles/${truck.id}/documents`, { kind: 'other', fileId: await file(carrier) }, 201);
    await w.db.q.insert(t.companyDocuments).values({ companyId: carrier.company.id, kind: 'transport_licence', fileId: await file(carrier), expiresOn: day(10) });
    await w.db.q.insert(t.companyDocuments).values({ companyId: shipper.company.id, kind: 'tax_certificate', fileId: await file(shipper), expiresOn: day(-20) });

    const { items } = (await carrier.api('get', '/documents/expiring')).body;
    expect(items.map((i: { kind: string; expired: boolean }) => [i.kind, i.expired])).toEqual([
      ['driving_licence', true], ['registration', true], ['periodic_inspection', false], ['transport_licence', false], ['driving_licence', false]]);
    expect(items[4]).toEqual({ kind: 'driving_licence', ownerType: 'driver', ownerId: man.driver.id, ownerName: 'سائق أحمد', companyId: carrier.company.id, companyName: carrier.company.nameEn, expiresOn: day(30), expired: false });
    expect(items[1]).toMatchObject({ ownerType: 'vehicle', ownerName: 'أ ب ج 1' });
    expect((await other.api('get', '/documents/expiring')).body.items).toEqual([]);
    const everything = (await staff.api('get', '/documents/expiring')).body.items;
    expect(everything).toHaveLength(6);
    expect(everything[0]).toMatchObject({ kind: 'tax_certificate', ownerType: 'company', companyId: shipper.company.id });
    await w.db.q.insert(t.appSettings).values({ key: 'documentAlertDays', value: 5 });
    expect((await carrier.api('get', '/documents/expiring')).body.items).toHaveLength(3);
    await shipper.api('get', '/documents/expiring', undefined, 403);
  });
});
