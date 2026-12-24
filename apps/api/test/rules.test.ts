import { describe, expect, it } from 'vitest';
import { normalizePhone } from '../src/common/dto';
import { ERRORS } from '../src/common/errors';
import { bookingNo, orderNo, packageCode, todayInRiyadh } from '../src/common/numbers';
import { loadConfig } from '../src/config';
import { sniff } from '../src/files/files';
import { finalStatus, isFinished, mustStep, NEXT, OrderStatus } from '../src/orders/steps';
import { calculatePrice } from '../src/pricing/price';
import { showPrice } from '../src/bookings/bookings.controller';

describe('price', () => {
  it('adds margin, then VAT', () => {
    // SAR 2,400 × 2 trucks = 4,800; +10% = 5,280; VAT 15% = 792; total 6,072
    expect(calculatePrice(240_000, 2, 1000, 1500)).toEqual({ carrierHalalas: 480_000, marginHalalas: 48_000, vatHalalas: 79_200, totalHalalas: 607_200 });
  });
  it('keeps halalas and rounds half up, never to a whole riyal', () => {
    expect(calculatePrice(333, 1, 1000, 1500)).toEqual({ carrierHalalas: 333, marginHalalas: 33, vatHalalas: 55, totalHalalas: 421 });
    expect(calculatePrice(5, 1, 1000, 0).marginHalalas).toBe(1); // 0.5 becomes 1
    expect(calculatePrice(4, 1, 1000, 0).marginHalalas).toBe(0);
  });
  it('always adds up, also for large amounts', () => {
    for (let i = 0; i < 2000; i++) {
      const p = calculatePrice(1 + i * 7919, 1 + (i % 50), i % 3000, 1500);
      expect(p.totalHalalas).toBe(p.carrierHalalas + p.marginHalalas + p.vatHalalas);
      expect(Math.abs(p.marginHalalas - (p.carrierHalalas * (i % 3000)) / 10_000)).toBeLessThanOrEqual(0.5001);
    }
  });
  it('shows each side only its own part', () => {
    const p = { carrierHalalas: 100, marginHalalas: 10, vatHalalas: 17, totalHalalas: 127 };
    expect(showPrice({ group: 'carrier' }, p)).toEqual({ carrierHalalas: 100, marginHalalas: null, freightHalalas: null, vatHalalas: null, totalHalalas: null });
    expect(showPrice({ group: 'shipper' }, p)).toEqual({ carrierHalalas: null, marginHalalas: null, freightHalalas: 110, vatHalalas: 17, totalHalalas: 127 });
    expect(showPrice({ group: 'staff' }, p)).toEqual({ carrierHalalas: 100, marginHalalas: 10, freightHalalas: 110, vatHalalas: 17, totalHalalas: 127 });
  });
});

describe('order steps', () => {
  const all = Object.keys(NEXT) as OrderStatus[];
  const allowed = ['created>assigned', 'created>cancelled', 'assigned>assigned', 'assigned>created', 'assigned>driver_accepted', 'assigned>cancelled', 'driver_accepted>assigned', 'driver_accepted>loading', 'driver_accepted>cancelled', 'loading>in_transit', 'loading>cancelled', 'in_transit>delivered', 'in_transit>partly_delivered', 'in_transit>not_delivered'];
  it.each(all.flatMap((from) => all.map((to) => [from, to] as const)))('%s to %s', (from, to) => {
    const step = () => mustStep(from, to);
    if (allowed.includes(`${from}>${to}`)) expect(step).not.toThrow(); else expect(step).toThrow();
  });
  it('knows how an order ends', () => {
    expect([finalStatus(3, 3), finalStatus(3, 2), finalStatus(3, 0)]).toEqual(['delivered', 'partly_delivered', 'not_delivered']);
    expect(all.filter(isFinished)).toEqual(['delivered', 'partly_delivered', 'not_delivered', 'cancelled']);
  });
});

describe('small helpers', () => {
  it.each([['0512345678', '+966512345678'], ['512345678', '+966512345678'], ['966512345678', '+966512345678'], ['00966512345678', '+966512345678'], ['+966 51 234-5678', '+966512345678'], ['٠٥١٢٣٤٥٦٧٨', '+966512345678'], ['+923001234567', '+923001234567']])('reads the phone %s', (raw, clean) => expect(normalizePhone(raw)).toBe(clean));
  it('makes readable numbers', () => {
    expect([bookingNo(1042), orderNo(12), packageCode(12, 1), packageCode(12, 1500)]).toEqual(['RFB-1042', 'ORD0000012', 'ORD0000012.001', 'ORD0000012.1500']);
  });
  it('changes the day at midnight in Saudi Arabia', () => {
    expect(todayInRiyadh(new Date('2026-12-23T20:59:59Z'))).toBe('2026-12-23');
    expect(todayInRiyadh(new Date('2026-12-23T21:00:00Z'))).toBe('2026-12-24');
  });
  it('reads the file type from its content', () => {
    expect(sniff(Buffer.from('%PDF-1.7 something'))?.mime).toBe('application/pdf');
    expect(sniff(Buffer.from('<script>alert(1)</script>'))).toBeNull();
    expect(sniff(Buffer.alloc(3))).toBeNull();
  });
  it('has every error in English and Arabic', () => {
    for (const [, en, ar] of Object.values(ERRORS)) { expect(en).toMatch(/^[ -~]+$/); expect(ar).toMatch(/[\u0600-\u06ff]/); }
  });
});

describe('settings', () => {
  const secret = 'x'.repeat(40);
  it('refuses a database or Redis on another computer in local mode', () => {
    expect(() => loadConfig({ DATABASE_URL: 'postgres://u:p@db.example.com/x' })).toThrow('only use a database and Redis on this computer');
    expect(() => loadConfig({ REDIS_URL: 'redis://10.0.0.5:6379' })).toThrow('only use');
    expect(loadConfig({}).APP_ENV).toBe('local');
  });
  it('refuses production while SMS and email are dummy', () => {
    expect(() => loadConfig({ APP_ENV: 'production', JWT_SECRET: secret })).toThrow('dummy');
  });
});
