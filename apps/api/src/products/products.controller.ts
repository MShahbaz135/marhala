import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, Me, mustEdit, Needs, OnBehalf, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { halalas, IdParam, name, pageOf, pageQuery, time, toPage, uuid } from '../common/dto';
import { productUnit } from '../db/schema';
import { ProductsService } from './products';

const sku = z.string().trim().toUpperCase().pipe(z.string().min(1).max(64)).meta({ type: 'string', example: 'PUMP-01' });
const unit = z.enum(productUnit.enumValues);
const fields = z.object({
  categoryId: uuid.nullable().optional(), unit: unit.optional(),
  sku, nameEn: name, nameAr: name, barcode: z.string().trim().min(1).max(64).nullable().optional(),
  unitPriceHalalas: halalas, weightGrams: z.int().min(1).max(100_000_000).nullable().optional(), isActive: z.boolean().describe('`false` archives, `true` restores'),
});
class NewProductDto extends createZodDto(fields.extend({ unitPriceHalalas: halalas.default(0), isActive: z.boolean().default(true) })) {}
class ProductEditDto extends createZodDto(fields.partial()) {}

const product = z.object({
  id: uuid, categoryId: uuid.nullable(), unit, sku: z.string(), nameEn: z.string(), nameAr: z.string(), barcode: z.string().nullable(), unitPriceHalalas: halalas,
  weightGrams: z.int().nullable(), isActive: z.boolean(), createdAt: time,
});
class ProductDto extends createZodDto(product) {}
class ProductPageDto extends createZodDto(pageOf(product)) {}
class ProductQuery extends createZodDto(pageQuery.extend({
  cursor: uuid.optional(), categoryId: uuid.optional(), search: z.string().trim().max(100).optional(),
  archived: z.enum(['true', 'false']).default('false').transform((v) => v === 'true').describe('`true` shows only archived products'),
})) {}
class ImportDto extends createZodDto(z.object({
  csv: z.string().refine((v) => Buffer.byteLength(v) <= 1_048_576, 'At most 1 MB').describe('Header: sku,nameEn,nameAr,barcode,unitPriceSar,weightKg, optionally followed by unit,category (English name)'),
})) {}
class ImportResultDto extends createZodDto(z.object({ created: z.int(), updated: z.int() })) {}

const view = (p: Awaited<ReturnType<ProductsService['get']>>) => ({
  id: p.id, categoryId: p.categoryId, unit: p.unit, sku: p.sku, nameEn: p.nameEn, nameAr: p.nameAr, barcode: p.barcode, unitPriceHalalas: p.unitPriceHalalas,
  weightGrams: p.weightGrams, isActive: p.isActive, createdAt: p.createdAt,
});

@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(private products: ProductsService) {}

  @Get() @Allow(...SHIPPER, ...STAFF) @Needs('products:read', 'bookings:write') @OnBehalf('shipper')
  @Doc({ summary: 'My products', returns: ProductPageDto, errors: ['validation', 'company_not_approved'] })
  async list(@Me() me: Actor, @Query() q: ProductQuery) { return toPage(await this.products.list(me.companyId!, q), q.limit, (p) => p.id, view); }

  @Get(':id') @Allow(...SHIPPER, ...STAFF) @Needs('products:read', 'bookings:write') @OnBehalf('shipper')
  @Doc({ summary: 'One product', returns: ProductDto, errors: ['not_found', 'company_not_approved'] })
  async get(@Me() me: Actor, @Param() { id }: IdParam) { return view(await this.products.get(me.companyId!, id)); }

  @Post() @Allow(...SHIPPER, ...STAFF) @Needs('products:write') @OnBehalf('shipper', { log: ['product_added', 'product'] })
  @Doc({ summary: 'Add a product', returns: ProductDto, status: 201, errors: ['validation', 'already_exists', 'company_not_approved'] })
  async create(@Me() me: Actor, @Body() b: NewProductDto) { return view(await this.products.create(me.companyId!, b)); }

  @Post('import') @Allow(...SHIPPER, ...STAFF) @Needs('products:write') @OnBehalf('shipper', { log: ['products_imported', 'company'] })
  @Doc({ summary: 'Add or change many products from CSV', details: 'Matched by SKU. When any row is wrong, nothing is saved. At most 2000 rows.', returns: ImportResultDto, errors: ['validation', 'company_not_approved'] })
  import(@Me() me: Actor, @Body() b: ImportDto) { return this.products.import(me.companyId!, b.csv); }

  @Patch(':id') @Allow(...SHIPPER, ...STAFF) @Needs('products:write', 'products:delete') @OnBehalf('shipper', { log: ['product_changed', 'product'] })
  @Doc({ summary: 'Change, archive or restore a product', returns: ProductDto, errors: ['validation', 'not_found', 'already_exists', 'company_not_approved'] })
  async update(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: ProductEditDto) { mustEdit(me, 'products', b); return view(await this.products.update(me.companyId!, id, b)); }
}
