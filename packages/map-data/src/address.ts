const RAD = Math.PI / 180;
/** The distance over the ground in kilometres. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const s = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2;
  return 12_742 * Math.asin(Math.min(1, Math.sqrt(s)));
}
/** The city whose price is used for this point. The web shows it and the API decides it, with this same rule. */
export function nearestCity<T extends { lat: number; lng: number }>(cities: readonly T[], at: { lat: number; lng: number }): T | undefined {
  return cities.length ? cities.reduce((a, b) => kmBetween(a, at) <= kmBetween(b, at) ? a : b) : undefined;
}

const isArabic = (s: string) => /[\u0600-\u06ff]/.test(s);
/** People type one line. Lists and papers show a name and an address below it: the part before the first comma is the name. A number alone, such as "12, King Fahd Road", is no name. */
export function splitAddress(whole: string, city: { nameEn: string; nameAr: string }) {
  const parts = whole.split(/[,،\n]/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean), ar = isArabic(whole);
  while (parts.length > 1 && !/\p{L}{2}/u.test(parts[0]!)) parts.splice(0, 2, `${parts[0]} ${parts[1]}`);
  return { name: parts[0] ?? whole.trim(), address: parts.slice(1).join(ar ? '، ' : ', ') || (ar ? city.nameAr : city.nameEn) };
}
/** The one line again. */
export const wholeAddress = (s: { name: string; address: string }) => s.name === s.address ? s.name : `${s.name}${isArabic(s.address) ? '،' : ','} ${s.address}`;
