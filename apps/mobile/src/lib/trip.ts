import type { Order } from './api';

export type Stop = Order['stops'][number];
export type Pack = Order['packages'][number];
export type Place = { lat: number; lng: number };
export type Stage = 'pickup' | 'delivery';
export type Reason = { code: string; stage: 'pickup' | 'delivery' | 'stop'; nameEn: string; nameAr: string; resultStatus: string; requiresPhoto: boolean; requiresNote: boolean; goesBack: boolean; isFinal: boolean };

const R = 6_371_008.8, rad = (d: number) => (d * Math.PI) / 180;
export function metresBetween(a: Place, b: Place): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
function insidePolygon(p: Place, polygon: Place[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) { const a = polygon[i]!, b = polygon[j]!; if (a.lat > p.lat !== b.lat > p.lat && p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside; }
  return inside;
}
/** The same rule as the server: scanning and finishing are possible inside the inner fence. */
export const isAt = (p: Place, s: Pick<Stop, 'lat' | 'lng' | 'innerRadiusM' | 'polygon'>) => s.polygon?.length ? insidePolygon(p, s.polygon) : metresBetween(p, s) <= s.innerRadiusM;
export const isNear = (p: Place, s: Pick<Stop, 'lat' | 'lng' | 'outerRadiusM'>) => metresBetween(p, s) <= s.outerRadiusM;

/** The stops that are still open, in the order to drive: a stop that failed once comes after the others. */
export const openStops = (o: Order) => o.stops.filter((s) => s.status === 'pending').sort((a, b) => a.failedAttempts - b.failedAttempts || a.seq - b.seq);
export const packsAt = (o: Order, s: Stop) => o.packages.filter((p) => s.kind === 'pickup' ? p.pickupStopId === s.id : p.deliveryStopId === s.id && p.pickupStatus !== 'not_loaded');
export const isDone = (p: Pack, stage: Stage) => (stage === 'pickup' ? p.pickupStatus : p.deliveryStatus) !== 'pending';
export const packsLeft = (o: Order, s: Stop) => packsAt(o, s).filter((p) => !isDone(p, s.kind));
/** The barcode may be the first order's label when the goods are on their way back. */
export const findPack = (o: Order, code: string) => { const c = code.trim().toUpperCase(); return o.packages.find((p) => p.code === c || p.printedCode === c); };

/** A delivery is possible only after its goods were loaded. */
export const isReady = (o: Order, s: Stop) => s.kind === 'pickup' || o.packages.every((p) => p.deliveryStopId !== s.id || p.pickupStatus !== 'pending');
/** One thing to do now. The driver's screen shows exactly this. */
export type Step = { do: 'drive' | 'scan' | 'finish'; stop: Stop; left: number; total: number } | { do: 'none' };
/** The stop he chose himself comes first, then the stop where he stands, then the order of the booking. A stop that failed waits until the others are done. */
export function nextStep(o: Order, here: Place | null, chosen?: string | null): Step {
  const open = openStops(o).filter((s) => isReady(o, s)); if (!open.length) return { do: 'none' };
  const stop = open.find((s) => s.id === chosen) ?? (here && open.find((s) => isAt(here, s) && s.failedAttempts === open[0]!.failedAttempts)) ?? open[0]!, left = packsLeft(o, stop).length, total = packsAt(o, stop).length;
  // Without a position, work that has already begun at a stop goes on.
  const there = here ? isAt(here, stop) : left < total;
  return { do: !there ? 'drive' : left ? 'scan' : 'finish', stop, left, total };
}

// ----- the trip as it is on this phone: the last answer of the server plus everything that still waits to be sent -----
export type Local =
  | { do: 'scan'; orderId: string; code: string; stage: Stage; reasonCode?: string }
  | { do: 'complete'; stopId: string; receivedBy?: string; at: string }
  | { do: 'fail'; stopId: string; reasonCode: string; at: string };
export function withLocal(order: Order, list: Local[], reasons: Reason[], maxAttempts = 2): Order {
  const o: Order = { ...order, stops: order.stops.map((s) => ({ ...s })), packages: order.packages.map((p) => ({ ...p })) }, reason = (code: string) => reasons.find((r) => r.code === code);
  for (const x of list) {
    if (x.do === 'scan') {
      if (x.orderId !== o.id) continue;
      const p = findPack(o, x.code); if (!p) continue;
      const result = x.reasonCode ? reason(x.reasonCode)?.resultStatus : undefined;
      if (x.stage === 'pickup') { p.pickupStatus = x.reasonCode ? 'not_loaded' : 'loaded'; p.pickupReason = x.reasonCode ?? null; } else { p.deliveryStatus = (x.reasonCode ? result ?? 'refused' : 'delivered') as Pack['deliveryStatus']; p.deliveryReason = x.reasonCode ?? null; }
      if (o.status === 'driver_accepted') o.status = 'loading';
      continue;
    }
    const s = o.stops.find((q) => q.id === x.stopId); if (!s || s.status !== 'pending') continue;
    if (x.do === 'complete') {
      s.status = 'completed'; s.completedAt = x.at; s.receivedBy = x.receivedBy ?? null;
      if (s.kind === 'pickup') { o.status = 'in_transit'; for (const d of o.stops) if (d.kind === 'delivery' && d.status === 'pending' && o.packages.filter((p) => p.deliveryStopId === d.id).every((p) => p.pickupStatus === 'not_loaded')) d.status = 'skipped'; }
    } else {
      s.failedAttempts++;
      if (o.kind === 'delivery' && (reason(x.reasonCode)?.isFinal || s.failedAttempts >= maxAttempts)) { s.status = 'failed'; s.completedAt = x.at; for (const p of o.packages) if (p.deliveryStopId === s.id && p.pickupStatus === 'loaded') { p.deliveryStatus = 'undelivered'; p.deliveryReason = x.reasonCode; } }
    }
  }
  return o;
}
