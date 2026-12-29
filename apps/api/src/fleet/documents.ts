import { Body, Controller, Delete, Get, Injectable, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, eq, sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, CARRIER, Me, Needs, OnBehalf, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { IdParam, isoDate, OkDto, time, uuid } from '../common/dto';
import { AppError } from '../common/errors';
import { todayInRiyadh } from '../common/numbers';
import { Db } from '../db';
import { fleetDocuments } from '../db/schema';
import { FilesService } from '../files/files';
import { readSettings } from '../settings/settings';
import { FleetService } from './fleet';

const KINDS = ['driving_licence', 'id_card', 'registration', 'insurance', 'periodic_inspection', 'other'] as const;
type NewDocument = { kind: (typeof KINDS)[number]; fileId: string; expiresOn?: string };
type Owner = { type: 'driver' | 'vehicle'; id: string };
type Expiring = { kind: string; ownerType: 'driver' | 'vehicle' | 'company'; ownerId: string; ownerName: string; ownerNameAr: string | null; companyId: string; companyNameEn: string; companyNameAr: string; expiresOn: string };

@Injectable()
export class FleetDocumentsService {
  constructor(private db: Db, private fleet: FleetService, private files: FilesService) {}

  async list(actor: Actor, owner: Owner) {
    await this.mustSee(actor, owner);
    const column = owner.type === 'driver' ? fleetDocuments.driverId : fleetDocuments.vehicleId;
    return this.db.q.select().from(fleetDocuments).where(eq(column, owner.id)).orderBy(sql`${fleetDocuments.createdAt} desc`, fleetDocuments.id);
  }

  async add(actor: Actor, owner: Owner, input: NewDocument) {
    await this.mustSee(actor, owner);
    return this.db.tx(async (tx) => {
      await this.files.mustOwn(tx, actor, [input.fileId], false);
      const whose = owner.type === 'driver' ? { driverId: owner.id } : { vehicleId: owner.id };
      const [saved] = await tx.insert(fleetDocuments).values({ ...input, ...whose, companyId: actor.companyId! }).returning();
      return saved!;
    });
  }

  async remove(actor: Actor, id: string) {
    const gone = await this.db.q.delete(fleetDocuments).where(and(eq(fleetDocuments.id, id), eq(fleetDocuments.companyId, actor.companyId!))).returning({ id: fleetDocuments.id });
    if (!gone.length) throw new AppError('not_found');
  }

  /** Expired, or expiring within the warning days. A newer paper of the same kind replaces the old one. Drivers and vehicles that are switched off are left out. */
  async expiring(actor: Actor) {
    const { documentAlertDays } = await readSettings(this.db.q);
    const today = todayInRiyadh();
    const mine = actor.group === 'staff' ? sql`true` : sql`x."companyId" = ${actor.companyId}`;
    const { rows } = await this.db.q.execute<Expiring>(sql`
      select x.*, x."expiresOn"::text as "expiresOn", c.name_en as "companyNameEn", c.name_ar as "companyNameAr" from (
        select 'driving_licence' as kind, 'driver' as "ownerType", id as "ownerId", full_name as "ownerName", null as "ownerNameAr", company_id as "companyId", license_expires_on as "expiresOn" from drivers where is_active
        union all
        select 'registration', 'vehicle', id, plate, null, company_id, registration_expires_on from vehicles where is_active
        union all
        select f.kind, case when f.driver_id is null then 'vehicle' else 'driver' end, coalesce(f.driver_id, f.vehicle_id), coalesce(d.full_name, v.plate), null, f.company_id, f.expires_on
          from fleet_documents f left join drivers d on d.id = f.driver_id left join vehicles v on v.id = f.vehicle_id where coalesce(d.is_active, v.is_active)
            and not exists (select 1 from fleet_documents n where n.kind = f.kind and n.driver_id is not distinct from f.driver_id and n.vehicle_id is not distinct from f.vehicle_id and n.created_at > f.created_at)
        union all
        select cd.kind, 'company', co.id, co.name_en, co.name_ar, co.id, cd.expires_on from company_documents cd join companies co on co.id = cd.company_id
          where not exists (select 1 from company_documents n where n.kind = cd.kind and n.company_id = cd.company_id and n.created_at > cd.created_at)
      ) x join companies c on c.id = x."companyId"
      where x."expiresOn" <= ${today}::date + ${documentAlertDays}::int and ${mine}
      order by x."expiresOn", x."ownerId", x.kind`);
    const ar = actor.locale === 'ar';
    return rows.map((r) => ({
      kind: r.kind, ownerType: r.ownerType, ownerId: r.ownerId, ownerName: (ar && r.ownerNameAr) || r.ownerName,
      companyId: r.companyId, companyName: ar ? r.companyNameAr : r.companyNameEn, expiresOn: r.expiresOn, expired: r.expiresOn < today,
    }));
  }

  /** Throws 404 when the driver or vehicle belongs to another company. */
  private async mustSee(actor: Actor, owner: Owner) { await this.fleet[owner.type](actor, owner.id); }
}

const document = z.object({ id: uuid, kind: z.string(), fileId: uuid, expiresOn: z.string().nullable(), createdAt: time });
class FleetDocumentDto extends createZodDto(document) {}
class FleetDocumentListDto extends createZodDto(z.object({ items: z.array(document) })) {}
class NewFleetDocumentDto extends createZodDto(z.object({ kind: z.enum(KINDS), fileId: uuid, expiresOn: isoDate.optional() })) {}
class ExpiringDto extends createZodDto(z.object({ items: z.array(z.object({
  kind: z.string(), ownerType: z.enum(['driver', 'vehicle', 'company']), ownerId: uuid, ownerName: z.string(), companyId: uuid,
  companyName: z.string().describe('In the language of the reader'), expiresOn: z.string(), expired: z.boolean(),
})) })) {}

const view = (d: typeof fleetDocuments.$inferSelect) => ({ id: d.id, kind: d.kind, fileId: d.fileId, expiresOn: d.expiresOn, createdAt: d.createdAt });

@ApiTags('Fleet')
@Controller()
export class FleetDocumentsController {
  constructor(private documents: FleetDocumentsService) {}

  @Get('drivers/:id/documents') @Allow(...CARRIER, ...STAFF) @Needs('fleet:read') @OnBehalf('carrier', { optional: true })
  @Doc({ summary: 'Documents of a driver', returns: FleetDocumentListDto, errors: ['not_found', 'company_not_approved'] })
  async driverList(@Me() me: Actor, @Param() { id }: IdParam) { return { items: (await this.documents.list(me, { type: 'driver', id })).map(view) }; }

  @Post('drivers/:id/documents') @Allow(...CARRIER, ...STAFF) @Needs('fleet:write') @OnBehalf('carrier', { log: ['driver_paper_added', 'driver'] })
  @Doc({ summary: 'Add a driver document', details: 'Upload the file first with `POST /v1/files`.', returns: FleetDocumentDto, status: 201, errors: ['validation', 'not_found', 'company_not_approved'] })
  async addToDriver(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: NewFleetDocumentDto) { return view(await this.documents.add(me, { type: 'driver', id }, b)); }

  @Get('vehicles/:id/documents') @Allow(...CARRIER, ...STAFF) @Needs('fleet:read') @OnBehalf('carrier', { optional: true })
  @Doc({ summary: 'Documents of a vehicle', returns: FleetDocumentListDto, errors: ['not_found', 'company_not_approved'] })
  async vehicleList(@Me() me: Actor, @Param() { id }: IdParam) { return { items: (await this.documents.list(me, { type: 'vehicle', id })).map(view) }; }

  @Post('vehicles/:id/documents') @Allow(...CARRIER, ...STAFF) @Needs('fleet:write') @OnBehalf('carrier', { log: ['vehicle_paper_added', 'vehicle'] })
  @Doc({ summary: 'Add a vehicle document', details: 'Upload the file first with `POST /v1/files`.', returns: FleetDocumentDto, status: 201, errors: ['validation', 'not_found', 'company_not_approved'] })
  async addToVehicle(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: NewFleetDocumentDto) { return view(await this.documents.add(me, { type: 'vehicle', id }, b)); }

  @Delete('fleet-documents/:id') @Allow(...CARRIER, ...STAFF) @Needs('fleet:delete') @OnBehalf('carrier', { log: ['fleet_paper_removed', 'company'] })
  @Doc({ summary: 'Remove a driver or vehicle document', returns: OkDto, errors: ['not_found', 'company_not_approved'] })
  async remove(@Me() me: Actor, @Param() { id }: IdParam) { await this.documents.remove(me, id); return { ok: true }; }

  @Get('documents/expiring') @Allow(...CARRIER, ...STAFF) @Needs('fleet:read') @OnBehalf('carrier', { optional: true })
  @Doc({ summary: 'Expired and soon expiring documents', details: 'Carriers see their own, staff everything. Oldest first.', returns: ExpiringDto, errors: ['company_not_approved'] })
  async expiring(@Me() me: Actor) { return { items: await this.documents.expiring(me) }; }
}
