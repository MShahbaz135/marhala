import { Body, Controller, Delete, Get, Injectable, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, eq } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, Me, Needs, OnBehalf, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { IdParam, name, OkDto, uuid } from '../common/dto';
import { AppError } from '../common/errors';
import { Db } from '../db';
import { productCategories } from '../db/schema';

type Names = { nameEn: string; nameAr: string };
const view = (c: typeof productCategories.$inferSelect) => ({ id: c.id, nameEn: c.nameEn, nameAr: c.nameAr });

@Injectable()
export class CategoriesService {
  constructor(private db: Db) {}

  list(companyId: string) {
    return this.db.q.select().from(productCategories).where(eq(productCategories.companyId, companyId)).orderBy(productCategories.nameEn, productCategories.id);
  }

  async create(companyId: string, input: Names) {
    const [category] = await this.db.q.insert(productCategories).values({ ...input, companyId }).returning();
    return category!;
  }

  async update(companyId: string, id: string, edit: Partial<Names>) {
    const [category] = Object.values(edit).some((v) => v !== undefined)
      ? await this.db.q.update(productCategories).set(edit).where(this.own(companyId, id)).returning()
      : await this.db.q.select().from(productCategories).where(this.own(companyId, id));
    if (!category) throw new AppError('not_found');
    return category;
  }

  /** Its products stay, without a category. */
  async remove(companyId: string, id: string) {
    const gone = await this.db.q.delete(productCategories).where(this.own(companyId, id)).returning({ id: productCategories.id });
    if (!gone.length) throw new AppError('not_found');
  }

  private own(companyId: string, id: string) { return and(eq(productCategories.id, id), eq(productCategories.companyId, companyId)); }
}

const category = z.object({ id: uuid, nameEn: z.string(), nameAr: z.string() });
class CategoryDto extends createZodDto(category) {}
class CategoryListDto extends createZodDto(z.object({ items: z.array(category) })) {}
class NewCategoryDto extends createZodDto(z.object({ nameEn: name, nameAr: name })) {}
class CategoryEditDto extends createZodDto(z.object({ nameEn: name, nameAr: name }).partial()) {}

@ApiTags('Products')
@Controller('product-categories')
export class CategoriesController {
  constructor(private categories: CategoriesService) {}

  @Get() @Allow(...SHIPPER, ...STAFF) @Needs('products:read', 'bookings:write') @OnBehalf('shipper')
  @Doc({ summary: 'My product categories', returns: CategoryListDto, errors: ['company_not_approved'] })
  async list(@Me() me: Actor) { return { items: (await this.categories.list(me.companyId!)).map(view) }; }

  @Post() @Allow(...SHIPPER, ...STAFF) @Needs('products:write') @OnBehalf('shipper', { log: ['categories_changed', 'company'] })
  @Doc({ summary: 'Add a product category', returns: CategoryDto, status: 201, errors: ['validation', 'already_exists', 'company_not_approved'] })
  async create(@Me() me: Actor, @Body() b: NewCategoryDto) { return view(await this.categories.create(me.companyId!, b)); }

  @Patch(':id') @Allow(...SHIPPER, ...STAFF) @Needs('products:write') @OnBehalf('shipper', { log: ['categories_changed', 'company'] })
  @Doc({ summary: 'Rename a product category', returns: CategoryDto, errors: ['validation', 'not_found', 'already_exists', 'company_not_approved'] })
  async update(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: CategoryEditDto) { return view(await this.categories.update(me.companyId!, id, b)); }

  @Delete(':id') @Allow(...SHIPPER, ...STAFF) @Needs('products:delete') @OnBehalf('shipper', { log: ['categories_changed', 'company'] })
  @Doc({ summary: 'Delete a product category', details: 'Its products stay, without a category.', returns: OkDto, errors: ['not_found', 'company_not_approved'] })
  async remove(@Me() me: Actor, @Param() { id }: IdParam) { await this.categories.remove(me.companyId!, id); return { ok: true }; }
}
