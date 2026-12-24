import { roadBetween } from '@freight/map-data';

/** Invented people and companies for local work. Every demo account has the same password. */
export const DEMO_PASSWORD = 'demo-password-1';
export const STAFF_PHONE = '+966500000001', SHIPPER_PHONE = '+966500000002', CARRIER_PHONE = '+966500000003';
type Trip = { stops: [kind: 'pickup' | 'delivery', city: string][]; progress: number; goods: string; items: [sku: string, quantity: number][]; silentMinutes?: number; driver: [string, string]; plate: string; type: 'flatbed' | 'curtain' | 'box' | 'reefer' };
/** `progress` is the part of the whole road that is already driven. Stops behind the truck are finished. */
export const TRIPS: Trip[] = [
  { stops: [['pickup', 'Riyadh'], ['delivery', 'Jeddah']], progress: 0.62, goods: 'Water pumps', items: [['PMP-240', 6], ['VLV-080', 12]], driver: ['Fahad Al Otaibi', 'فهد العتيبي'], plate: 'RSA 4172', type: 'curtain' },
  { stops: [['pickup', 'Riyadh'], ['delivery', 'Dammam'], ['delivery', 'Jubail']], progress: 0.3, goods: 'Tiles', items: [['TIL-060', 14], ['TIL-060', 10]], driver: ['Imran Khan', 'عمران خان'], plate: 'KDB 8830', type: 'flatbed' },
  { stops: [['pickup', 'Jeddah'], ['delivery', 'Madinah']], progress: 0.996, goods: 'Dates and juice', items: [['DAT-005', 40]], driver: ['Saleh Al Harbi', 'صالح الحربي'], plate: 'NJA 2095', type: 'reefer' },
  { stops: [['pickup', 'Buraydah'], ['delivery', 'Madinah']], progress: 0.3, goods: 'Fresh vegetables', items: [['VEG-010', 30]], driver: ['Yousef Al Mutairi', 'يوسف المطيري'], plate: 'HRB 6641', type: 'reefer' },
  { stops: [['pickup', 'Riyadh'], ['delivery', 'Buraydah'], ['delivery', 'Hail'], ['delivery', 'Tabuk']], progress: 0.52, goods: 'Office furniture', items: [['DSK-140', 10], ['CHR-010', 12], ['CHR-010', 8]], driver: ['Bilal Ahmed', 'بلال أحمد'], plate: 'TKL 3018', type: 'box' },
  { stops: [['pickup', 'Jeddah'], ['delivery', 'Jazan']], progress: 0.45, goods: 'Cement bags', items: [['CEM-050', 60]], silentMinutes: 47, driver: ['Majed Al Qahtani', 'ماجد القحطاني'], plate: 'ZSD 7754', type: 'flatbed' },
  { stops: [['pickup', 'Dammam'], ['pickup', 'Al Hofuf'], ['delivery', 'Riyadh']], progress: 0, goods: 'Spare parts', items: [['PRT-300', 8], ['VLV-080', 5]], driver: ['Khalid Al Dosari', 'خالد الدوسري'], plate: 'BHA 5209', type: 'box' },
  { stops: [['pickup', 'Taif'], ['delivery', 'Abha'], ['delivery', 'Jazan']], progress: 0.55, goods: 'Bottled water', items: [['WTR-024', 30], ['WTR-024', 18]], driver: ['Hassan Al Ghamdi', 'حسن الغامدي'], plate: 'GMD 1186', type: 'curtain' },
];
export const cities = (t: Trip) => t.stops.map((s) => s[1]);

export type Point = { lat: number; lng: number; heading: number };
const R = 6371, rad = Math.PI / 180;
const km = (a: number[], b: number[]) => 2 * R * Math.asin(Math.sqrt(Math.sin(((b[0]! - a[0]!) * rad) / 2) ** 2 + Math.cos(a[0]! * rad) * Math.cos(b[0]! * rad) * Math.sin(((b[1]! - a[1]!) * rad) / 2) ** 2));
/** A road through several cities. It answers "where is a truck after this many kilometres?" and how far each stop is. */
export function road(stops: string[]) {
  const line: [number, number][] = [], corners: number[] = [0];
  stops.slice(1).forEach((to, n) => {
    const leg = roadBetween(stops[n]!, to);
    if (!leg) throw new Error(`No demo road from ${stops[n]} to ${to}`);
    line.push(...(n ? leg.slice(1) : leg)); corners.push(line.length - 1);
  });
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + km(line[i - 1]!, line[i]!));
  const length = at.at(-1)!;
  const point = (d: number): Point => {
    const x = Math.min(Math.max(d, 0), length);
    let i = at.findIndex((v) => v >= x); if (i < 1) i = 1;
    const a = line[i - 1]!, b = line[i]!, t = (x - at[i - 1]!) / (at[i]! - at[i - 1]! || 1);
    const heading = (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * rad), b[0] - a[0]) / rad + 360) % 360;
    return { lat: a[0] + (b[0] - a[0]) * t, lng: a[1] + (b[1] - a[1]) * t, heading };
  };
  return { length, point, stopAt: corners.map((c) => at[c]!) };
}
