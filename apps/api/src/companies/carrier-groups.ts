import { Body, Controller, Delete, Get, Injectable, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, Me, Needs, OnBehalf, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { IdParam, name, OkDto, uuid } from '../common/dto';
import { AppError } from '../common/errors';
import { Db, Tx } from '../db';
import { carrierGroupMembers, carrierGroups, companies } from '../db/schema';

@Injectable()
export class CarrierGroupsService {
  constructor(private db: Db) {}

  async list(shipperId: string, id?: string) {
    const groups = await this.db.q.select().from(carrierGroups)
      .where(and(eq(carrierGroups.shipperId, shipperId), id ? eq(carrierGroups.id, id) : undefined)).orderBy(carrierGroups.name, carrierGroups.id);
    const members = groups.length ? await this.db.q.select({ groupId: carrierGroupMembers.groupId, id: companies.id, nameEn: companies.nameEn, nameAr: companies.nameAr })
      .from(carrierGroupMembers).innerJoin(companies, eq(companies.id, carrierGroupMembers.carrierId))
      .where(inArray(carrierGroupMembers.groupId, groups.map((g) => g.id))).orderBy(companies.nameEn, companies.id) : [];
    return groups.map((g) => ({ id: g.id, name: g.name, carriers: members.filter((m) => m.groupId === g.id).map(({ id, nameEn, nameAr }) => ({ id, nameEn, nameAr })) }));
  }

  async create(shipperId: string, input: { name: string; carrierIds: string[] }) {
    const id = await this.db.tx(async (tx) => {
      const [group] = await tx.insert(carrierGroups).values({ shipperId, name: input.name }).returning();
      await this.setMembers(tx, group!.id, input.carrierIds);
      return group!.id;
    });
    return (await this.list(shipperId, id))[0]!;
  }

  async update(shipperId: string, id: string, edit: { name?: string; carrierIds?: string[] }) {
    await this.db.tx(async (tx) => {
      // Locked, so two changes of the member list cannot mix.
      const [group] = await tx.select().from(carrierGroups).where(this.own(shipperId, id)).for('update');
      if (!group) throw new AppError('not_found');
      if (edit.name) await tx.update(carrierGroups).set({ name: edit.name }).where(eq(carrierGroups.id, id));
      if (edit.carrierIds) await this.setMembers(tx, id, edit.carrierIds);
    });
    return (await this.list(shipperId, id))[0]!;
  }

  async remove(shipperId: string, id: string) {
    const { rows } = await this.db.q.execute(sql`select 1 from booking_groups g join bookings b on b.id = g.booking_id where g.group_id = ${id} and b.shipper_id = ${shipperId} and b.status in ('open','needs_price') and b.closes_at > now() limit 1`);
    if (rows.length) throw new AppError('in_use'); // otherwise nobody would see that booking any more
    const gone = await this.db.q.delete(carrierGroups).where(this.own(shipperId, id)).returning({ id: carrierGroups.id });
    if (!gone.length) throw new AppError('not_found');
  }

  private own(shipperId: string, id: string) { return and(eq(carrierGroups.id, id), eq(carrierGroups.shipperId, shipperId)); }

  private async setMembers(tx: Tx, groupId: string, carrierIds: string[]) {
    const ids = [...new Set(carrierIds)];
    if (ids.length) {
      const found = await tx.select({ id: companies.id }).from(companies).where(and(inArray(companies.id, ids), eq(companies.kind, 'carrier'), eq(companies.status, 'approved')));
      if (found.length !== ids.length) throw new AppError('not_found', { field: 'carrierIds' });
    }
    await tx.delete(carrierGroupMembers).where(eq(carrierGroupMembers.groupId, groupId));
    if (ids.length) await tx.insert(carrierGroupMembers).values(ids.map((carrierId) => ({ groupId, carrierId })));
  }
}

const carrierIds = z.array(uuid).max(200);
const group = z.object({ id: uuid, name: z.string(), carriers: z.array(z.object({ id: uuid, nameEn: z.string(), nameAr: z.string() })) });
class GroupDto extends createZodDto(group) {}
class GroupListDto extends createZodDto(z.object({ items: z.array(group) })) {}
class NewGroupDto extends createZodDto(z.object({ name, carrierIds: carrierIds.default([]) })) {}
class GroupEditDto extends createZodDto(z.object({ name, carrierIds: carrierIds.describe('The full list: it replaces the old one') }).partial()) {}

@ApiTags('Companies')
@Controller('carrier-groups')
export class CarrierGroupsController {
  constructor(private groups: CarrierGroupsService) {}

  @Get() @Allow(...SHIPPER, ...STAFF) @Needs('companies:read', 'bookings:write') @OnBehalf('shipper')
  @Doc({ summary: 'My carrier groups', returns: GroupListDto, errors: ['company_not_approved'] })
  async list(@Me() me: Actor) { return { items: await this.groups.list(me.companyId!) }; }

  @Post() @Allow(...SHIPPER, ...STAFF) @Needs('companies:write') @OnBehalf('shipper', { log: ['carriers_changed', 'company'] })
  @Doc({ summary: 'Add a carrier group', returns: GroupDto, status: 201, errors: ['validation', 'not_found', 'already_exists', 'company_not_approved'] })
  create(@Me() me: Actor, @Body() b: NewGroupDto) { return this.groups.create(me.companyId!, b); }

  @Patch(':id') @Allow(...SHIPPER, ...STAFF) @Needs('companies:write') @OnBehalf('shipper', { log: ['carriers_changed', 'company'] })
  @Doc({ summary: 'Rename a carrier group or set its carriers', returns: GroupDto, errors: ['validation', 'not_found', 'already_exists', 'company_not_approved'] })
  update(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: GroupEditDto) { return this.groups.update(me.companyId!, id, b); }

  @Delete(':id') @Allow(...SHIPPER, ...STAFF) @Needs('companies:delete') @OnBehalf('shipper', { log: ['carriers_changed', 'company'] })
  @Doc({ summary: 'Delete a carrier group', returns: OkDto, errors: ['not_found', 'in_use', 'company_not_approved'] })
  async remove(@Me() me: Actor, @Param() { id }: IdParam) { await this.groups.remove(me.companyId!, id); return { ok: true }; }
}
