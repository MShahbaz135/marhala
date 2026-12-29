import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { wholeAddress } from '@freight/map-data';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, CARRIER, Me, Needs, OnBehalf, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { halalas, IdParam, isoTime, lat, lng, name, numberedPageOf, numberedQuery, pageOf, pageQuery, phone, time, toPage, uuid } from '../common/dto';
import { bookingNo, orderNo } from '../common/numbers';
import { bookingStatus, bookingVisibility, orderKind, orderStatus, stopKind, vehicleType } from '../db/schema';
import { BookingsService } from './bookings.service';
import { BookingImport, HEADER } from './import';

const text = (max: number) => z.string().trim().min(1).max(max);
export class NewBookingDto extends createZodDto(z.object({
  stops: z.array(z.object({
    kind: z.enum(stopKind.enumValues), address: text(300).optional().describe('Any address in one line. The part before the first comma becomes the name of the stop'), lat: lat.optional(), lng: lng.optional().describe('The nearest city decides the price'),
    locationId: uuid.optional().describe('A saved place instead of `address`, `lat` and `lng`'),
    receiverName: name.optional().describe('Required for a delivery. With a saved place its contact person is used when left out'), receiverPhone: phone.optional(),
  }).superRefine((s, ctx) => {
    if (s.locationId) return;
    if (!s.address) ctx.addIssue({ code: 'custom', path: ['address'], message: 'Write an address or choose it on the map' });
    else if (s.lat === undefined || s.lng === undefined) ctx.addIssue({ code: 'custom', path: ['address'], message: 'Choose the point on the map' });
  })).min(2).max(20).describe('In driving order. The first is a pickup and the last is a delivery'),
  vehicleType: z.enum(vehicleType.enumValues), vehicleCount: z.int().min(1).max(50).default(1).describe('One order is created per vehicle'),
  goodsDescription: text(200), weightKg: z.int().min(1).max(100_000).describe('Per vehicle'), notes: text(1000).optional(), isUrgent: z.boolean().default(false),
  pickupAt: isoTime, closesAt: isoTime.describe('Carriers can accept until this time. Must be before pickup'),
  deliverBy: isoTime.optional().describe('Promised delivery time. The driver sees it'),
  visibility: z.enum(bookingVisibility.enumValues).default('all').describe('`all` carriers, the shipper\'s `approved` carriers, the carriers of `groups`, or `chosen` carriers'),
  groupIds: z.array(uuid).max(50).default([]).describe('Only for `groups`'),
  carrierIds: z.array(uuid).max(100).default([]).describe('Only for `chosen`'),
  items: z.array(z.object({ vehicleNo: z.int().min(1).default(1), productId: uuid, quantity: z.int().min(1).max(500),
    pickup: z.int().min(1).optional().describe('Number of the stop where it is loaded, counted from 1. Needed when there is more than one pickup'), delivery: z.int().min(1).optional().describe('The same for the stop where it is delivered'),
  })).max(200).default([]).describe('Each unit becomes one package with its own code'),
})) {}
class PriceDto extends createZodDto(z.object({ carrierHalalasPerVehicle: halalas.min(100) })) {}
class BookingImportDto extends createZodDto(z.object({ csv: z.string().min(1).max(1_000_000), check: z.boolean().default(false).describe('Test only, save nothing') })) {}
class BookingImportResultDto extends createZodDto(z.object({ saved: z.boolean(), bookings: z.array(z.object({ ref: z.string(), number: z.string().nullable(), stops: z.int(), vehicles: z.int(), totalHalalas: halalas.nullable().describe('Empty: staff set the price') })) })) {}
class CancelDto extends createZodDto(z.object({ reason: text(300) })) {}

const company = z.object({ id: uuid, nameEn: z.string(), nameAr: z.string() });
export const priceView = z.object({
  carrierHalalas: halalas.nullable().describe('What the carrier receives. Hidden from shippers'),
  marginHalalas: halalas.nullable().describe('Staff only'),
  freightHalalas: halalas.nullable().describe('What the shipper pays before VAT. Hidden from carriers'),
  vatHalalas: halalas.nullable(), totalHalalas: halalas.nullable(),
});
const base = z.object({
  id: uuid, number: z.string().meta({ example: 'RFB-1042' }), status: z.enum(bookingStatus.enumValues), visibility: z.enum(bookingVisibility.enumValues),
  shipper: company, carrier: company.nullable(), vehicleType: z.enum(vehicleType.enumValues), vehicleCount: z.int(), goodsDescription: z.string(), weightKg: z.int(),
  isUrgent: z.boolean(), pickupAt: time, closesAt: time, deliverBy: time.nullable(), createdAt: time, price: priceView,
});
class BookingRowDto extends createZodDto(base.extend({ stops: z.array(z.object({ kind: z.enum(stopKind.enumValues), cityId: z.int(), name: z.string(), address: z.string() })) })) {}
class OpenBookingPageDto extends createZodDto(pageOf(BookingRowDto.schema)) {}
class BookingPageDto extends createZodDto(numberedPageOf(BookingRowDto.schema.extend({
  trucks: z.array(z.object({ plate: z.string(), driverName: z.string() })).describe('Only the trucks that have a driver, so there can be fewer than `vehicleCount`'),
}))) {}
class BookingDto extends createZodDto(base.extend({
  notes: z.string().nullable(), acceptedAt: time.nullable(), cancelledAt: time.nullable(), cancelReason: z.string().nullable(),
  stops: z.array(z.object({ seq: z.int(), locationId: uuid.nullable(), kind: z.enum(stopKind.enumValues), name: z.string(), address: z.string(), cityId: z.int(), lat: z.number(), lng: z.number(), receiverName: z.string().nullable(), receiverPhone: z.string().nullable() })),
  items: z.array(z.object({ vehicleNo: z.int(), productId: uuid.nullable(), pickupSeq: z.int(), deliverySeq: z.int(), sku: z.string(), nameEn: z.string(), nameAr: z.string(), quantity: z.int(), unitPriceHalalas: halalas })),
  orders: z.array(z.object({ id: uuid, number: z.string(), parentNumber: z.string().nullable(), kind: z.enum(orderKind.enumValues), vehicleNo: z.int(), status: z.enum(orderStatus.enumValues) })).describe('Empty for a carrier that is only browsing'),
})) {}
class BookingListQuery extends createZodDto(numberedQuery.extend({ status: z.enum(bookingStatus.enumValues).optional(), search: z.string().trim().max(100).optional().describe('Booking number, goods or place') })) {}
class AddressQuery extends createZodDto(z.object({ search: z.string().trim().max(300).default('').describe('One or more words of the address. Nothing is found without a word') })) {}
class UsedAddressesDto extends createZodDto(z.object({ items: z.array(z.object({ address: z.string(), lat: z.number(), lng: z.number(), receiverName: z.string().nullable(), receiverPhone: z.string().nullable() })) })) {}
class BrowseQuery extends createZodDto(pageQuery.extend({ vehicleType: z.enum(vehicleType.enumValues).optional(), fromCityId: z.coerce.number().int().optional(), toCityId: z.coerce.number().int().optional() })) {}

type Row = Awaited<ReturnType<BookingsService['browse']>>[number];
/** One place decides who sees which part of the price. */
export function showPrice(actor: Pick<Actor, 'group'>, b: Pick<Row, 'carrierHalalas' | 'marginHalalas' | 'vatHalalas' | 'totalHalalas'>) {
  const hidden = { carrierHalalas: null, marginHalalas: null, freightHalalas: null, vatHalalas: null, totalHalalas: null };
  if (b.carrierHalalas === null) return hidden;
  const shipperPart = { freightHalalas: b.carrierHalalas + b.marginHalalas!, vatHalalas: b.vatHalalas, totalHalalas: b.totalHalalas };
  if (actor.group === 'carrier') return { ...hidden, carrierHalalas: b.carrierHalalas };
  if (actor.group === 'shipper') return { ...hidden, ...shipperPart };
  return { carrierHalalas: b.carrierHalalas, marginHalalas: b.marginHalalas, ...shipperPart };
}
const view = (actor: Actor, b: Row) => ({
  id: b.id, number: bookingNo(b.number), status: b.status, visibility: b.visibility, shipper: b.names.get(b.shipperId)!, carrier: b.carrierId ? b.names.get(b.carrierId)! : null,
  vehicleType: b.vehicleType, vehicleCount: b.vehicleCount, goodsDescription: b.goodsDescription, weightKg: b.weightKg, isUrgent: b.isUrgent,
  pickupAt: b.pickupAt, closesAt: b.closesAt, deliverBy: b.deliverBy, createdAt: b.createdAt, price: showPrice(actor, b),
});
const full = (actor: Actor, b: Awaited<ReturnType<BookingsService['get']>>) => ({
  ...view(actor, b as never), notes: b.notes, acceptedAt: b.acceptedAt, cancelledAt: b.cancelledAt, cancelReason: b.cancelReason,
  stops: b.stops.map((s) => ({ seq: s.seq, locationId: s.locationId, kind: s.kind, name: s.name, address: s.address, cityId: s.cityId, lat: s.lat, lng: s.lng, receiverName: s.receiverName, receiverPhone: s.receiverPhone })),
  items: b.items.map((i) => ({ vehicleNo: i.vehicleNo, productId: i.productId, pickupSeq: i.pickupSeq, deliverySeq: i.deliverySeq, sku: i.sku, nameEn: i.nameEn, nameAr: i.nameAr, quantity: i.quantity, unitPriceHalalas: i.unitPriceHalalas })),
  orders: b.orders.map((o) => ({ id: o.id, number: orderNo(o.number), kind: o.kind, parentNumber: o.parentId ? orderNo(b.orders.find((x) => x.id === o.parentId)!.number) : null, vehicleNo: o.vehicleNo, status: o.status })),
});

@ApiTags('Bookings')
@Controller('bookings')
export class BookingsController {
  constructor(private bookings: BookingsService, private importer: BookingImport) {}

  @Post() @Allow(...SHIPPER, ...STAFF) @Needs('bookings:write') @OnBehalf('shipper', { log: ['booking_added', 'booking'] })
  @Doc({ summary: 'Make a booking', details: 'Creates one order per vehicle and one package per unit. A truck visits only the stops where its own packages are loaded or unloaded. When the route has no rate, the status is `needs_price` until staff set one.', returns: BookingDto, status: 201, errors: ['validation', 'not_found', 'company_not_approved'] })
  async create(@Me() me: Actor, @Body() b: NewBookingDto) { return full(me, await this.bookings.create(me, b)); }

  @Post('import') @Allow(...SHIPPER, ...STAFF) @Needs('bookings:write') @OnBehalf('shipper', { log: ['bookings_imported', 'company'] })
  @Doc({ summary: 'Many bookings from a CSV file', details: `First line: \`${HEADER.join()}\`. Rows with the same \`ref\` are one booking, so a booking can have several products, pickups and deliveries. Times are Saudi time, such as 2026-12-30 08:00. With \`check\` everything is tested and nothing is saved. All or nothing.`, returns: BookingImportResultDto, errors: ['validation', 'company_not_approved'] })
  importCsv(@Me() me: Actor, @Body() b: BookingImportDto) { return this.importer.run(me, b.csv, b.check); }

  @Get() @Allow(...SHIPPER, ...CARRIER, ...STAFF) @Needs('bookings:read')
  @Doc({ summary: 'My bookings', details: 'Shippers see their own, carriers the ones they accepted, staff all of them. Newest first, with page numbers.', returns: BookingPageDto })
  async list(@Me() me: Actor, @Query() q: BookingListQuery) {
    const { total, items } = await this.bookings.list(me, q);
    return { total, items: items.map((b) => ({ ...view(me, b), stops: b.stops, trucks: b.trucks })) };
  }

  @Get('open') @Allow(...CARRIER, ...STAFF) @Needs('bookings:read') @OnBehalf('carrier')
  @Doc({ summary: 'Bookings a carrier can accept now', returns: OpenBookingPageDto, errors: ['company_not_approved'] })
  async browse(@Me() me: Actor, @Query() q: BrowseQuery) { return toPage(await this.bookings.browse(me, q), q.limit, (b) => b.number, (b) => ({ ...view(me, b), stops: b.stops })); }

  @Get('addresses') @Allow(...SHIPPER, ...STAFF) @Needs('bookings:write') @OnBehalf('shipper')
  @Doc({ summary: 'Addresses this shipper used before', details: 'For the address field of a new booking. At most 8, the newest first. Saved places appear only when they were used in a booking.', returns: UsedAddressesDto, errors: ['company_not_approved'] })
  async addresses(@Me() me: Actor, @Query() q: AddressQuery) { return { items: (await this.bookings.usedAddresses(me.companyId!, q.search)).map(({ name, address, ...s }) => ({ address: wholeAddress({ name, address }), ...s })) }; }

  @Get(':id') @Allow(...SHIPPER, ...CARRIER, ...STAFF) @Needs('bookings:read')
  @Doc({ summary: 'One booking', returns: BookingDto, errors: ['not_found'] })
  async get(@Me() me: Actor, @Param() { id }: IdParam) { return full(me, await this.bookings.get(me, id)); }

  @Post(':id/accept') @Allow(...CARRIER, ...STAFF) @Needs('bookings:write') @OnBehalf('carrier', { log: ['booking_accepted', 'booking'] })
  @Doc({ summary: 'Accept a booking at the set price', details: 'Only the first carrier wins.', returns: BookingDto, errors: ['not_found', 'already_taken', 'booking_closed', 'company_not_approved'] })
  async accept(@Me() me: Actor, @Param() { id }: IdParam) { return full(me, await this.bookings.accept(me, id)); }

  @Put(':id/price') @Allow(...STAFF) @Needs('pricing:write')
  @Doc({ summary: 'Set the price of a booking without a rate', details: 'Margin and VAT are added. The booking then opens to carriers.', returns: BookingDto, errors: ['validation', 'not_found', 'wrong_step'] })
  async price(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: PriceDto) { return full(me, await this.bookings.setPrice(me, id, b.carrierHalalasPerVehicle)); }

  @Post(':id/cancel') @Allow(...SHIPPER, ...STAFF) @Needs('bookings:delete')
  @Doc({ summary: 'Cancel a booking and its orders', details: 'Shippers can cancel until the first package is scanned, staff until the truck leaves.', returns: BookingDto, errors: ['not_found', 'wrong_step', 'scan_started'] })
  async cancel(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: CancelDto) { return full(me, await this.bookings.cancel(me, id, b.reason)); }
}
