import { COUNTRY, frame, project } from '@freight/map-data';
import { describe, expect, it } from 'vitest';
import { ago, canAssign, fitting, heading, isOld, panned, pinched, settled, STILL, zoomBy, type Cam } from '../src/carrier/logic';
import { counted, PACKAGES } from '../src/lib/i18n';

describe('counting in two languages', () => {
  it('says one and many in English', () => expect([0, 1, 2].map((n) => counted(n, 'en', PACKAGES))).toEqual(['0 packages', '1 package', '2 packages']));
  it('uses the Arabic forms', () => expect([1, 2, 3, 10, 11, 99, 100, 103, 111].map((n) => counted(n, 'ar', PACKAGES))).toEqual(['طرد واحد', 'طردان', '3 طرود', '10 طرود', '11 طردا', '99 طردا', '100 طرد', '103 طرود', '111 طردا']));
});

describe('a truck', () => {
  const stop = (id: string, status: string, eta: string | null) => ({ id, status, eta }) as never;
  it('heads for the stop of its event, and shows the next arrival while it stands', () => {
    const stops = [stop('a', 'pending', null), stop('b', 'pending', '2026-12-24T10:00:00Z')];
    expect(heading({ stops, event: { type: 'loading', stopId: 'a', since: null } })).toMatchObject({ stop: { id: 'a' }, eta: '2026-12-24T10:00:00Z' });
  });
  it('is old after ten minutes', () => {
    const now = Date.parse('2026-12-24T10:00:00Z');
    expect([isOld('2026-12-24T09:51:00Z', now), isOld('2026-12-24T09:49:00Z', now)]).toEqual([false, true]);
    expect([ago('2026-12-24T09:59:40Z', now), ago('2026-12-24T09:13:00Z', now), ago('2026-12-24T07:00:00Z', now)]).toEqual([{ key: 'now', n: 0 }, { key: 'ago_min', n: 47 }, { key: 'ago_hour', n: 3 }]);
  });
  it('can get a driver until loading starts, and only a truck that fits', () => {
    expect([canAssign({ status: 'created', kind: 'delivery' }), canAssign({ status: 'loading', kind: 'delivery' }), canAssign({ status: 'created', kind: 'return' })]).toEqual([true, false, false]);
    expect(fitting([{ type: 'box', capacityKg: 5000 }, { type: 'box', capacityKg: 900 }, { type: 'reefer', capacityKg: 9000 }], { vehicleType: 'box', weightKg: 1000 })).toEqual([{ type: 'box', capacityKg: 5000 }]);
  });
});

describe('the camera of the map', () => {
  const cam: Cam = { x: 500, y: 400, z: 1 }, zoom = { min: 0.3, max: 12 };
  /** Where a place of the map is on the screen, from the middle of the view. */
  const at = (k: Cam, [x, y]: [number, number]) => [(x - k.x) * k.z, (y - k.y) * k.z];
  it('keeps the place between two fingers where it is', () => {
    const next = settled(cam, pinched(STILL, 2, 100, -50, cam, zoom), COUNTRY);
    expect(at(next, [600, 350])).toEqual([100, -50]);
  });
  it('follows one finger and does not zoom past its limits', () => {
    expect(settled(cam, panned(STILL, 30, -20), COUNTRY)).toEqual({ x: 470, y: 420, z: 1 });
    expect(zoomBy(cam, 100, zoom).z).toBe(12);
    expect(pinched(STILL, 0.01, 0, 0, cam, zoom).s).toBeCloseTo(0.3);
  });
  it('shows the whole country on a phone', () => {
    const k = frame(COUNTRY, 390, 600, { l: 8, r: 8, t: 8, b: 8 }), [x, y] = at(k, project(24.7136, 46.6753));
    expect(Math.abs(x!)).toBeLessThan(195); expect(Math.abs(y!)).toBeLessThan(300);
  });
});
