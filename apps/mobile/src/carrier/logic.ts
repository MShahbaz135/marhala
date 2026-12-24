import type { EventName } from '@freight/brand';
import type { Answer } from '@/lib/api';

/* The rules of carrier mode that need no screen, so they can be tested. */
export type Live = Answer<'/tracking/live'>['items'][number];
export type OrderStatus = Live['status'];
export const isCarrier = (role: string) => role === 'carrier_admin' || role === 'carrier_member';
/** The stop the truck is at or drives to, and when it gets there (or gets to the next one, when it stands at a stop). */
export function heading(t: Pick<Live, 'stops' | 'event'>) {
  const stop = t.stops.find((s) => s.id === t.event.stopId) ?? t.stops.find((s) => s.status === 'pending');
  const eta = stop?.eta ?? t.stops.filter((s) => s.status === 'pending' && s.eta).map((s) => s.eta!).sort()[0] ?? null;
  return { stop, eta };
}
/** After 10 minutes without a point the truck's marker is dashed. */
export const isOld = (recordedAt: string, now = Date.now()) => now - Date.parse(recordedAt) > 10 * 60_000;
export function ago(recordedAt: string, now = Date.now()) {
  const min = Math.max(0, Math.floor((now - Date.parse(recordedAt)) / 60_000));
  return min < 1 ? { key: 'now' as const, n: 0 } : min < 60 ? { key: 'ago_min' as const, n: min } : { key: 'ago_hour' as const, n: Math.floor(min / 60) };
}
export const toneOfStatus = (s: OrderStatus): EventName => s === 'created' || s === 'assigned' ? 'waiting' : s === 'driver_accepted' ? 'to_pickup' : s === 'loading' || s === 'in_transit' ? s : s === 'cancelled' || s === 'not_delivered' ? 'cancelled' : 'finished';
export const canAssign = (o: { status: string; kind: string }) => o.kind === 'delivery' && ['created', 'assigned', 'driver_accepted'].includes(o.status);
export const fitting = <V extends { type: string; capacityKg: number }>(list: V[], o: { vehicleType: string; weightKg: number }) => list.filter((v) => v.type === o.vehicleType && v.capacityKg >= o.weightKg);

// ----- the camera of the map: (x, y) of the map is in the middle of the view, z is screen points per map unit -----
export type Cam = { x: number; y: number; z: number };
/** What the fingers did since the last drawing: the picture is moved and scaled about its middle until it is drawn again. */
export type Held = { tx: number; ty: number; s: number };
export const STILL: Held = { tx: 0, ty: 0, s: 1 };
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
export type Zoom = { min: number; max: number };
export const zoomBy = (cam: Cam, k: number, zoom: Zoom): Cam => ({ ...cam, z: clamp(cam.z * k, zoom.min, zoom.max) });
export const panned = (held: Held, dx: number, dy: number): Held => ({ ...held, tx: held.tx + dx, ty: held.ty + dy });
/** Two fingers: the place between them stays under them. `fx` and `fy` are measured from the middle of the view. */
export function pinched(held: Held, k: number, fx: number, fy: number, cam: Cam, zoom: Zoom): Held {
  const by = clamp(cam.z * held.s * k, zoom.min, zoom.max) / (cam.z * held.s);
  return { s: held.s * by, tx: fx - by * (fx - held.tx), ty: fy - by * (fy - held.ty) };
}
/** The camera that shows what the held picture shows. It cannot leave the country. */
export function settled(cam: Cam, held: Held, bounds: [number, number][]): Cam {
  const [[left, top], [right, bottom]] = bounds as [[number, number], [number, number]], z = cam.z * held.s;
  return { x: clamp(cam.x - held.tx / z, left, right), y: clamp(cam.y - held.ty / z, top, bottom), z };
}
