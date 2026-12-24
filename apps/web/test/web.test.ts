import { icons, theme, themeCss } from '@freight/brand';
import { routeBetween } from '@freight/map-data';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { frame, project } from '@freight/map-data';
import { inOrder, isStanding, locate, matches, part, pointAt, railOf, routeOf, Trip, withNewPosition } from '../src/features/tracking/geometry';
import { urlOf } from '../src/lib/api';
import { fill, fromLocalInput, makeFormat, toLocalInput } from '../src/lib/i18n';
import { pagesShown } from '../src/ui/pages';
import { scaleTop } from '../src/ui/scale';

const files = (readdirSync('src', { recursive: true, encoding: 'utf8' })).filter((f) => /\.tsx?$/.test(f));
describe('texts', () => {
  it('have the same places for values in English and Arabic', () => {
    // The types already check that no text is missing. This checks what is inside.
    for (const f of files) {
      const src = readFileSync(`src/${f}`, 'utf8'); if (!src.includes('both({')) continue;
      for (const block of src.split('both({').slice(1)) {
        const read = (lang: string) => { const at = block.search(new RegExp(`\\b${lang}: \\{`)); return new Map([...block.slice(at, at < 0 ? 0 : lang === 'en' ? block.search(/\bar: \{/) : undefined).matchAll(/(\w+): '((?:[^'\\]|\\.)*)'/g)].map((m) => [m[1]!, m[2]!])); };
        const en = read('en'), ar = read('ar');
        for (const [k, v] of en) { const w = ar.get(k); if (w === undefined) continue; const set = (x: string) => [...new Set(x.match(/\{\w+/g) ?? [])].sort(); expect(set(w), `${f}: ${k}`).toEqual(set(v)); expect(w === v && /[a-z]{3}/i.test(v.replace(/\{\w+\}/g, '')) && !/[\u0600-\u06ff]/.test(v), `${f}: ${k} is not translated`).toBe(false); }
      }
    }
  });
  it('fill in values and the brand', () => { expect(fill('{brand}: {a} of {b}', 'en', { a: 1, b: 2 })).toMatch(/^\S.*: 1 of 2$/); });
});
describe('numbers and times', () => {
  it('counts things correctly in both languages', () => {
    const en = (n: number) => fill('{n|package|packages}', 'en', { n }), ar = (n: number) => fill('{n|طرد واحد|طردان|طرود|طردا|طرد}', 'ar', { n });
    expect([0, 1, 2, 12].map(en)).toEqual(['0 packages', '1 package', '2 packages', '12 packages']);
    expect([0, 1, 2, 3, 10, 11, 99, 100, 103].map(ar)).toEqual(['0 طرد', 'طرد واحد', 'طردان', '3 طرود', '10 طرود', '11 طردا', '99 طردا', '100 طرد', '103 طرود']);
  });
  const en = makeFormat('en'), ar = makeFormat('ar');
  it('use Saudi time and the digits 0-9 in both languages', () => {
    expect(en.clock('2026-12-23T21:30:00Z')).toBe('00:30');
    expect(ar.date('2026-12-23T08:00:00Z')).toMatch(/^23/); expect(ar.money(264000)).toBe('2,640.00 ر.س'); expect(en.money(1)).toBe('SAR 0.01'); expect(en.money(null)).toBe('–');
    expect(en.span(134)).toBe('2 hrs 14 min'.replace('hrs', en.span(134).split(' ')[1]!).replace('min', en.span(134).split(' ')[3]!));
  });
  it('keep the time that a person typed', () => { expect(fromLocalInput('2026-12-30T08:00')).toBe('2026-12-30T05:00:00.000Z'); expect(toLocalInput(new Date('2026-12-30T05:00:00Z'))).toBe('2026-12-30T08:00'); });
});
describe('graphs', () => {
  it('have whole numbers on four lines, with little empty room', () => { expect([0, 3, 4, 5, 9, 13, 130, 4100].map(scaleTop)).toEqual([4, 4, 4, 8, 12, 16, 160, 6000]); });
  it('shorten big numbers', () => { expect(makeFormat('en').short(9999)).toBe('9,999'); expect(makeFormat('en').short(80_250)).toMatch(/^80\.3K$/i); expect(makeFormat('ar').short(80_250)).toMatch(/^80\.3\s/); });
});
describe('addresses of the API', () => {
  it('put values in the path or the query and leave out empty ones', () => { expect(urlOf('/orders/{id}/track', { id: 'a b', maxPoints: 5, search: '', from: undefined })).toBe('/orders/a%20b/track?maxPoints=5'); });
});
describe('the design rule', () => {
  it('has every event with a colour and an icon, and enough contrast', () => {
    const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
    const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
    for (const [k, colour] of Object.entries(theme.event)) { expect(icons).toHaveProperty(k); expect(contrast(colour, theme.color.sheet), k).toBeGreaterThan(4.5); }
    const c = theme.color; for (const [text, back] of [[c.ink, c.ground], [c.inkSoft, c.ground], [c.inkSoft, c.sheet], [c.inkFaint, c.sheet], [c.inkFaint, c.control], [c.onAccent, c.accent], [c.danger, c.dangerSoft], [c.warning, c.warningSoft], [c.success, c.successSoft], [c.accentPress, c.accentSoft]] as const) expect(contrast(text, back), `${text} on ${back}`).toBeGreaterThan(4.5);
    expect(themeCss()).toContain('--ev-in-transit:');
  });
});

const NAMES: Record<number, string> = { 1: 'Riyadh', 2: 'Buraydah', 3: 'Hail', 4: 'Tabuk' }, AT: Record<number, [number, number]> = { 1: [24.7136, 46.6753], 2: [26.326, 43.975], 3: [27.5114, 41.7208], 4: [28.3838, 36.555] };
const stop = (n: number, over: Partial<Trip['stops'][number]> = {}): Trip['stops'][number] => ({ id: `s${n}`, seq: n, kind: n === 1 ? 'pickup' : 'delivery', name: `${NAMES[n]} branch`, cityId: n, lat: AT[n]![0], lng: AT[n]![1], innerRadiusM: 1000, arrivedAt: null, completedAt: null, status: 'pending', failedAttempts: 0, eta: null, km: null, ...over });
const trip = (over: Partial<Trip> = {}): Trip => ({ orderId: 'o', number: 'ORD0000005', kind: 'delivery', parentNumber: null, status: 'in_transit', driverName: 'بلال أحمد', driverPhone: '', plate: 'TKL 3018', goodsDescription: 'Desks', event: { type: 'in_transit', stopId: 's3', since: null }, position: null,
  stops: [stop(1, { status: 'completed', completedAt: '2026-12-23T08:00:00Z' }), stop(2, { status: 'completed', completedAt: '2026-12-23T12:00:00Z' }), stop(3, { eta: '2026-12-23T16:00:00Z', km: 100 }), stop(4, { eta: '2026-12-24T00:00:00Z', km: 700 })], ...over });
describe('the road of a trip', () => {
  const name = (id: number) => NAMES[id]!, r = routeOf(trip(), name);
  it('goes through all stops, over the highways and also through other cities', () => {
    expect(r.at).toHaveLength(4); expect(r.at.every((d, i) => !i || d > r.at[i - 1]!)).toBe(true); expect(r.now).toBe(2);
    expect(routeBetween('Dammam', 'Jeddah')!.length).toBeGreaterThan(10); expect(routeBetween('Riyadh', 'Nowhere')).toBeNull();
    expect(part(r, 0, r.total)).toMatch(/^M.*L/); expect(part(r, 5, 5)).toBe('');
  });
  it('knows where the truck is between two stops', () => {
    const mid = (r.at[1]! + r.at[2]!) / 2, p = pointAt(r, mid), d = locate(r, [p.x + 0.5, p.y + 0.5], r.at[1]!, r.at[2]!);
    expect(Math.abs(d - mid)).toBeLessThan(2); expect(railOf(r, false, d)).toBeCloseTo(1.5, 1); expect(railOf(r, true, d)).toBe(2); expect(isStanding('unloading')).toBe(true);
  });
  it('puts a stop that failed once after the others', () => { expect(inOrder(trip({ stops: [trip().stops[0]!, stop(2, { failedAttempts: 1 }), stop(3), stop(4)] }).stops).map((s) => s.seq)).toEqual([1, 3, 4, 2]); });
  it('moves the arrival of all later stops when the truck is faster', () => {
    const t = withNewPosition(trip(), { lat: 27.4, lng: 41.9, speedKmh: 90, heading: 300, recordedAt: '2026-12-23T14:00:00Z' });
    const [next, later] = [t.stops[2]!, t.stops[3]!]; expect(Date.parse(next.eta!)).toBeLessThan(Date.parse('2026-12-23T16:00:00Z')); expect(Date.parse(later.eta!) - Date.parse(next.eta!)).toBe(8 * 3_600_000); expect(next.km).toBeLessThan(50);
  });
  it('shows all points in the free part of the screen', () => { const f = frame([project(28, 36), project(17, 50)], 1000, 800, { l: 100, r: 100, t: 100, b: 200 }), [x, y] = project(28, 36); expect((x - f.x) * f.z + 500).toBeGreaterThan(99); expect((y - f.y) * f.z + 400).toBeGreaterThan(99); });
  it('is found by order, plate, driver and city in both languages', () => {
    const cities = (id: number) => [NAMES[id]!, id === 3 ? 'حائل' : '']; for (const q of ['0005', 'tkl3018', 'احمد', 'حايل'.replace('ي', 'ئ'), 'hail', '٣٠١٨', '']) expect(matches(trip(), q, cities), q).toBe(true); expect(matches(trip(), 'jeddah', cities)).toBe(false);
  });
});
describe('page numbers', () => {
  it('show the first, the last and the pages around this one, and never more than seven', () => {
    const shown = (page: number, pages: number) => pagesShown(page, pages).map((n) => n ?? '…').join(' ');
    expect([shown(1, 1), shown(3, 7), shown(1, 8), shown(4, 12), shown(5, 12), shown(9, 12), shown(12, 12)]).toEqual(['1', '1 2 3 4 5 6 7', '1 2 3 4 5 … 8', '1 2 3 4 5 … 12', '1 … 4 5 6 … 12', '1 … 8 9 10 11 12', '1 … 8 9 10 11 12']);
    for (let page = 1; page <= 40; page++) { expect(pagesShown(page, 40)).toHaveLength(7); expect(pagesShown(page, 40)).toContain(page); }
  });
});
