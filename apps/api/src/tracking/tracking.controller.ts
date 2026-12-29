import { Body, Controller, Get, Injectable, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { estimateArrival } from './geo';
import { Actor, Allow, AllowPending, CARRIER, Me, Needs, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { IdParam, isoTime, lat, lng, time, uuid } from '../common/dto';
import { orderNo } from '../common/numbers';
import { Db } from '../db';
import { bookings, drivers, lastPositions, orderKind, orders, orderStatus, orderStops, stopKind, stopStatus, vehicles } from '../db/schema';
import { OrdersService } from '../orders/orders.service';
import { CURRENT_EVENTS, currentEvent, EventStop, openStops } from '../orders/current-event';
import { ACTIVE } from '../orders/steps';
import { RawPing, STREAM } from './ping-worker';

@Injectable()
export class TrackingService {
  constructor(private db: Db, private orders: OrdersService) {}

  /** Only checks and queues. The GPS worker does the heavy part, so this answer is always fast. */
  async receive(actor: Actor, orderId: string, pings: RawPing[]) {
    const order = await this.orders.mustSee(actor, orderId);
    // An offline phone does not know yet that its goods became a return order. Its later points belong to that order.
    const [back] = order.completedAt ? await this.db.q.select().from(orders).where(and(eq(orders.parentId, orderId), eq(orders.driverId, actor.driverId!))) : [];
    const list = pings.map((p) => ({ ...p, recordedAt: new Date(p.recordedAt).toISOString() }));
    let accepted = 0;
    for (const o of back ? [order, back] : [order]) {
      const from = (o.acceptedAt?.getTime() ?? Infinity) - (o === order ? 1000 : 0), until = Math.min(o.completedAt?.getTime() ?? Infinity, Date.now() + 120_000);
      // Points made while offline are welcome later, but only from the time of this trip.
      const good = list.filter((p) => { const t = Date.parse(p.recordedAt); return t >= from && t <= until && (o === order || t > order.completedAt!.getTime()); });
      if (good.length) await this.db.redis.xadd(STREAM, '*', 'data', JSON.stringify({ orderId: o.id, pings: good }));
      accepted += good.length;
    }
    return { accepted, ignored: pings.length - accepted };
  }

  async live(actor: Actor, orderId?: string) {
    const rows = await this.db.q.select({ o: orders, driverName: drivers.fullName, driverPhone: drivers.phone, plate: vehicles.plate, pos: lastPositions, goods: bookings.goodsDescription })
      .from(orders).innerJoin(bookings, eq(bookings.id, orders.bookingId)).innerJoin(drivers, eq(drivers.id, orders.driverId)).innerJoin(vehicles, eq(vehicles.id, orders.vehicleId)).leftJoin(lastPositions, eq(lastPositions.orderId, orders.id))
      .where(and(this.orders.scope(actor), inArray(orders.status, ACTIVE), orderId ? eq(orders.id, orderId) : undefined)).orderBy(orders.number).limit(2000);
    const stops = rows.length ? await this.db.q.select().from(orderStops).where(inArray(orderStops.orderId, rows.map((r) => r.o.id))).orderBy(orderStops.seq) : [];
    const parents = rows.flatMap((r) => r.o.parentId ? [r.o.parentId] : []);
    const numbers = new Map((parents.length ? await this.db.q.select({ id: orders.id, number: orders.number }).from(orders).where(inArray(orders.id, parents)) : []).map((p) => [p.id, orderNo(p.number)]));
    const byOrder = Map.groupBy(stops, (s) => s.orderId);
    return rows.map(({ o, driverName, driverPhone, plate, pos, goods }) => ({
      orderId: o.id, number: orderNo(o.number), kind: o.kind, parentNumber: numbers.get(o.parentId ?? '') ?? null, status: o.status, driverName, driverPhone, plate, goodsDescription: goods,
      event: currentEvent(o, byOrder.get(o.id)!, pos?.state.fences),
      position: pos && { lat: pos.lat, lng: pos.lng, speedKmh: pos.speedKmh, heading: pos.heading, recordedAt: pos.recordedAt },
      stops: withArrivals(pos, byOrder.get(o.id)!).map((s) => ({ eta: s.eta, km: s.km, status: s.status, failedAttempts: s.failedAttempts, id: s.id, seq: s.seq, kind: s.kind, name: s.name, cityId: s.cityId, lat: s.lat, lng: s.lng, innerRadiusM: s.innerRadiusM, arrivedAt: s.arrivedAt, completedAt: s.completedAt })),
    }));
  }

  /** Long trips are thinned, so the replay stays quick to load. The first and last points always stay. */
  async track(actor: Actor, id: string, q: { from?: string; to?: string; maxPoints: number }) {
    await this.orders.mustSee(actor, id);
    const { rows } = await this.db.q.execute<{ lat: number; lng: number; speedKmh: number | null; recordedAt: string; total: number }>(sql`
      with p as (select lat, lng, speed_kmh, recorded_at, row_number() over (order by recorded_at) as n, count(*) over () as total from tracking.pings
        where order_id = ${id} and not suspicious ${q.from ? sql`and recorded_at >= ${q.from}` : sql``} ${q.to ? sql`and recorded_at <= ${q.to}` : sql``})
      select lat, lng, speed_kmh as "speedKmh", recorded_at as "recordedAt", total::int from p where total <= ${q.maxPoints} or n = 1 or n = total or n % ceil(total::numeric / ${q.maxPoints}) = 0 order by n`);
    return { total: rows[0]?.total ?? 0, points: rows.map(({ lat, lng, speedKmh, recordedAt }) => ({ lat, lng, speedKmh, recordedAt: new Date(recordedAt).toISOString() })) };
  }
}

const MINUTES_AT_STOP = 45;
/** The estimated arrival at every open stop, in the order they will be visited. */
function withArrivals<S extends EventStop & { lat: number; lng: number }>(pos: { lat: number; lng: number; recordedAt: Date } | null, stops: S[]) {
  const found = new Map<string, { eta: Date; km: number }>();
  let from = pos, km = 0;
  for (const s of openStops(stops)) {
    if (!from) break;
    const leg = s.arrivedAt ? { km: 0, at: from.recordedAt } : estimateArrival(from, s);
    km += leg.km;
    found.set(s.id, { eta: leg.at, km });
    from = { lat: s.lat, lng: s.lng, recordedAt: new Date(leg.at.getTime() + MINUTES_AT_STOP * 60_000) };
  }
  return stops.map((s) => ({ ...s, eta: found.get(s.id)?.eta ?? null, km: found.get(s.id)?.km ?? null }));
}

class PingsDto extends createZodDto(z.object({ orderId: uuid, pings: z.array(z.object({
  lat, lng, speedKmh: z.number().min(0).max(400).optional(), heading: z.number().min(0).max(360).optional(), accuracyM: z.number().min(0).max(100_000).optional(), recordedAt: isoTime,
})).min(1).max(500) })) {}
class PingsResultDto extends createZodDto(z.object({ accepted: z.int(), ignored: z.int().describe('Points from before or after the trip') })) {}
const position = z.object({ lat: z.number(), lng: z.number(), speedKmh: z.number().nullable(), heading: z.number().nullable(), recordedAt: time });
class LiveTripsDto extends createZodDto(z.object({ items: z.array(z.object({
  orderId: uuid, number: z.string(), kind: z.enum(orderKind.enumValues), parentNumber: z.string().nullable().describe('For a return: the first order'), status: z.enum(orderStatus.enumValues), driverName: z.string(), driverPhone: z.string(), plate: z.string(), goodsDescription: z.string(),
  event: z.object({ type: z.enum(CURRENT_EVENTS), stopId: uuid.nullable(), since: time.nullable() }).describe('What the truck is doing now, and at or on the way to which stop'),
  position: position.nullable().describe('Empty until the first GPS point'),
  stops: z.array(z.object({ id: uuid, seq: z.int(), kind: z.enum(stopKind.enumValues), name: z.string(), cityId: z.int(), lat: z.number(), lng: z.number(), innerRadiusM: z.int(), arrivedAt: time.nullable(), completedAt: time.nullable(),
    status: z.enum(stopStatus.enumValues), failedAttempts: z.int(), eta: time.nullable().describe('Estimated from the distance, not a route calculation. Empty when the stop is closed'), km: z.int().nullable().describe('Kilometres still to drive to this stop') })),
})) })) {}
class LiveQuery extends createZodDto(z.object({ orderId: uuid.optional().describe('Only this trip') })) {}
class TrackQuery extends createZodDto(z.object({ from: isoTime.optional(), to: isoTime.optional(), maxPoints: z.coerce.number().int().min(10).max(5000).default(1000) })) {}
class TrackDto extends createZodDto(z.object({ total: z.int().describe('Points saved for this trip'), points: z.array(z.object({ lat: z.number(), lng: z.number(), speedKmh: z.number().nullable(), recordedAt: time })) })) {}

@ApiTags('Tracking')
@Controller()
export class TrackingController {
  constructor(private tracking: TrackingService) {}

  @Post('driver/locations') @AllowPending('driver')
  @Doc({ summary: 'Send GPS points', details: 'Up to 500 points in one call, also old ones after being offline. The answer means "received": the GPS worker saves them a moment later.', returns: PingsResultDto, status: 202, errors: ['validation', 'not_found'] })
  receive(@Me() me: Actor, @Body() b: PingsDto) { return this.tracking.receive(me, b.orderId, b.pings); }

  @Get('tracking/live') @Allow(...SHIPPER, ...CARRIER, ...STAFF) @Needs('tracking:read')
  @Doc({ summary: 'Every active trip with its last position', details: 'Load this once when the map opens, then listen on the WebSocket.\n\n**WebSocket:** Socket.IO, namespace `/live`, with `auth: { token: <accessToken> }`. The server sends `trip` with `{ orderId, number, position?, events[] }` for the trips you may see. After a lost connection, load this route again.', returns: LiveTripsDto })
  async live(@Me() me: Actor, @Query() q: LiveQuery) { return { items: await this.tracking.live(me, q.orderId) }; }

  @Get('orders/:id/track') @Allow(...SHIPPER, ...CARRIER, ...STAFF) @Needs('tracking:read', 'orders:read')
  @Doc({ summary: 'The driven route, for the replay', returns: TrackDto, errors: ['not_found'] })
  track(@Me() me: Actor, @Param() { id }: IdParam, @Query() q: TrackQuery) { return this.tracking.track(me, id, q); }
}
