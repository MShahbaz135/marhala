import { describe, expect, it } from 'vitest';
import type { TripState } from '../src/db/schema';
import { distanceM, estimateArrival, insidePolygon, placeOf, stepTrip } from '../src/tracking/geo';

const RIYADH = { lat: 24.7136, lng: 46.6753 };
const stop = { id: 's1', ...RIYADH, innerRadiusM: 1000, outerRadiusM: 2000 };
/** A point this many metres north of the stop. */
const north = (m: number) => ({ lat: RIYADH.lat + m / 111_195, lng: RIYADH.lng });
const T0 = Date.parse('2026-12-23T08:00:00Z');

/** Drives through points given in metres from the stop, 30 seconds apart. */
function drive(metres: number[], seconds = 30, accuracyM = 10) {
  let last: { lat: number; lng: number; recordedAt: Date; state: TripState } | null = null;
  const events: string[] = [], suspicious: boolean[] = [];
  metres.forEach((m, i) => {
    const ping = { ...north(m), accuracyM, recordedAt: new Date(T0 + i * seconds * 1000) };
    const r = stepTrip(last, ping, [stop]);
    events.push(...r.events.map((e) => e.type));
    suspicious.push(r.suspicious);
    last = r.moved ? { lat: ping.lat, lng: ping.lng, recordedAt: ping.recordedAt, state: r.state } : last && { ...last, state: r.state };
  });
  return { events, suspicious, last: last as { lat: number; state: TripState } | null };
}

describe('distance and fences', () => {
  it('measures Riyadh to Jeddah as about 849 km', () => {
    expect(distanceM(RIYADH, { lat: 21.4858, lng: 39.1925 }) / 1000).toBeCloseTo(847, -1);
    expect(distanceM(RIYADH, RIYADH)).toBe(0);
  });
  it('knows inner, outer and outside', () => {
    expect([0, 990, 1010, 1990, 2010].map((m) => placeOf(north(m), stop))).toEqual(['inner', 'inner', 'outer', 'outer', 'outside']);
  });
  it('uses a drawn shape in place of the inner circle', () => {
    const polygon = [{ lat: 24.70, lng: 46.66 }, { lat: 24.70, lng: 46.67 }, { lat: 24.71, lng: 46.67 }, { lat: 24.71, lng: 46.66 }];
    expect(insidePolygon({ lat: 24.705, lng: 46.665 }, polygon)).toBe(true);
    expect(insidePolygon({ lat: 24.705, lng: 46.675 }, polygon)).toBe(false);
    expect(placeOf(RIYADH, { ...stop, polygon })).toBe('outer'); // the centre is outside the shape
  });
});

describe('arrival estimate', () => {
  it('is about 14 hours for Riyadh to Jeddah and zero at the door', () => {
    const e = estimateArrival({ ...RIYADH, recordedAt: new Date(T0) }, { lat: 21.4858, lng: 39.1925 });
    expect(e.km).toBeGreaterThan(1000); expect(e.km).toBeLessThan(1080); // 950 km by the shortest road, about 1,050 by the usual one
    expect((e.at.getTime() - T0) / 3_600_000).toBeCloseTo(14.3, 0);
    expect(estimateArrival({ ...RIYADH, recordedAt: new Date(T0) }, RIYADH)).toEqual({ km: 0, at: new Date(T0) });
  });
});

describe('one trip, point by point', () => {
  it('gives the four events in order, each once', () => {
    expect(drive([3000, 1800, 1500, 800, 200, 100, 1500, 1700, 2500, 4000]).events).toEqual(['approaching', 'arrived', 'departing', 'left']);
  });
  it('does not repeat events when a parked truck moves a little on the fence line', () => {
    expect(drive([3000, 1500, 995, 1005, 998, 1010, 1040, 990]).events).toEqual(['approaching', 'arrived']);
  });
  it('sees an arrival even when the outer ring was skipped between two points', () => {
    expect(drive([2600, 500], 60).events).toEqual(['arrived']);
    expect(drive([500, 2600], 60).events).toEqual(['arrived', 'left']);
  });
  it('ignores an impossible jump and continues from the real place', () => {
    const r = drive([5000, 4800, 400_000, 4600, 4400]);
    expect(r.suspicious).toEqual([false, false, true, false, false]);
    expect(r.last!.lat).toBeCloseTo(north(4400).lat, 6);
  });
  it('accepts a new place after three points that agree, so one bad first point cannot block a trip', () => {
    const r = drive([400_000, 3000, 2900, 2800, 2700]);
    expect(r.suspicious).toEqual([false, true, true, false, false]);
    expect(r.last!.lat).toBeCloseTo(north(2700).lat, 6);
  });
  it('makes no fence events from a very inaccurate point', () => {
    expect(drive([3000, 500], 30, 800).events).toEqual([]);
  });
  it('never moves the truck back when an old point arrives late', () => {
    const last = { ...north(100), recordedAt: new Date(T0), state: { fences: { s1: 'inner' as const }, suspicious: 0 } };
    const r = stepTrip(last, { ...north(9000), recordedAt: new Date(T0 - 60_000) }, [stop]);
    expect(r).toMatchObject({ moved: false, events: [], suspicious: false, state: last.state });
  });
});
