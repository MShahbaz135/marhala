import type { FencePlace } from '../db/schema';
import type { OrderStatus } from './steps';

/** What the truck is doing now. The apps show this one word instead of a status, and never "late" or "no signal". */
export const CURRENT_EVENTS = ['waiting', 'to_pickup', 'loading', 'in_transit', 'arriving', 'unloading', 'finished', 'cancelled'] as const;
export type CurrentEvent = (typeof CURRENT_EVENTS)[number];
export type EventStop = { id: string; seq: number; kind: 'pickup' | 'delivery'; status: string; failedAttempts: number; arrivedAt: Date | null; completedAt: Date | null };

/** The order in which the open stops will be visited: a stop that failed once is tried again after the others. */
export const openStops = <S extends EventStop>(stops: S[]) => stops.filter((s) => s.status === 'pending').sort((a, b) => a.failedAttempts - b.failedAttempts || a.seq - b.seq);

export function currentEvent(o: { status: OrderStatus; acceptedAt: Date | null; completedAt: Date | null }, stops: EventStop[], fences: Record<string, FencePlace> = {}): { type: CurrentEvent; stopId: string | null; since: Date | null } {
  if (o.status === 'cancelled') return { type: 'cancelled', stopId: null, since: o.completedAt };
  if (o.status === 'created' || o.status === 'assigned') return { type: 'waiting', stopId: null, since: null };
  const open = openStops(stops);
  if (o.completedAt || !open.length) return { type: 'finished', stopId: null, since: o.completedAt };
  // The truck may stand at a stop that is not the next one. What is true on the road wins.
  const here = open.find((s) => s.arrivedAt && fences[s.id] !== 'outside' && fences[s.id] !== 'outer');
  if (here) return { type: here.kind === 'pickup' ? 'loading' : 'unloading', stopId: here.id, since: here.arrivedAt };
  const near = open.find((s) => fences[s.id] === 'outer') ?? open[0]!;
  const left = stops.map((s) => s.completedAt).filter((x): x is Date => !!x).sort((a, b) => b.getTime() - a.getTime())[0] ?? o.acceptedAt;
  return { type: near.kind === 'pickup' ? 'to_pickup' : fences[near.id] === 'outer' ? 'arriving' : 'in_transit', stopId: near.id, since: left };
}
