import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiProduces, ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, CARRIER, Me, Needs, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { halalas, isoDate, pageOf, pageQuery, time, toPage, uuid } from '../common/dto';
import { orderKind, orderStatus } from '../db/schema';
import { ReportsService } from './reports';

const period = z.object({
  from: isoDate.optional().describe('First day in Riyadh. Without it, 30 days up to `to`'), to: isoDate.optional().describe('Last day in Riyadh. Without it, today'),
  companyId: uuid.optional().describe('Only orders with this shipper or carrier'),
});
const filters = period.extend({ status: z.enum(orderStatus.enumValues).optional() });
class OrdersQuery extends createZodDto(pageQuery.extend(filters.shape)) {}
class CsvQuery extends createZodDto(filters) {}
class SummaryQuery extends createZodDto(period) {}

const company = z.object({ id: uuid, nameEn: z.string(), nameAr: z.string() });
const price = z.object({
  carrierHalalas: halalas.nullable(), marginHalalas: halalas.nullable(), freightHalalas: halalas.nullable(), vatHalalas: halalas.nullable(), totalHalalas: halalas.nullable(),
}).describe('Carriers see only the carrier amount, shippers freight, VAT and total, staff everything');
const row = z.object({
  id: uuid, number: z.string(), booking: z.string(), shipper: company, carrier: company.nullable(), driver: z.string().nullable(), plate: z.string().nullable(),
  from: z.string(), to: z.string(), stops: z.int(), kind: z.enum(orderKind.enumValues), status: z.enum(orderStatus.enumValues),
  createdAt: time, completedAt: time.nullable(), packages: z.int(), delivered: z.int(), price,
});
const names = z.object({ nameEn: z.string(), nameAr: z.string() });
class ReportPageDto extends createZodDto(pageOf(row)) {}
class SummaryDto extends createZodDto(z.object({
  orders: z.object({ total: z.int(), byStatus: z.record(z.string(), z.int()) }),
  packages: z.object({ delivered: z.int(), returned: z.int().describe('Packages on return orders'), missing: z.int() }),
  drivers: z.int().describe('Different drivers'), money: price,
  topRoutes: z.array(z.object({ from: names, to: names, orders: z.int() })),
})) {}

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(private reports: ReportsService) {}

  @Get('orders') @Allow(...STAFF, ...SHIPPER, ...CARRIER) @Needs('reports:read')
  @Doc({ summary: 'Orders of a period', details: 'By the day the order was made. Newest first, at most 366 days.', returns: ReportPageDto, errors: ['validation', 'forbidden', 'company_not_approved'] })
  async orders(@Me() me: Actor, @Query() q: OrdersQuery) { return toPage(await this.reports.orders(me, q), q.limit, (r) => r.number, (r) => this.reports.row(me, r)); }

  @Get('orders.csv') @Allow(...STAFF, ...SHIPPER, ...CARRIER) @Needs('reports:read')
  @ApiProduces('text/csv') @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="orders.csv"')
  @Doc({ summary: 'The same as a spreadsheet file', returns: String, errors: ['validation', 'forbidden', 'company_not_approved'] })
  async csv(@Me() me: Actor, @Query() q: CsvQuery) { return this.reports.csv(me, await this.reports.all(me, q)); }

  @Get('summary') @Allow(...STAFF, ...SHIPPER, ...CARRIER) @Needs('reports:read')
  @Doc({ summary: 'Totals of a period', returns: SummaryDto, errors: ['validation', 'forbidden', 'company_not_approved'] })
  summary(@Me() me: Actor, @Query() q: SummaryQuery) { return this.reports.summary(me, q); }
}
