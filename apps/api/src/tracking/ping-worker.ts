import { Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { inArray, sql } from 'drizzle-orm';
import { config } from '../config';
import { Db } from '../db';
import { orderStops } from '../db/schema';
import type { TripState } from '../db/schema';
import { orderNo } from '../common/numbers';
import { Messenger } from '../notifications/messenger';
import { stepTrip } from './geo';
import { LiveMessage, publish } from './live-message';

export const STREAM = 'pings';
export const FAILED = 'pings:failed';
export const GROUP = 'gps';
export type RawPing = { lat: number; lng: number; speedKmh?: number; heading?: number; accuracyM?: number; recordedAt: string };
export type PingMessage = { orderId: string; pings: RawPing[] };
type Entry = [id: string, fields: string[]];
const BATCH = 500;

@Injectable()
export class PingWorker {
  private log = new Logger('GpsWorker');
  private running = false;
  private done: Promise<void> = Promise.resolve();
  constructor(private db: Db, private messenger: Messenger) {}

  async prepare() {
    await this.db.redis.xgroup('CREATE', STREAM, GROUP, '0', 'MKSTREAM').catch((e: Error) => { if (!e.message.includes('BUSYGROUP')) throw e; });
  }

  start(consumer = 'worker-1') { this.running = true; this.done = this.loop(consumer); }
  async stop() { this.running = false; await this.done; }

  private async loop(consumer: string) {
    await this.prepare();
    const reader = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
    let from = '0'; // first the points this worker took before it stopped, then new ones
    while (this.running) {
      try {
        const answer = await reader.xreadgroup('GROUP', GROUP, consumer, 'COUNT', BATCH, 'BLOCK', 500, 'STREAMS', STREAM, from) as [string, Entry[]][] | null;
        const entries = answer?.[0]?.[1] ?? [];
        if (!entries.length) { from = '>'; continue; }
        await this.handle(entries);
        if (entries.length < BATCH / 2) await sleep(config.WORKER_PAUSE_MS); // leaves room for bookings
      } catch (e) {
        this.log.error(`Database or Redis is not answering, trying again: ${(e as Error).message}`);
        from = '0';
        await sleep(1000);
      }
    }
    reader.disconnect();
  }

  /** Points are removed from the queue only after they are saved. A broken message is set aside and does not block the rest. */
  async handle(entries: Entry[]) {
    try {
      await this.save(entries.map(read));
    } catch {
      await this.db.pool.query('select 1'); // throws when the database is down: nothing is removed, all is tried again
      for (const entry of entries) {
        try { await this.save([read(entry)]); } catch (e) {
          this.log.error(`Set aside ${entry[0]}: ${(e as Error).message}`);
          await this.db.redis.xadd(FAILED, '*', 'data', entry[1][1] ?? '', 'error', (e as Error).message.slice(0, 300));
        }
      }
    }
    const ids = entries.map((e) => e[0]);
    await this.db.redis.multi().xack(STREAM, GROUP, ...ids).xdel(STREAM, ...ids).exec();
  }

  async save(messages: PingMessage[]) {
    const byOrder = new Map<string, RawPing[]>();
    for (const m of messages) byOrder.set(m.orderId, [...(byOrder.get(m.orderId) ?? []), ...m.pings]);
    const ids = [...byOrder.keys()].sort();
    const live = await this.db.tx(async (tx) => {
      for (const id of ids) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`);
      const list = sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `);
      const { rows: orders } = await tx.execute<{ id: string; number: number; shipperId: string; carrierId: string | null; email: string }>(sql`
        select o.id, o.number, o.shipper_id as "shipperId", o.carrier_id as "carrierId", c.email from orders o join companies c on c.id = o.shipper_id where o.id in (${list})`);
      const stops = await tx.select().from(orderStops).where(inArray(orderStops.orderId, ids));
      const { rows: lasts } = await tx.execute<{ order_id: string; lat: number; lng: number; recorded_at: Date; state: TripState }>(sql`select order_id, lat, lng, recorded_at, state from tracking.last_positions where order_id in (${list})`);

      const points: { order: string; p: RawPing; suspicious: boolean }[] = [];
      const out: LiveMessage[] = [];
      for (const order of orders) {
        const saved = lasts.find((l) => l.order_id === order.id);
        let last = saved ? { lat: saved.lat, lng: saved.lng, recordedAt: new Date(saved.recorded_at), state: saved.state } : null;
        const mine = stops.filter((s) => s.orderId === order.id);
        const pings = byOrder.get(order.id)!.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
        const events: LiveMessage['events'] = [];
        let newest: RawPing | undefined;
        for (const p of pings) {
          const at = new Date(p.recordedAt);
          const step = stepTrip(last, { lat: p.lat, lng: p.lng, accuracyM: p.accuracyM, recordedAt: at }, mine);
          points.push({ order: order.id, p, suspicious: step.suspicious });
          for (const e of step.events) {
            events.push({ ...e, occurredAt: at.toISOString() });
            await tx.execute(sql`insert into tracking.trip_events (order_id, stop_id, type, lat, lng, occurred_at) values (${order.id}, ${e.stopId}, ${e.type}, ${p.lat}, ${p.lng}, ${at.toISOString()}) on conflict do nothing`);
            if (e.type === 'arrived') {
              const first = await tx.execute(sql`update order_stops set arrived_at = ${at.toISOString()} where id = ${e.stopId} and arrived_at is null and status = 'pending' returning id`);
              const stop = mine.find((s) => s.id === e.stopId)!;
              if (first.rowCount && stop.kind === 'delivery') await this.messenger.send(tx, { channel: 'email', to: order.email, locale: 'en', template: 'truck_arrived', values: { order: orderNo(order.number), stop: stop.name } });
            }
          }
          if (step.moved) { last = { lat: p.lat, lng: p.lng, recordedAt: at, state: step.state }; newest = p; }
          else if (last) last = { ...last, state: step.state };
        }
        if (last) {
          await tx.execute(sql`insert into tracking.last_positions (order_id, lat, lng, speed_kmh, heading, recorded_at, state)
            values (${order.id}, ${last.lat}, ${last.lng}, ${newest?.speedKmh ?? null}, ${newest?.heading ?? null}, ${last.recordedAt.toISOString()}, ${JSON.stringify(last.state)}::jsonb)
            on conflict (order_id) do update set lat = excluded.lat, lng = excluded.lng, recorded_at = excluded.recorded_at, state = excluded.state,
              speed_kmh = case when ${!!newest} then excluded.speed_kmh else last_positions.speed_kmh end, heading = case when ${!!newest} then excluded.heading else last_positions.heading end`);
        }
        if (newest || events.length) out.push({ orderId: order.id, shipperId: order.shipperId, carrierId: order.carrierId, number: orderNo(order.number), events,
          ...(newest && { position: { lat: newest.lat, lng: newest.lng, speedKmh: newest.speedKmh ?? null, heading: newest.heading ?? null, recordedAt: newest.recordedAt } }) });
      }
      if (points.length) {
        const col = <T>(f: (x: (typeof points)[number]) => T) => points.map(f);
        await tx.execute(sql`insert into tracking.pings (order_id, recorded_at, lat, lng, speed_kmh, heading, accuracy_m, suspicious)
          select * from unnest(${sql.param(col((x) => x.order))}::uuid[], ${sql.param(col((x) => x.p.recordedAt))}::timestamptz[], ${sql.param(col((x) => x.p.lat))}::float8[], ${sql.param(col((x) => x.p.lng))}::float8[],
            ${sql.param(col((x) => x.p.speedKmh ?? null))}::real[], ${sql.param(col((x) => x.p.heading ?? null))}::real[], ${sql.param(col((x) => x.p.accuracyM ?? null))}::real[], ${sql.param(col((x) => x.suspicious))}::bool[])
          on conflict do nothing`);
      }
      return out;
    });
    // Sent only after the save, so a map never shows a point that was rolled back.
    for (const m of live) await publish(this.db, m);
    return live;
  }
}
const read = ([, fields]: Entry): PingMessage => JSON.parse(fields[1]!);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
