import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, CARRIER, type CompanyRef, Me, mustEdit, Needs, OnBehalf, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { IdParam, isoDate, name, pageOf, pageQuery, phone, time, toPage, uuid, westernDigits } from '../common/dto';
import { todayInRiyadh } from '../common/numbers';
import { vehicleType } from '../db/schema';
import { FleetService } from './fleet';

const notPast = isoDate.refine((d) => d >= todayInRiyadh(), 'This date has passed');
const nationalId = z.string().transform(westernDigits).pipe(z.string().regex(/^[12]\d{9}$/, 'Ten digits, starting with 1 or 2')).meta({ type: 'string', example: '1012345678' });
const licenseNumber = z.string().trim().min(1).max(30);
const plate = z.string().transform((v) => v.trim().replace(/\s+/g, ' ').toUpperCase()).pipe(z.string().min(2).max(20)).meta({ type: 'string', example: 'ABC 1234' });
const capacityKg = z.int().min(100).max(100_000);
const type = z.enum(vehicleType.enumValues);

const company = z.object({ id: uuid, nameEn: z.string(), nameAr: z.string() }).nullable().optional().describe('Only for staff who look at every company');
const driver = z.object({
  id: uuid, companyId: uuid, userId: uuid, fullName: z.string(), phone: z.string(), nationalId: z.string(),
  licenseNumber: z.string(), licenseExpiresOn: z.string(), isActive: z.boolean(), createdAt: time, company,
});
const vehicle = z.object({ id: uuid, companyId: uuid, plate: z.string(), type, capacityKg: z.int(), registrationExpiresOn: z.string(), isActive: z.boolean(), createdAt: time, company });

class DriverDto extends createZodDto(driver) {}
class DriverPageDto extends createZodDto(pageOf(driver)) {}
class AvailableDriversDto extends createZodDto(z.object({ items: z.array(driver.extend({ assignedCount: z.int().describe('Orders waiting for this driver to accept') })) })) {}
class VehicleDto extends createZodDto(vehicle) {}
class VehiclePageDto extends createZodDto(pageOf(vehicle)) {}
class FleetQuery extends createZodDto(pageQuery.extend({
  cursor: uuid.optional(), search: z.string().trim().max(100).optional(), active: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
})) {}
class NewDriverDto extends createZodDto(z.object({
  fullName: name, phone, nationalId, licenseNumber, licenseExpiresOn: notPast, password: z.string().min(10, 'Use at least 10 characters').max(200), locale: z.enum(['en', 'ar']).default('en'),
})) {}
class DriverEditDto extends createZodDto(z.object({ fullName: name, licenseNumber, licenseExpiresOn: notPast, isActive: z.boolean() }).partial()) {}
class NewVehicleDto extends createZodDto(z.object({ plate, type, capacityKg, registrationExpiresOn: notPast })) {}
class VehicleEditDto extends createZodDto(z.object({ plate, type, capacityKg, registrationExpiresOn: notPast, isActive: z.boolean() }).partial()) {}

type DriverRow = Awaited<ReturnType<FleetService['driver']>>;
const viewDriver = (d: DriverRow & { company?: CompanyRef | null }) => ({
  id: d.id, companyId: d.companyId, userId: d.userId, fullName: d.fullName, phone: d.phone, nationalId: d.nationalId,
  licenseNumber: d.licenseNumber, licenseExpiresOn: d.licenseExpiresOn, isActive: d.isActive, createdAt: d.createdAt, company: d.company,
});
type VehicleRow = Awaited<ReturnType<FleetService['vehicle']>>;
const viewVehicle = (v: VehicleRow & { company?: CompanyRef | null }) => ({
  id: v.id, companyId: v.companyId, plate: v.plate, type: v.type, capacityKg: v.capacityKg, registrationExpiresOn: v.registrationExpiresOn, isActive: v.isActive, createdAt: v.createdAt, company: v.company,
});

@ApiTags('Fleet')
@Controller()
export class FleetController {
  constructor(private fleet: FleetService) {}

  @Get('drivers') @Allow(...CARRIER, ...STAFF) @Needs('fleet:read') @OnBehalf('carrier', { optional: true })
  @Doc({ summary: 'Drivers', details: 'Carriers see their own, staff all of them.', returns: DriverPageDto, errors: ['validation', 'company_not_approved'] })
  async drivers(@Me() me: Actor, @Query() q: FleetQuery) { return toPage(await this.fleet.withCompany(me, await this.fleet.drivers(me, q)), q.limit, (d) => d.id, viewDriver); }

  // Before `drivers/:id`, or "available" would be read as an ID.
  @Get('drivers/available') @Allow(...CARRIER, ...STAFF) @Needs('fleet:read', 'orders:write') @OnBehalf('carrier')
  @Doc({ summary: 'Drivers free for a new trip', details: 'Active, with a valid licence and no active order.', returns: AvailableDriversDto, errors: ['company_not_approved'] })
  async available(@Me() me: Actor) { return { items: (await this.fleet.availableDrivers(me)).map((d) => ({ ...viewDriver(d), assignedCount: d.assignedCount })) }; }

  @Get('drivers/:id') @Allow(...CARRIER, ...STAFF) @Needs('fleet:read') @OnBehalf('carrier', { optional: true })
  @Doc({ summary: 'One driver', returns: DriverDto, errors: ['not_found', 'company_not_approved'] })
  async driver(@Me() me: Actor, @Param() { id }: IdParam) { return viewDriver((await this.fleet.withCompany(me, [await this.fleet.driver(me, id)]))[0]!); }

  @Post('drivers') @Allow(...CARRIER, ...STAFF) @Needs('fleet:write') @OnBehalf('carrier', { log: ['driver_added', 'driver'] })
  @Doc({ summary: 'Add a driver', details: 'Also creates the driver\'s sign-in.', returns: DriverDto, status: 201, errors: ['validation', 'already_exists', 'company_not_approved'] })
  async addDriver(@Me() me: Actor, @Body() b: NewDriverDto) { return viewDriver(await this.fleet.addDriver(me, b)); }

  @Patch('drivers/:id') @Allow(...CARRIER, ...STAFF) @Needs('fleet:write', 'fleet:delete') @OnBehalf('carrier', { log: ['driver_changed', 'driver'] })
  @Doc({ summary: 'Change a driver', returns: DriverDto, errors: ['validation', 'not_found', 'driver_busy', 'company_not_approved'] })
  async updateDriver(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: DriverEditDto) { mustEdit(me, 'fleet', b); return viewDriver(await this.fleet.updateDriver(me, id, b)); }

  @Get('vehicles') @Allow(...CARRIER, ...STAFF) @Needs('fleet:read', 'orders:write') @OnBehalf('carrier', { optional: true })
  @Doc({ summary: 'Vehicles', returns: VehiclePageDto, errors: ['validation', 'company_not_approved'] })
  async vehicles(@Me() me: Actor, @Query() q: FleetQuery) { return toPage(await this.fleet.withCompany(me, await this.fleet.vehicles(me, q)), q.limit, (v) => v.id, viewVehicle); }

  @Get('vehicles/:id') @Allow(...CARRIER, ...STAFF) @Needs('fleet:read') @OnBehalf('carrier', { optional: true })
  @Doc({ summary: 'One vehicle', returns: VehicleDto, errors: ['not_found', 'company_not_approved'] })
  async vehicle(@Me() me: Actor, @Param() { id }: IdParam) { return viewVehicle((await this.fleet.withCompany(me, [await this.fleet.vehicle(me, id)]))[0]!); }

  @Post('vehicles') @Allow(...CARRIER, ...STAFF) @Needs('fleet:write') @OnBehalf('carrier', { log: ['vehicle_added', 'vehicle'] })
  @Doc({ summary: 'Add a vehicle', returns: VehicleDto, status: 201, errors: ['validation', 'already_exists', 'company_not_approved'] })
  async addVehicle(@Me() me: Actor, @Body() b: NewVehicleDto) { return viewVehicle(await this.fleet.addVehicle(me, b)); }

  @Patch('vehicles/:id') @Allow(...CARRIER, ...STAFF) @Needs('fleet:write', 'fleet:delete') @OnBehalf('carrier', { log: ['vehicle_changed', 'vehicle'] })
  @Doc({ summary: 'Change a vehicle', returns: VehicleDto, errors: ['validation', 'not_found', 'already_exists', 'not_available', 'company_not_approved'] })
  async updateVehicle(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: VehicleEditDto) { mustEdit(me, 'fleet', b); return viewVehicle(await this.fleet.updateVehicle(me, id, b)); }
}
