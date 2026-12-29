import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, Me, Needs, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { halalas, time } from '../common/dto';
import { PricingService } from './pricing.service';

const cityId = z.int().positive();
class QuoteDto extends createZodDto(z.object({
  stops: z.array(z.object({ kind: z.enum(['pickup', 'delivery']), cityId })).min(2).max(20), vehicleCount: z.int().min(1).max(50).default(1),
}).refine((q) => q.stops[0]!.kind === 'pickup' && q.stops.at(-1)!.kind === 'delivery', { path: ['stops'], message: 'Start with a pickup and end with a delivery' })) {}
class QuoteResultDto extends createZodDto(z.object({
  available: z.boolean().describe('False when this route has no rate yet. Staff then set the price by hand'),
  freightHalalas: halalas.nullable().describe('Price before VAT'), vatHalalas: halalas.nullable(), totalHalalas: halalas.nullable(),
})) {}
class RateDto extends createZodDto(z.object({ fromCityId: cityId, toCityId: cityId, amountHalalas: halalas.min(100) })) {}
class RateRowDto extends createZodDto(z.object({ fromCityId: cityId, toCityId: cityId, amountHalalas: halalas, changedAt: time })) {}
class RatesDto extends createZodDto(z.object({ items: z.array(RateRowDto.schema) })) {}
const bps = z.int().min(0).max(10_000).describe('Hundredths of a percent: 1500 means 15%');
class PriceSettingsDto extends createZodDto(z.object({ marginBps: bps, vatBps: bps, extraStopHalalas: halalas.describe('Pay to the carrier for each stop beyond the first pickup and the first delivery, per vehicle') })) {}

@ApiTags('Pricing')
@Controller()
export class PricingController {
  constructor(private pricing: PricingService) {}

  @Post('quotes') @Allow(...SHIPPER, ...STAFF) @Needs('bookings:write', 'pricing:read')
  @Doc({ summary: 'Price a route before booking', details: 'Saves nothing. The platform margin is included in the freight price and never shown separately.', returns: QuoteResultDto, errors: ['validation', 'company_not_approved'] })
  async quote(@Body() b: QuoteDto) {
    const p = await this.pricing.quote(b.stops, b.vehicleCount);
    return p ? { available: true, freightHalalas: p.carrierHalalas + p.marginHalalas, vatHalalas: p.vatHalalas, totalHalalas: p.totalHalalas }
      : { available: false, freightHalalas: null, vatHalalas: null, totalHalalas: null };
  }

  @Get('delivery-rates') @Allow(...STAFF) @Needs('pricing:read')
  @Doc({ summary: 'Current rate of every city pair', returns: RatesDto })
  async rates() { return { items: await this.pricing.listRates() }; }

  @Put('delivery-rates') @Allow(...STAFF) @Needs('pricing:write')
  @Doc({ summary: 'Set the rate of one city pair', details: 'Adds a new row and keeps the old one as history. Open bookings keep their price.', returns: RateRowDto, errors: ['validation', 'not_found'] })
  saveRate(@Me() me: Actor, @Body() b: RateDto) { return this.pricing.saveRate(me.id, b); }

  @Get('price-settings') @Allow(...STAFF) @Needs('pricing:read')
  @Doc({ summary: 'Platform margin and VAT', returns: PriceSettingsDto })
  async settings() { const { marginBps, vatBps, extraStopHalalas } = await this.pricing.settings(); return { marginBps, vatBps, extraStopHalalas }; }

  @Put('price-settings') @Allow(...STAFF) @Needs('pricing:write')
  @Doc({ summary: 'Change margin, VAT or the pay for extra stops', details: 'Used for new bookings only.', returns: PriceSettingsDto, errors: ['validation'] })
  async saveSettings(@Me() me: Actor, @Body() b: PriceSettingsDto) { await this.pricing.saveSettings(me.id, b); return this.settings(); }
}
