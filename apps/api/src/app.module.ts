import { Controller, Get, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { InputPipe } from './common/input';
import { z } from 'zod';
import { AdminController, DevController } from './admin/admin.controller';
import { AuthModule } from './auth/auth.module';
import { AccessGuard, BehalfLog } from './auth/guard';
import { BookingsController } from './bookings/bookings.controller';
import { BookingsService } from './bookings/bookings.service';
import { BookingImport } from './bookings/import';
import { Public } from './common/access';
import { CompaniesService } from './companies/companies';
import { CompaniesController } from './companies/companies.controller';
import { FleetService } from './fleet/fleet';
import { FleetController } from './fleet/fleet.controller';
import { PlacesController, PlacesService } from './places/places';
import { ProductsService } from './products/products';
import { ProductsController } from './products/products.controller';
import { CarrierGroupsController, CarrierGroupsService } from './companies/carrier-groups';
import { CategoriesController, CategoriesService } from './products/categories';
import { FleetDocumentsController, FleetDocumentsService } from './fleet/documents';
import { NotificationsController } from './notifications/notifications.controller';
import { SettingsController } from './settings/settings.controller';
import { StaffController, StaffService } from './admin/staff';
import { ProfileController, ProfileService } from './companies/profile';
import { DashboardController, DashboardService } from './reports/dashboard';
import { GraphsController, GraphsService } from './reports/graphs';
import { ReportsService } from './reports/reports';
import { ReportsController } from './reports/reports.controller';
import { Doc } from './common/docs';
import { DocumentsController, DocumentsService } from './documents/documents.controller';
import { ErrorFilter } from './common/errors';
import { config } from './config';
import { Db, DbModule } from './db';
import { FilesController, FilesService } from './files/files';
import { DriverController, OrdersController } from './orders/orders.controller';
import { OrdersService } from './orders/orders.service';
import { PricingController } from './pricing/pricing.controller';
import { PricingService } from './pricing/pricing.service';
import { LiveGateway } from './tracking/live.gateway';
import { PingWorker } from './tracking/ping-worker';
import { RetentionJob } from './tracking/retention';
import { TrackingController, TrackingService } from './tracking/tracking.controller';

class HealthDto extends createZodDto(z.object({ database: z.boolean(), redis: z.boolean() })) {}
@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private db: Db) {}
  @Get() @Public()
  @Doc({ summary: 'Is everything running?', returns: HealthDto })
  async health() {
    const [database, redis] = await Promise.all([this.db.pool.query('select 1').then(() => true, () => false), this.db.redis.ping().then(() => true, () => false)]);
    return { database, redis };
  }
}

@Module({
  imports: [DbModule, AuthModule],
  controllers: [HealthController, PricingController, BookingsController, OrdersController, DriverController, TrackingController, DocumentsController, FilesController, AdminController, CompaniesController, FleetController, PlacesController, ProductsController, CarrierGroupsController, CategoriesController, FleetDocumentsController, NotificationsController, SettingsController, StaffController, ProfileController, DashboardController, GraphsController, ReportsController, ...(config.APP_ENV === 'production' ? [] : [DevController])],
  providers: [
    PricingService, BookingsService, BookingImport, OrdersService, DocumentsService, FilesService, TrackingService, LiveGateway, CompaniesService, FleetService, PlacesService, ProductsService, CarrierGroupsService, CategoriesService, FleetDocumentsService, StaffService, ProfileService, DashboardService, GraphsService, ReportsService,
    { provide: APP_GUARD, useClass: AccessGuard }, { provide: APP_INTERCEPTOR, useClass: BehalfLog }, { provide: APP_PIPE, useClass: InputPipe }, { provide: APP_FILTER, useClass: ErrorFilter },
  ],
})
export class AppModule {}

/** The GPS worker runs as its own program, so its work never slows down a booking. */
@Module({ imports: [DbModule, AuthModule], providers: [PingWorker, RetentionJob] })
export class WorkerModule {}
