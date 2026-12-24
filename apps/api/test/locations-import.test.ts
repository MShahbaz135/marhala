import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as t from '../src/db/schema';
import { startApp, World } from './helpers';

let w: World;
let shipper: Awaited<ReturnType<World['company']>>;
beforeAll(async () => { w = await startApp(); shipper = await w.company('shipper'); });
afterAll(() => w.stop());

const HEADER = 'name,address,city,lat,lng,contactName,contactPhone';
const send = (rows: string[], expected = 200) => shipper.api('post', '/locations/import', { csv: [HEADER, ...rows].join('\n') }, expected);
const list = async () => (await shipper.api('get', '/locations?limit=100')).body.items;

describe('locations import', () => {
  it('saves nothing when a row is wrong and names every problem', async () => {
    const { body } = await send(['Good,King Road,Riyadh,24.7,46.6,,', 'x,y,Atlantis,91,abc,z,123'], 400);
    expect(body.details.map((d: { row: number; field: string }) => `${d.row}:${d.field}`)).toEqual(['3:name', '3:address', '3:city', '3:lat', '3:lng', '3:contactName', '3:contactPhone']);
    expect(await list()).toEqual([]);
    expect((await shipper.api('post', '/locations/import', { csv: 'name,city\n' }, 400)).body.details[0].field).toBe('header');
  });

  it('reads English and Arabic city names and default radii', async () => {
    expect((await send(['المستودع,طريق الملك فهد,جدة,21.4858,39.1925,سامي,0555123456', '"Depot, 2",King Road,RIYADH,٢٤٫٧,46.6,,'])).body).toEqual({ created: 2 });
    const saved = await list();
    expect(saved.find((l: { name: string }) => l.name === 'المستودع')).toMatchObject({ cityId: 2, contactName: 'سامي', contactPhone: '+966555123456', innerRadiusM: 1000, outerRadiusM: 2000 });
    expect(saved.find((l: { name: string }) => l.name === 'Depot, 2')).toMatchObject({ cityId: 1, lat: 24.7, contactName: null });
  });

  it('takes the default radii from the settings', async () => {
    await w.db.q.insert(t.appSettings).values([{ key: 'innerRadiusM', value: 300 }, { key: 'outerRadiusM', value: 900 }]);
    await send(['Set depot,King Road,Dammam,26.4,50.1,,']);
    expect((await list())[0]).toMatchObject({ name: 'Set depot', innerRadiusM: 300, outerRadiusM: 900 });
    const one = { name: 'One', address: 'King Road', cityId: 1, lat: 24.7, lng: 46.6 };
    expect((await shipper.api('post', '/locations', one, 201)).body).toMatchObject({ innerRadiusM: 300, outerRadiusM: 900 });
    expect((await shipper.api('post', '/locations', { ...one, outerRadiusM: 5000 }, 201)).body).toMatchObject({ innerRadiusM: 300, outerRadiusM: 5000 });
    await shipper.api('post', '/locations', { ...one, innerRadiusM: 950 }, 400);
    await w.db.q.delete(t.appSettings);
  });

  it('refuses other roles', async () => {
    const carrier = await w.company('carrier');
    await carrier.api('post', '/locations/import', { csv: HEADER }, 403);
    await w.guest('post', '/locations/import', { csv: HEADER }, 401);
  });
});
