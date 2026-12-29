import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, AllowPending, CARRIER, Me, Needs, OnBehalf, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { eitherPageOf, halalas, IdParam, isoTime, lat, lng, name, OkDto, pageNumber, pageQuery, point, time, toPage, uuid } from '../common/dto';
import { bookingNo, orderNo } from '../common/numbers';
import { priceView, showPrice } from '../bookings/bookings.controller';
import { deliveryStatus, orderKind, orderStatus, pickupStatus, scanStage, stopKind, stopStatus } from '../db/schema';
import { CURRENT_EVENTS } from './current-event';
import { OrdersService } from './orders.service';

const text = (max: number) => z.string().trim().min(1).max(max);
const status = z.enum(orderStatus.enumValues);
class AssignDto extends createZodDto(z.object({ driverId: uuid, vehicleId: uuid })) {}
class FailDto extends createZodDto(z.object({
  clientKey: uuid.describe('Made on the phone. Sent twice with the same key counts once'), reasonCode: text(40).describe('A reason with stage `stop`'), note: text(500).optional(), photoId: uuid.optional(), lat, lng, occurredAt: isoTime,
})) {}
class ReturnPriceDto extends createZodDto(z.object({ carrierHalalas: halalas.min(100) })) {}
class DeclineDto extends createZodDto(z.object({ reason: text(300) })) {}
class ScansDto extends createZodDto(z.object({ scans: z.array(z.object({
  clientKey: uuid.describe('Made on the phone. A scan sent twice with the same key counts once'), code: text(64).meta({ example: 'ORD0000012.001' }), stage: z.enum(['pickup', 'delivery']),
  reasonCode: text(40).optional().describe('Leave out when the package is fine. See `GET /v1/exception-reasons`'), note: text(500).optional(), photoId: uuid.optional(),
  method: z.enum(['camera', 'manual']).default('camera'), lat, lng, scannedAt: isoTime.describe('When it was scanned, also if it is sent later'),
})).min(1).max(200) })) {}
class ScanResultsDto extends createZodDto(z.object({ results: z.array(z.object({
  clientKey: uuid, result: z.enum(['saved', 'repeated', 'refused']), error: z.object({ code: z.string(), message: z.string() }).nullable(),
})) })) {}
class CompleteDto extends createZodDto(z.object({
  photoIds: z.array(uuid).min(1).max(10), signatureId: uuid.optional().describe('Required for a delivery'), receivedBy: name.optional().describe('Required for a delivery'), lat, lng, completedAt: isoTime,
})) {}

const company = z.object({ id: uuid, nameEn: z.string(), nameAr: z.string() });
const link = z.object({ id: uuid, number: z.string() });
class OrderDto extends createZodDto(z.object({
  id: uuid, number: z.string().meta({ example: 'ORD0000012' }), bookingId: uuid, bookingNumber: z.string(), status, kind: z.enum(orderKind.enumValues), vehicleNo: z.int(), createdAt: time, acceptedAt: time.nullable(), completedAt: time.nullable(),
  event: z.object({ type: z.enum(CURRENT_EVENTS), stopId: uuid.nullable(), since: time.nullable() }).describe('What the truck is doing now'),
  returnOrder: link.nullable(), parentOrder: link.nullable().describe('For a return: the order the goods came from'),
  shipper: company, carrier: company.nullable(), goodsDescription: z.string(), weightKg: z.int(), vehicleType: z.string(), notes: z.string().nullable(), pickupAt: time, deliverBy: time.nullable(),
  returnPrice: priceView.describe('Only for a return with a price. The parts you may not see are empty'),
  driver: z.object({ id: uuid, fullName: z.string(), phone: z.string() }).nullable(), vehicle: z.object({ id: uuid, plate: z.string(), type: z.string() }).nullable(),
  stops: z.array(z.object({
    id: uuid, seq: z.int(), kind: z.enum(stopKind.enumValues), status: z.enum(stopStatus.enumValues), name: z.string(), address: z.string(), cityId: z.int(), lat: z.number(), lng: z.number(),
    innerRadiusM: z.int(), outerRadiusM: z.int(), polygon: z.array(point).nullable().describe('When it is drawn, it replaces the inner circle'), receiverName: z.string().nullable(), receiverPhone: z.string().nullable(), arrivedAt: time.nullable(), completedAt: time.nullable(), receivedBy: z.string().nullable(), failedAttempts: z.int(),
  })),
  attempts: z.array(z.object({ stopId: uuid, attemptNo: z.int(), reasonCode: z.string(), note: z.string().nullable(), photoId: uuid.nullable(), occurredAt: time })).describe('Times that a delivery stop failed'),
  packages: z.array(z.object({ id: uuid, pickupStopId: uuid, deliveryStopId: uuid, code: z.string(), printedCode: z.string().nullable().describe('On a return: the label that is on the package'), sku: z.string(), nameEn: z.string(), nameAr: z.string(), pickupStatus: z.enum(pickupStatus.enumValues), pickupReason: z.string().nullable(), deliveryStatus: z.enum(deliveryStatus.enumValues), deliveryReason: z.string().nullable() })),
  proofs: z.array(z.object({ fileId: uuid, stopId: uuid, kind: z.enum(['photo', 'signature']), createdAt: time })).describe('Open with `GET /v1/files/{id}`'),
})) {}
class OrderRowDto extends createZodDto(z.object({ id: uuid, number: z.string(), bookingNumber: z.string(), kind: z.enum(orderKind.enumValues), parentNumber: z.string().nullable().describe('For a return: the first order'), status, from: z.string(), to: z.string(), stops: z.int(), driverName: z.string().nullable(), plate: z.string().nullable(), createdAt: time, completedAt: time.nullable() })) {}
class OrderPageDto extends createZodDto(eitherPageOf(OrderRowDto.schema)) {}
class OrderListQuery extends createZodDto(pageQuery.extend({ page: pageNumber.optional().describe('A page by its number, instead of `cursor`'), status: status.optional(), active: z.stringbool().optional().describe('Only trips on the road'), kind: z.enum(orderKind.enumValues).optional(), search: z.string().trim().max(100).optional().describe('Order or booking number, driver, plate or place') })) {}
class TimelineDto extends createZodDto(z.object({ items: z.array(z.object({
  source: z.enum(['step', 'gps']), type: z.string().meta({ example: 'arrived' }), occurredAt: time, stopId: uuid.nullable(), place: z.string().nullable(), data: z.record(z.string(), z.unknown()),
})) })) {}
class DriverTripDto extends createZodDto(z.object({ active: OrderDto.schema.nullable(), waiting: z.array(OrderDto.schema).describe('Assigned, not accepted yet') })) {}
class ReasonsDto extends createZodDto(z.object({ items: z.array(z.object({
  code: z.string(), stage: z.enum(scanStage.enumValues), nameEn: z.string(), nameAr: z.string(), resultStatus: z.string(), requiresPhoto: z.boolean(), requiresNote: z.boolean(), goesBack: z.boolean().describe('The package must go back to the pickup place'), isFinal: z.boolean().describe('Only for stage `stop`: no second attempt'),
})) })) {}

type Detail = Awaited<ReturnType<OrdersService['detail']>>;
const view = (me: Actor, { order: o, stops, packages, proofs, booking, driver, vehicle, ...d }: Detail) => ({
  event: d.event, shipper: d.shipper, carrier: d.carrier, returnOrder: d.returnOrder && { id: d.returnOrder.id, number: orderNo(d.returnOrder.number) }, parentOrder: d.parentOrder && { id: d.parentOrder.id, number: orderNo(d.parentOrder.number) },
  goodsDescription: booking.goodsDescription, weightKg: booking.weightKg, vehicleType: booking.vehicleType, notes: booking.notes, pickupAt: booking.pickupAt, deliverBy: booking.deliverBy,
  returnPrice: showPrice(me, { carrierHalalas: o.returnCarrierHalalas, marginHalalas: o.returnMarginHalalas, vatHalalas: o.returnVatHalalas, totalHalalas: o.returnTotalHalalas }),
  attempts: d.attempts.map(({ stopId, attemptNo, reasonCode, note, photoId, occurredAt }) => ({ stopId, attemptNo, reasonCode, note, photoId, occurredAt })),
  id: o.id, number: orderNo(o.number), bookingId: o.bookingId, bookingNumber: bookingNo(booking.number), status: o.status, kind: o.kind, createdAt: o.createdAt, vehicleNo: o.vehicleNo, acceptedAt: o.acceptedAt, completedAt: o.completedAt,
  driver: driver && { id: driver.id, fullName: driver.fullName, phone: driver.phone }, vehicle: vehicle && { id: vehicle.id, plate: vehicle.plate, type: vehicle.type },
  stops: stops.map(({ id, seq, kind, status, name, address, cityId, lat, lng, innerRadiusM, outerRadiusM, polygon, receiverName, receiverPhone, arrivedAt, completedAt, receivedBy, failedAttempts }) => ({ id, seq, kind, status, name, address, cityId, lat, lng, innerRadiusM, outerRadiusM, polygon, receiverName, receiverPhone, arrivedAt, completedAt, receivedBy, failedAttempts })),
  packages: packages.map(({ id, pickupStopId, stopId, code, printedCode, sku, nameEn, nameAr, pickupStatus, pickupReason, deliveryStatus, deliveryReason }) => ({ id, pickupStopId, deliveryStopId: stopId, code, printedCode, sku, nameEn, nameAr, pickupStatus, pickupReason, deliveryStatus, deliveryReason })),
  proofs: proofs.map(({ fileId, stopId, kind, createdAt }) => ({ fileId, stopId, kind, createdAt })),
});

@ApiTags('Orders')
@Controller()
export class OrdersController {
  constructor(private orders: OrdersService) {}

  @Get('orders') @Allow(...SHIPPER, ...CARRIER, ...STAFF) @Needs('orders:read')
  @Doc({ summary: 'My orders, newest first', details: 'Read on with `cursor`, or ask for one page with `page`.', returns: OrderPageDto })
  async list(@Me() me: Actor, @Query() q: OrderListQuery) {
    const { rows, total } = await this.orders.list(me, q);
    return { total, ...toPage(rows, q.limit, (r) => r.order.number, ({ order: o, driverName, plate, bookingNumber, parentNumber, from, to, stops }) => ({
      parentNumber: parentNumber === null ? null : orderNo(parentNumber),
      id: o.id, number: orderNo(o.number), bookingNumber: bookingNo(bookingNumber), kind: o.kind, status: o.status, from, to, stops, driverName, plate, createdAt: o.createdAt, completedAt: o.completedAt })) };
  }

  @Get('orders/:id') @AllowPending(...SHIPPER, ...CARRIER, ...STAFF, 'driver') @Needs('orders:read')
  @Doc({ summary: 'One order with stops, packages and proofs', returns: OrderDto, errors: ['not_found'] })
  async get(@Me() me: Actor, @Param() { id }: IdParam) { return view(me, await this.orders.detail(me, id)); }

  @Get('orders/:id/timeline') @Allow(...SHIPPER, ...CARRIER, ...STAFF) @Needs('orders:read')
  @Doc({ summary: 'What happened, in time order', details: 'Mixes the steps people took with the events the GPS worker found.', returns: TimelineDto, errors: ['not_found'] })
  async timeline(@Me() me: Actor, @Param() { id }: IdParam) { return { items: await this.orders.timeline(me, id) }; }

  @Post('orders/:id/assign') @Allow(...CARRIER, ...STAFF) @Needs('orders:write') @OnBehalf('carrier', { log: ['driver_chosen', 'order'] })
  @Doc({ summary: 'Assign or change the driver and vehicle', details: 'Possible until loading starts. The driver gets a message and must accept.', returns: OrderDto, errors: ['not_found', 'not_available', 'document_expired', 'wrong_step'] })
  async assign(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: AssignDto) { return view(me, await this.orders.assign(me, id, b.driverId, b.vehicleId)); }

  @Put('orders/:id/return-price') @Allow(...STAFF) @Needs('pricing:write')
  @Doc({ summary: 'Charge a return trip', details: 'A return is free until staff set the carrier\'s pay here. Margin and VAT are added. The invoice is made when the goods are back.', returns: OrderDto, errors: ['not_found', 'wrong_step'] })
  async priceReturn(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: ReturnPriceDto) { return view(me, await this.orders.priceReturn(me, id, b.carrierHalalas)); }

  @Get('exception-reasons') @AllowPending(...SHIPPER, ...CARRIER, ...STAFF, 'driver')
  @Doc({ summary: 'Reasons for a package that is not loaded or not delivered', returns: ReasonsDto })
  async reasons() { return { items: await this.orders.reasons() }; }
}

@ApiTags('Driver')
/** `AllowPending`: a truck that is on the road must be able to finish, even if staff reject its company meanwhile. Only a new trip needs approval. */
@Controller('driver')
export class DriverController {
  constructor(private orders: OrdersService) {}

  @Get('trip') @AllowPending('driver')
  @Doc({ summary: 'My active trip and the trips waiting for me', returns: DriverTripDto })
  async trip(@Me() me: Actor) { const t = await this.orders.driverTrips(me); return { active: t.active && view(me, t.active), waiting: t.waiting.map((o) => view(me, o)) }; }

  @Post('orders/:id/accept') @Allow('driver')
  @Doc({ summary: 'Accept a trip', details: 'A driver has one active trip at a time.', returns: OrderDto, errors: ['not_found', 'wrong_step', 'driver_busy', 'not_available'] })
  async accept(@Me() me: Actor, @Param() { id }: IdParam) { return view(me, await this.orders.accept(me, id)); }

  @Post('orders/:id/decline') @AllowPending('driver')
  @Doc({ summary: 'Decline a trip', details: 'The order goes back to the carrier.', returns: OkDto, errors: ['not_found', 'wrong_step'] })
  async decline(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: DeclineDto) { await this.orders.decline(me, id, b.reason); return { ok: true }; }

  @Post('orders/:id/scans') @AllowPending('driver')
  @Doc({ summary: 'Send one or many scans', details: 'Each scan has its own result, so one wrong code does not block the others. Safe to send again after a lost connection. The scan must be made inside the geofence of the stop.', returns: ScanResultsDto, errors: ['validation'] })
  async scan(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: ScansDto) { return { results: await this.orders.scan(me, id, b.scans) }; }

  @Post('stops/:id/complete') @AllowPending('driver')
  @Doc({ summary: 'Finish the pickup or the delivery', details: 'All packages must be scanned first. A pickup needs a photo. A delivery needs a photo, a signature and the receiver\'s name. Safe to send again.', returns: OrderDto, errors: ['validation', 'photo_required', 'not_found', 'wrong_step', 'packages_open', 'outside_geofence'] })
  async complete(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: CompleteDto) { return view(me, await this.orders.completeStop(me, id, b)); }

  @Post('stops/:id/fail') @AllowPending('driver')
  @Doc({ summary: 'A delivery stop where nothing can be delivered', details: 'Counts one attempt. The driver can come back later. After the last attempt (or a final reason) the packages are not delivered, and when the trip ends, one return order is made for all goods that must go back. Safe to send again.', returns: OrderDto, errors: ['validation', 'photo_required', 'note_required', 'not_found', 'wrong_step', 'outside_geofence'] })
  async fail(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: FailDto) { return view(me, await this.orders.failStop(me, id, b)); }
}
