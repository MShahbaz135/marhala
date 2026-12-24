import type { Store } from './outbox';
import { metresBetween } from './trip';

export type Ping = { lat: number; lng: number; speedKmh?: number; heading?: number; accuracyM?: number; recordedAt: string };
export type Point = { latitude: number; longitude: number; speed: number | null; heading: number | null; accuracy: number | null; timestamp: number };
const MOVING_MS = 30_000, STANDING_MS = 120_000, MOVED_M = 60, MAX = 20_000;

/** A point every 30 seconds while the truck moves, and every 2 minutes while it stands. That is enough for the map and saves the battery. */
export function wanted(last: Ping | null, p: Point): boolean {
  if (!last) return true;
  const ms = p.timestamp - Date.parse(last.recordedAt);
  if (ms <= 0) return false;
  const moved = metresBetween(last, { lat: p.latitude, lng: p.longitude }) > Math.max(MOVED_M, p.accuracy ?? 0);
  return ms >= (moved ? MOVING_MS : STANDING_MS) - 1500;
}
export const toPing = (p: Point): Ping => ({
  lat: p.latitude, lng: p.longitude, recordedAt: new Date(p.timestamp).toISOString(), ...(p.accuracy !== null && p.accuracy >= 0 && { accuracyM: Math.round(p.accuracy) }),
  ...(p.speed !== null && p.speed >= 0 && { speedKmh: Math.min(400, Math.round(p.speed * 3.6)) }), ...(p.heading !== null && p.heading >= 0 && { heading: Math.round(p.heading) % 360 }),
});
type Saved = { orderId: string; ping: Ping };
/** Points wait on the phone until they are sent. After a week without a connection the oldest ones are dropped. */
export class PingBox {
  constructor(private store: Store, private send: (orderId: string, pings: Ping[]) => Promise<unknown>) {}
  private read = () => this.store.get<Saved[]>('pings') ?? [];
  get waiting() { return this.read().length; }
  add(orderId: string, points: Point[]) {
    let last = this.store.get<Ping>('last-ping');
    const fresh: Saved[] = [];
    for (const p of points) if (wanted(last, p)) { last = toPing(p); fresh.push({ orderId, ping: last }); }
    if (!fresh.length) return;
    this.store.set('pings', [...this.read(), ...fresh].slice(-MAX)); this.store.set('last-ping', last);
  }
  private busy: Promise<void> | null = null;
  flush(): Promise<void> { this.busy ??= this.run().finally(() => { this.busy = null; }); return this.busy; }
  private async run() {
    for (;;) {
      const list = this.read(), orderId = list[0]?.orderId; if (!orderId) return;
      const part: Saved[] = []; for (const s of list) { if (s.orderId !== orderId || part.length === 300) break; part.push(s); }
      try { await this.send(orderId, part.map((s) => s.ping)); } catch (e) { const x = e as { temporary?: boolean; status?: number }; if (x.temporary || x.status === 401 || x.status === undefined) return; /* a real "no", for example an order that is gone: these points are of no use */ }
      this.store.set('pings', this.read().slice(part.length)); // points that came in while sending stay
    }
  }
}
