import { describe, expect, it } from 'vitest';
import { cityIn, endWithCity, readPoint, retype, whereIs } from '../src/features/bookings/address';

const city = (id: number, nameEn: string, nameAr: string, lat: number, lng: number) => ({ id, nameEn, nameAr, lat, lng });
const cities = [city(1, 'Riyadh', 'الرياض', 24.7136, 46.6753), city(2, 'Jeddah', 'جدة', 21.4858, 39.1925), city(3, 'Al Hofuf', 'الهفوف', 25.3647, 49.5865)], at = { lat: 24.57, lng: 46.86 };

describe('an address', () => {
  it('reads coordinates and long map links, and nothing else', () => {
    for (const s of ['24.5700, 46.8600', '24.57 46.86', '24.57،46.86', '٢٤٫٥٧ ٤٦٫٨٦', 'https://www.google.com/maps/@24.57,46.86,15z', 'https://x.example/place/A/@20.1,40.2,3z/data=!3d24.57!4d46.86']) expect(readPoint(s), s).toEqual(at);
    for (const s of ['', 'Gate 4, Riyadh', '46.86, 24.57', '51.50, 10.12', '12, King Fahd Road', 'Unit 24.5']) expect(readPoint(s), s).toBeNull();
  });
  it('finds the city in the text and finishes one that is being typed', () => {
    expect(cityIn('Riyadh Road 5, Jeddah', cities)?.id).toBe(2); expect(cityIn('المدينة الصناعية، الرياض', cities)?.id).toBe(1); expect(cityIn('Gate 4', cities)).toBeUndefined();
    expect(endWithCity('Gate 4, ri', cities).map((x) => x.text)).toEqual(['Gate 4, Riyadh']); expect(endWithCity('Gate 4,ri', cities).map((x) => x.text)).toEqual(['Gate 4, Riyadh']); expect(endWithCity('Gate 4 jed', cities).map((x) => x.text)).toEqual(['Gate 4 Jeddah']);
    expect(endWithCity('al ho', cities).map((x) => x.text)).toEqual(['Al Hofuf']); expect(endWithCity('مستودع، الر', cities).map((x) => x.text)).toEqual(['مستودع، الرياض']); expect(endWithCity('Gate 4', cities)).toEqual([]);
  });
  it('keeps its point when more is written behind it, and loses it when it becomes another address', () => {
    const a = { text: 'Gate 4, Riyadh', at, set: 'Gate 4, Riyadh' };
    expect(retype(a, 'Gate 4, Riyadh, back door').at).toEqual(at); expect(retype(a, 'Gate 4, Riya').at).toEqual(at);
    for (const other of ['', 'G', 'Gate 5, Riyadh', 'Shop 12, Jeddah']) expect(retype(a, other).at, other).toBeNull();
    expect(retype({ text: '18 km south-east of Riyadh', at, set: '' }, 'Gate 4').at).toEqual(at); // the point was chosen without a text
    expect(retype(a, '21.56, 39.15').at).toEqual({ lat: 21.56, lng: 39.15 });
  });
  it('says where a point is', () => {
    expect(whereIs(at, cities, false)).toBe('25 km south-east of Riyadh'); expect(whereIs(at, cities, true)).toBe('25 كم جنوب شرق الرياض');
    expect(whereIs({ lat: 24.714, lng: 46.675 }, cities, false)).toBe('Centre of Riyadh'); expect(whereIs({ lat: 22.5, lng: 39.19 }, cities, false)).toMatch(/km north of Jeddah/); expect(whereIs(at, [], false)).toBe('');
  });
});
