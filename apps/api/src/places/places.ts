import { Body, Controller, Delete, Get, Injectable, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, eq } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, Me, Needs, OnBehalf, Public, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { IdParam, lat, lng, name, OkDto, pageOf, pageQuery, phone, point, time, toPage, uuid } from '../common/dto';
import { AppError } from '../common/errors';
import { mustCity, newest, olderThan, searchIn } from '../companies/companies';
import { readSettings } from '../settings/settings';
import { readLocations } from './import';
import { Db } from '../db';
import { cities, locations } from '../db/schema';

type Location = typeof locations.$inferSelect;
type NewLocation = Omit<typeof locations.$inferInsert, 'id' | 'companyId' | 'isActive' | 'createdAt' | 'innerRadiusM' | 'outerRadiusM'> & { innerRadiusM?: number; outerRadiusM?: number };

function checkRadius(inner: number, outer: number) {
  if (outer <= inner) throw new AppError('validation', [{ field: 'outerRadiusM', problem: 'Must be larger than the inner radius' }]);
}

@Injectable()
export class PlacesService {
  constructor(private db: Db) {}

  cities() { return this.db.q.select().from(cities).orderBy(cities.nameEn); }

  list(companyId: string, q: { cursor?: string; limit: number; search?: string; cityId?: number }) {
    return this.db.q.select().from(locations)
      .where(and(this.own(companyId), q.cityId ? eq(locations.cityId, q.cityId) : undefined, searchIn(q.search, locations.name, locations.address), olderThan(locations, q.cursor)))
      .orderBy(...newest(locations)).limit(q.limit + 1);
  }

  async get(companyId: string, id: string) {
    const [location] = await this.db.q.select().from(locations).where(and(eq(locations.id, id), this.own(companyId)));
    if (!location) throw new AppError('not_found');
    return location;
  }

  async create(companyId: string, input: NewLocation) {
    const defaults = await readSettings(this.db.q);
    const radii = { innerRadiusM: input.innerRadiusM ?? defaults.innerRadiusM, outerRadiusM: input.outerRadiusM ?? defaults.outerRadiusM };
    checkRadius(radii.innerRadiusM, radii.outerRadiusM);
    await mustCity(this.db, input.cityId);
    const [location] = await this.db.q.insert(locations).values({ ...input, ...radii, companyId }).returning();
    return location!;
  }

  /** One statement, so either every row is saved or none. */
  async import(companyId: string, csv: string) {
    const list = readLocations(csv, await this.db.q.select().from(cities));
    if (!list.length) return { created: 0 };
    const { innerRadiusM, outerRadiusM } = await readSettings(this.db.q);
    await this.db.q.insert(locations).values(list.map((l) => ({ ...l, companyId, innerRadiusM, outerRadiusM })));
    return { created: list.length };
  }

  async update(companyId: string, id: string, edit: Partial<NewLocation>) {
    return this.db.tx(async (tx) => {
      // Locked, so two changes of one radius each cannot leave the pair wrong.
      const [location] = await tx.select().from(locations).where(and(eq(locations.id, id), this.own(companyId))).for('update');
      if (!location) throw new AppError('not_found');
      if (!Object.values(edit).some((v) => v !== undefined)) return location;
      checkRadius(edit.innerRadiusM ?? location.innerRadiusM, edit.outerRadiusM ?? location.outerRadiusM);
      if (edit.cityId) await mustCity(tx, edit.cityId);
      const [saved] = await tx.update(locations).set(edit).where(eq(locations.id, id)).returning();
      return saved!;
    });
  }

  /** The row stays, because old bookings point to it. */
  async remove(companyId: string, id: string) {
    const gone = await this.db.q.update(locations).set({ isActive: false }).where(and(eq(locations.id, id), this.own(companyId))).returning({ id: locations.id });
    if (!gone.length) throw new AppError('not_found');
  }

  private own(companyId: string) { return and(eq(locations.companyId, companyId), eq(locations.isActive, true)); }
}

const radius = z.int().min(50).max(10_000);
const outerRadius = z.int().min(51).max(100_000);
const fields = z.object({
  name, address: z.string().trim().min(2).max(300), cityId: z.int().positive(), lat, lng, innerRadiusM: radius, outerRadiusM: outerRadius,
  polygon: z.array(point).min(3).max(100).nullable().optional(), contactName: name.nullable().optional(), contactPhone: phone.nullable().optional(),
});
class NewLocationDto extends createZodDto(fields.extend({ innerRadiusM: radius.optional().describe('From the settings when left out'), outerRadiusM: outerRadius.optional().describe('From the settings when left out') })) {}
class PlaceImportDto extends createZodDto(z.object({
  csv: z.string().refine((v) => Buffer.byteLength(v) <= 1_048_576, 'At most 1 MB').describe('Header: name,address,city,lat,lng,contactName,contactPhone. `city` is the English or Arabic name'),
})) {}
class PlaceImportResultDto extends createZodDto(z.object({ created: z.int() })) {}
// Built from the fields without defaults, or a change of the name would also reset the radii.
class LocationEditDto extends createZodDto(fields.partial()) {}

const location = z.object({
  id: uuid, name: z.string(), address: z.string(), cityId: z.int(), lat: z.number(), lng: z.number(), innerRadiusM: z.int(), outerRadiusM: z.int(),
  polygon: z.array(point).nullable(), contactName: z.string().nullable(), contactPhone: z.string().nullable(), createdAt: time,
});
class LocationDto extends createZodDto(location) {}
class LocationPageDto extends createZodDto(pageOf(location)) {}
class LocationQuery extends createZodDto(pageQuery.extend({ cursor: uuid.optional(), search: z.string().trim().max(100).optional(), cityId: z.coerce.number().int().positive().optional() })) {}
class CityListDto extends createZodDto(z.object({ items: z.array(z.object({ id: z.int(), nameEn: z.string(), nameAr: z.string(), lat: z.number(), lng: z.number() })) })) {}

const view = (l: Location) => ({
  id: l.id, name: l.name, address: l.address, cityId: l.cityId, lat: l.lat, lng: l.lng, innerRadiusM: l.innerRadiusM, outerRadiusM: l.outerRadiusM,
  polygon: l.polygon, contactName: l.contactName, contactPhone: l.contactPhone, createdAt: l.createdAt,
});

@ApiTags('Places')
@Controller()
export class PlacesController {
  constructor(private places: PlacesService) {}

  @Get('cities') @Public()
  @Doc({ summary: 'All cities', returns: CityListDto })
  async cities() { return { items: await this.places.cities() }; }

  @Get('locations') @Allow(...SHIPPER, ...STAFF) @Needs('places:read', 'bookings:write') @OnBehalf('shipper')
  @Doc({ summary: 'My saved locations', returns: LocationPageDto, errors: ['validation', 'company_not_approved'] })
  async list(@Me() me: Actor, @Query() q: LocationQuery) { return toPage(await this.places.list(me.companyId!, q), q.limit, (l) => l.id, view); }

  @Get('locations/:id') @Allow(...SHIPPER, ...STAFF) @Needs('places:read', 'bookings:write') @OnBehalf('shipper')
  @Doc({ summary: 'One location', returns: LocationDto, errors: ['not_found', 'company_not_approved'] })
  async get(@Me() me: Actor, @Param() { id }: IdParam) { return view(await this.places.get(me.companyId!, id)); }

  @Post('locations') @Allow(...SHIPPER, ...STAFF) @Needs('places:write') @OnBehalf('shipper', { log: ['place_added', 'location'] })
  @Doc({ summary: 'Save a location', returns: LocationDto, status: 201, errors: ['validation', 'not_found', 'company_not_approved'] })
  async create(@Me() me: Actor, @Body() b: NewLocationDto) { return view(await this.places.create(me.companyId!, b)); }

  @Post('locations/import') @Allow(...SHIPPER, ...STAFF) @Needs('places:write') @OnBehalf('shipper', { log: ['places_imported', 'company'] })
  @Doc({ summary: 'Add many locations from CSV', details: 'When any row is wrong, nothing is saved. At most 2000 rows. The radii come from the settings.', returns: PlaceImportResultDto, errors: ['validation', 'company_not_approved'] })
  import(@Me() me: Actor, @Body() b: PlaceImportDto) { return this.places.import(me.companyId!, b.csv); }

  @Patch('locations/:id') @Allow(...SHIPPER, ...STAFF) @Needs('places:write') @OnBehalf('shipper', { log: ['place_changed', 'location'] })
  @Doc({ summary: 'Change a location', details: 'Old orders keep their own copy.', returns: LocationDto, errors: ['validation', 'not_found', 'company_not_approved'] })
  async update(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: LocationEditDto) { return view(await this.places.update(me.companyId!, id, b)); }

  @Delete('locations/:id') @Allow(...SHIPPER, ...STAFF) @Needs('places:delete') @OnBehalf('shipper', { log: ['place_removed', 'location'] })
  @Doc({ summary: 'Remove a location', details: 'It leaves the list and cannot be booked. Old orders keep their copy.', returns: OkDto, errors: ['not_found', 'company_not_approved'] })
  async remove(@Me() me: Actor, @Param() { id }: IdParam) { await this.places.remove(me.companyId!, id); return { ok: true }; }
}
