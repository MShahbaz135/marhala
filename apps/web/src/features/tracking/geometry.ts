import { project, routeBetween, type XY } from '@freight/map-data';
import type { Item } from '@/lib/api';

export type Trip = Item<'/tracking/live'>;
export type Stop = Trip['stops'][number];

// ----- the road of one trip -----
export type Route = { stops: Stop[]; line: XY[]; cum: number[]; total: number; at: number[]; now: number };
/** The stops in driving order: what is behind the truck by time, then what is ahead. A stop that failed once comes after the others. */
export function inOrder(stops: Stop[]): Stop[] {
  const behind = stops.filter((s) => s.status !== 'pending' && s.status !== 'skipped').sort((a, b) => (a.completedAt ?? '').localeCompare(b.completedAt ?? '') || a.seq - b.seq);
  return [...behind, ...stops.filter((s) => s.status === 'pending').sort((a, b) => a.failedAttempts - b.failedAttempts || a.seq - b.seq)];
}
export function routeOf(trip: Trip, cityName: (id: number) => string): Route {
  const stops = inOrder(trip.stops), line: XY[] = [project(stops[0]!.lat, stops[0]!.lng)], marks = [0];
  for (let n = 1; n < stops.length; n++) {
    const a = stops[n - 1]!, b = stops[n]!, end = project(b.lat, b.lng), road = a.cityId === b.cityId ? null : routeBetween(cityName(a.cityId), cityName(b.cityId));
    if (road) line.push(...road.slice(3, -3).map(([lat, lng]) => project(lat, lng)));
    line.push(end); marks.push(line.length - 1);
  }
  const cum = [0]; for (let j = 1; j < line.length; j++) cum.push(cum[j - 1]! + Math.hypot(line[j]![0] - line[j - 1]![0], line[j]![1] - line[j - 1]![1]));
  const found = stops.findIndex((s) => s.id === trip.event.stopId);
  return { stops, line, cum, total: cum.at(-1) || 1, at: marks.map((m) => cum[m]!), now: found < 0 ? stops.length - 1 : found };
}
/** How far along the line the nearest place to this point is, between two distances. */
export function locate(r: Route, [x, y]: XY, from: number, to: number): number {
  let best = Infinity, d = from;
  for (let i = 1; i < r.line.length; i++) {
    if (r.cum[i]! < from || r.cum[i - 1]! > to) continue;
    const [ax, ay] = r.line[i - 1]!, [bx, by] = r.line[i]!, len = r.cum[i]! - r.cum[i - 1]!, t = len ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (len * len))) : 0;
    const off = Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y);
    if (off < best) { best = off; d = r.cum[i - 1]! + len * t; }
  }
  return Math.min(to, Math.max(from, d));
}
export function pointAt(r: Route, d: number): { x: number; y: number; i: number } {
  let lo = 1, hi = r.cum.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (r.cum[m]! < d) lo = m + 1; else hi = m; }
  const a = r.line[lo - 1]!, b = r.line[lo] ?? a, f = r.cum[lo]! - r.cum[lo - 1]! ? (d - r.cum[lo - 1]!) / (r.cum[lo]! - r.cum[lo - 1]!) : 0;
  return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, i: lo };
}
const xy = (x: number, y: number) => `${x.toFixed(2)} ${y.toFixed(2)}`;
/** A part of the line as an SVG path. */
export function part(r: Route, from: number, to: number): string {
  if (to - from < 0.01) return '';
  const a = pointAt(r, from), b = pointAt(r, to);
  let d = `M${xy(a.x, a.y)}`; for (let j = a.i; j < b.i; j++) d += `L${xy(...r.line[j]!)}`;
  return `${d}L${xy(b.x, b.y)}`;
}
export const draw = (points: XY[]) => points.length > 1 ? `M${points.map((p) => xy(...p)).join('L')}` : '';
/** Where the truck is on the rail of stops: 1.5 is half way between the second and the third stop. */
export function railOf(r: Route, standing: boolean, d: number, stop = r.now): number {
  if (standing || !stop) return stop;
  const a = r.at[stop - 1]!, b = r.at[stop]!;
  return stop - 1 + (b > a ? Math.min(1, Math.max(0, (d - a) / (b - a))) : 0);
}
export const isStanding = (type: Trip['event']['type']) => type === 'loading' || type === 'unloading';

// ----- estimates between two answers of the server: the same rule as apps/api/src/tracking/geo.ts -----
const R = 6371, RAD = Math.PI / 180;
export const kmBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => 2 * R * Math.asin(Math.sqrt(Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2));
export function withNewPosition(t: Trip, p: NonNullable<Trip['position']>): Trip {
  const old = t.stops.find((s) => s.id === t.event.stopId);
  if (!old?.eta || isStanding(t.event.type)) return { ...t, position: p };
  const km = kmBetween(p, old) * 1.22, eta = Date.parse(p.recordedAt) + (km / 72) * 3_600_000, shift = eta - Date.parse(old.eta), less = km - (old.km ?? km);
  return { ...t, position: p, stops: t.stops.map((s) => s.eta && s.status === 'pending' ? { ...s, eta: new Date(Date.parse(s.eta) + shift).toISOString(), km: Math.max(0, Math.round((s.km ?? 0) + less)) } : s) };
}

// ----- motion -----
export const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A spring without overshoot. It can be aimed somewhere else at any moment and never jumps. */
export class Spring {
  to: number; private d = 0;
  constructor(public v: number, private speed = 6) { this.to = v; }
  step(dt: number) { if (calm()) return this.jump(this.to); const w = this.speed, x = this.v - this.to, e = Math.exp(-w * dt), c = this.d + w * x; this.v = this.to + (x + c * dt) * e; this.d = (this.d - w * c * dt) * e; return this.v; }
  jump(v: number) { this.v = this.to = v; this.d = 0; return v; }
}
const plain = (s: string) => s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064b-\u0652]/g, '').replace(/[\s-]/g, '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
/** Finds "الاحساء" for "الأحساء" and "RSA4172" for "RSA 4172". */
export const matches = (t: Trip, query: string, cityNames: (id: number) => string[]) => { const q = plain(query); return !q || [t.number, t.parentNumber ?? '', t.plate, t.driverName, t.goodsDescription, ...t.stops.flatMap((s) => [s.name, ...cityNames(s.cityId)])].some((v) => plain(v).includes(q)); };
