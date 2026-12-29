import { Controller, Get, Injectable, Param, Query, StreamableFile } from '@nestjs/common';
import { ApiProduces, ApiTags } from '@nestjs/swagger';
import { and, desc, eq, sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { priceView, showPrice } from '../bookings/bookings.controller';
import { Actor, Allow, CARRIER, Me, Needs, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { IdParam, pageOf, pageQuery, time, toPage, uuid } from '../common/dto';
import { AppError } from '../common/errors';
import { bookingNo, orderNo } from '../common/numbers';
import { Db } from '../db';
import { bookings, bookingStops, companies, invoices, orderKind, orders } from '../db/schema';
import { FilesService } from '../files/files';
import { OrdersService } from '../orders/orders.service';
import { distanceM } from '../tracking/geo';
import { invoice, invoiceNo, labels, transportDocument, tripReport } from './papers';

@Injectable()
export class DocumentsService {
  constructor(private db: Db, private orders: OrdersService, private files: FilesService) {}

  async labels(actor: Actor, id: string) { return labels(await this.orders.detail(actor, id)); }
  async transport(actor: Actor, id: string) { return transportDocument(await this.orders.detail(actor, id)); }
  async report(actor: Actor, id: string) {
    const d = await this.orders.detail(actor, id);
    const images = await Promise.all(d.proofs.slice(0, 24).map(async (p) => {
      const { stream } = await this.files.open(actor, p.fileId);
      const parts: Buffer[] = [];
      for await (const x of stream) parts.push(x as Buffer);
      return { stopId: p.stopId, kind: p.kind, content: Buffer.concat(parts) };
    }));
    const { rows } = await this.db.q.execute<{ lat: number; lng: number }>(sql`select lat, lng from tracking.pings where order_id = ${id} and not suspicious order by recorded_at`);
    const metres = rows.reduce((sum, p, n) => n ? sum + distanceM(rows[n - 1]!, p) : 0, 0);
    return tripReport(d, await this.orders.timeline(actor, id), images, Math.round(metres / 1000));
  }

  private mine(actor: Actor) { return actor.group === 'staff' ? undefined : eq(actor.group === 'shipper' ? invoices.shipperId : invoices.carrierId, actor.companyId!); }
  list(actor: Actor, q: { cursor?: string; limit: number }) {
    return this.db.q.select({ i: invoices, bookingNumber: bookings.number, orderNumber: orders.number, shipper: companies.nameEn, shipperAr: companies.nameAr })
      .from(invoices).innerJoin(bookings, eq(bookings.id, invoices.bookingId)).innerJoin(companies, eq(companies.id, invoices.shipperId)).leftJoin(orders, eq(orders.id, invoices.orderId))
      .where(and(this.mine(actor), q.cursor ? sql`${invoices.number} < ${Number(q.cursor) || 0}` : undefined)).orderBy(desc(invoices.number)).limit(q.limit + 1);
  }
  async invoice(actor: Actor, id: string) {
    const [i] = await this.db.q.select().from(invoices).where(and(eq(invoices.id, id), this.mine(actor)));
    if (!i) throw new AppError('not_found');
    const [[booking], stops, list, [shipper], [carrier]] = await Promise.all([
      this.db.q.select().from(bookings).where(eq(bookings.id, i.bookingId)),
      this.db.q.select().from(bookingStops).where(eq(bookingStops.bookingId, i.bookingId)).orderBy(bookingStops.seq),
      this.db.q.select().from(orders).where(i.orderId ? eq(orders.id, i.orderId) : and(eq(orders.bookingId, i.bookingId), eq(orders.kind, 'delivery'))).orderBy(orders.number),
      this.db.q.select().from(companies).where(eq(companies.id, i.shipperId)), this.db.q.select().from(companies).where(eq(companies.id, i.carrierId)),
    ]);
    return invoice({ ...i, bookingNumber: booking!.number, orderNumbers: list.map((o) => orderNo(o.number)), route: stops.map((s) => s.name).join('  >  '), vehicles: i.orderId ? 1 : booking!.vehicleCount, shipper: shipper!, carrier: carrier! }, actor.group as 'shipper');
  }
}

class InvoicePageDto extends createZodDto(pageOf(z.object({
  id: uuid, number: z.string().meta({ example: 'INV-000012' }), kind: z.enum(orderKind.enumValues), bookingId: uuid, bookingNumber: z.string(), orderNumber: z.string().nullable().describe('Only for a return'), shipperEn: z.string(), shipperAr: z.string(), issuedAt: time, price: priceView,
}))) {}
class PageQuery extends createZodDto(pageQuery) {}
const pdf = (content: Buffer, name: string) => new StreamableFile(content, { type: 'application/pdf', disposition: `inline; filename="${name}.pdf"` });

@ApiTags('Documents')
@Controller()
export class DocumentsController {
  constructor(private documents: DocumentsService) {}

  @Get('orders/:id/labels.pdf') @Allow(...SHIPPER, ...STAFF) @Needs('orders:read') @ApiProduces('application/pdf')
  @Doc({ summary: 'Shipping labels', details: 'One 100 × 150 mm label with a Code 128 barcode for each package, in English and Arabic.', returns: String, errors: ['not_found'] })
  async labels(@Me() me: Actor, @Param() { id }: IdParam) { return pdf(await this.documents.labels(me, id), 'labels'); }

  @Get('orders/:id/transport.pdf') @Allow(...SHIPPER, ...CARRIER, ...STAFF, 'driver') @Needs('orders:read') @ApiProduces('application/pdf')
  @Doc({ summary: 'Transport document', details: 'The paper that travels with the truck.', returns: String, errors: ['not_found'] })
  async transport(@Me() me: Actor, @Param() { id }: IdParam) { return pdf(await this.documents.transport(me, id), 'transport'); }

  @Get('orders/:id/report.pdf') @Allow(...SHIPPER, ...CARRIER, ...STAFF) @Needs('orders:read') @ApiProduces('application/pdf')
  @Doc({ summary: 'Trip report', details: 'Times, distance, the outcome of every package, photos and signatures.', returns: String, errors: ['not_found'] })
  async report(@Me() me: Actor, @Param() { id }: IdParam) { return pdf(await this.documents.report(me, id), 'trip-report'); }

  @Get('invoices') @Allow(...SHIPPER, ...CARRIER, ...STAFF) @Needs('invoices:read')
  @Doc({ summary: 'My invoices, newest first', details: 'Made when a booking is finished, and for a return with a price. Carriers see only their own pay.', returns: InvoicePageDto })
  async list(@Me() me: Actor, @Query() q: PageQuery) {
    return toPage(await this.documents.list(me, q), q.limit, (r) => r.i.number, ({ i, ...r }) => ({ id: i.id, number: invoiceNo(i.number), kind: i.kind, bookingId: i.bookingId, bookingNumber: bookingNo(r.bookingNumber), orderNumber: r.orderNumber === null ? null : orderNo(r.orderNumber), shipperEn: r.shipper, shipperAr: r.shipperAr, issuedAt: i.issuedAt, price: showPrice(me, i) }));
  }

  @Get('invoices/:id/pdf') @Allow(...SHIPPER, ...CARRIER, ...STAFF) @Needs('invoices:read') @ApiProduces('application/pdf')
  @Doc({ summary: 'Invoice, or the payment statement of a carrier', returns: String, errors: ['not_found'] })
  async invoice(@Me() me: Actor, @Param() { id }: IdParam) { return pdf(await this.documents.invoice(me, id), 'invoice'); }
}
