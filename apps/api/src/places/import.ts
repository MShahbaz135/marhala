import { phone, westernDigits } from '../common/dto';
import { AppError } from '../common/errors';
import { MAX_ROWS, parseCsv } from '../products/products';

const HEADER = ['name', 'address', 'city', 'lat', 'lng', 'contactName', 'contactPhone'];
type City = { id: number; nameEn: string; nameAr: string };

function degrees(text: string, max: number): number | null {
  const value = westernDigits(text).replace('٫', '.'); // the Arabic decimal mark
  return /^-?\d{1,3}(\.\d+)?$/.test(value) && Math.abs(Number(value)) <= max ? Number(value) : null;
}

/** Reads every row and collects every problem, so the shipper can fix the file in one go. */
export function readLocations(csv: string, cities: City[]) {
  const problems: { row: number; field: string; problem: string }[] = [];
  const fail = (row: number, field: string, problem: string) => problems.push({ row, field, problem });
  const stop = (row: number, field: string, problem: string) => new AppError('validation', [{ row, field, problem }]);
  const table = parseCsv(csv);
  if (!table) throw stop(0, 'csv', 'A quoted field is not closed or has text around it');
  const [header, ...rows] = table;
  if (header?.map((h) => h.trim()).join() !== HEADER.join()) throw stop(1, 'header', `The first line must be ${HEADER.join()}`);
  if (rows.length > MAX_ROWS) throw stop(MAX_ROWS + 2, 'csv', `At most ${MAX_ROWS} rows`);
  const cityIds = new Map(cities.flatMap((c) => [[c.nameEn.toLowerCase(), c.id], [c.nameAr, c.id]] as const));

  const list = rows.map((cells, i) => {
    const row = i + 2; // as a spreadsheet numbers it: the header is row 1
    if (cells.length !== HEADER.length) fail(row, 'csv', `There must be ${HEADER.length} columns`);
    const [name = '', address = '', city = '', latText = '', lngText = '', contactName = '', contactPhone = ''] = cells.map((c) => c.trim());
    if (name.length < 2 || name.length > 120) fail(row, 'name', 'Use 2 to 120 characters');
    if (address.length < 2 || address.length > 300) fail(row, 'address', 'Use 2 to 300 characters');
    const cityId = cityIds.get(city.toLowerCase());
    if (!cityId) fail(row, 'city', 'This city is not in the list');
    const lat = degrees(latText, 90), lng = degrees(lngText, 180);
    if (lat === null) fail(row, 'lat', 'Use a latitude such as 24.7136');
    if (lng === null) fail(row, 'lng', 'Use a longitude such as 46.6753');
    if (contactName && (contactName.length < 2 || contactName.length > 120)) fail(row, 'contactName', 'Use 2 to 120 characters');
    const mobile = contactPhone ? phone.safeParse(contactPhone) : null;
    if (mobile && !mobile.success) fail(row, 'contactPhone', 'Use a phone number such as +966512345678');
    return { name, address, cityId: cityId!, lat: lat!, lng: lng!, contactName: contactName || null, contactPhone: mobile?.data ?? null };
  });
  if (problems.length) throw new AppError('validation', problems);
  return list;
}
