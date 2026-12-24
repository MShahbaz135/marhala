import type { FencePlace, LatLng, TripState } from '../db/schema';

export type Fence = LatLng & { innerRadiusM: number; outerRadiusM: number; polygon?: LatLng[] | null };
export type Ping = LatLng & { recordedAt: Date; accuracyM?: number | null };
export type FenceEvent = 'approaching' | 'arrived' | 'departing' | 'left';

const R = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;
export function distanceM(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function insidePolygon(p: LatLng, polygon: LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!, b = polygon[j]!;
    if (a.lat > p.lat !== b.lat > p.lat && p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}
/** A polygon, when drawn, replaces the inner circle. The outer circle always stays. `margin` widens the fence for a truck already in it. */
export function placeOf(p: LatLng, f: Fence, margin = 0): FencePlace {
  const d = distanceM(p, f);
  const inner = f.polygon?.length ? insidePolygon(p, f.polygon) || (margin > 0 && f.polygon.some((c) => distanceM(p, c) < margin)) : d <= f.innerRadiusM + margin;
  return inner ? 'inner' : d <= f.outerRadiusM + margin ? 'outer' : 'outside';
}

const rank: Record<FencePlace, number> = { outside: 0, outer: 1, inner: 2 };
const LEAVE_MARGIN_M = 60; // GPS moves a little even when the truck stands still
const MAX_KMH = 200;
const POOR_ACCURACY_M = 150;

/**
 * One GPS point against one trip. A pure function: same input, same answer, no database.
 * Returns the new state, the events to save and whether the point looks impossible.
 */
export function stepTrip(
  last: (LatLng & { recordedAt: Date; state: TripState }) | null, ping: Ping, stops: (Fence & { id: string })[],
): { state: TripState; events: { stopId: string; type: FenceEvent }[]; suspicious: boolean; moved: boolean } {
  const state: TripState = last ? structuredClone(last.state) : { fences: {}, suspicious: 0 };
  // A late point (the phone was offline) goes into the history but never moves the truck backwards.
  if (last && ping.recordedAt <= last.recordedAt) return { state, events: [], suspicious: false, moved: false };

  if (last && kmh(last, last.recordedAt.getTime(), ping) > MAX_KMH) {
    const follows = state.suspect && kmh(state.suspect, state.suspect.at, ping) <= MAX_KMH;
    state.suspicious = follows ? state.suspicious + 1 : 1;
    state.suspect = { lat: ping.lat, lng: ping.lng, at: ping.recordedAt.getTime() };
    // Three points that agree with each other mean that the old position was the wrong one.
    if (state.suspicious < 3) return { state, events: [], suspicious: true, moved: false };
  }
  state.suspicious = 0;
  delete state.suspect;

  const events: { stopId: string; type: FenceEvent }[] = [];
  if ((ping.accuracyM ?? 0) <= POOR_ACCURACY_M) {
    for (const stop of stops) {
      const before = state.fences[stop.id] ?? 'outside';
      let now = placeOf(ping, stop);
      if (rank[now] < rank[before]) { const relaxed = placeOf(ping, stop, LEAVE_MARGIN_M); if (rank[relaxed] > rank[now]) now = relaxed; }
      if (now === before) continue;
      state.fences[stop.id] = now;
      events.push({ stopId: stop.id, type: now === 'inner' ? 'arrived' : now === 'outside' ? 'left' : before === 'outside' ? 'approaching' : 'departing' });
    }
  }
  return { state, events, suspicious: false, moved: true };
}
function kmh(from: LatLng, fromMs: number, to: Ping): number {
  const hours = (to.recordedAt.getTime() - fromMs) / 3_600_000;
  const metres = distanceM(from, to);
  return metres < 500 ? 0 : metres / 1000 / Math.max(hours, 1 / 3600);
}

const ROAD_FACTOR = 1.22; // roads are longer than a straight line
const AVERAGE_KMH = 72; // long trips in Saudi Arabia, with short stops
/** A simple estimate, not a route calculation, so the live map costs nothing. */
export function estimateArrival(position: LatLng & { recordedAt: Date }, stop: LatLng): { km: number; at: Date } {
  const km = (distanceM(position, stop) / 1000) * ROAD_FACTOR;
  return { km: Math.round(km), at: new Date(position.recordedAt.getTime() + (km / AVERAGE_KMH) * 3_600_000) };
}
