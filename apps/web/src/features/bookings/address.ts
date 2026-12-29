import { kmBetween, nearestCity } from '@freight/map-data';
import type { Item } from '@/lib/api';

export type City = Item<'/cities'>;
export type Point = { lat: number; lng: number };
/** What is written in an address field. `set` is the text when the point was chosen, so a new text does not keep an old point. */
export type Address = { text: string; at: Point | null; set: string };
export const noAddress: Address = { text: '', at: null, set: '' };

const latin = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, '.');
/** "24.5700, 46.8600", or a map link that has them. Null outside the map. */
export function readPoint(text: string): Point | null {
  const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(text) ?? /(?<![\d.])(\d{1,2}\.\d{2,})\s*[,،\s]\s*(\d{1,2}\.\d{2,})/.exec(latin(text));
  const lat = Number(m?.[1]), lng = Number(m?.[2]);
  return m && lat >= 15 && lat <= 33 && lng >= 33 && lng <= 57 ? { lat, lng } : null;
}
export const pointText = (p: Point) => `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`;

const low = (s: string) => s.trim().toLowerCase(), names = (c: City) => [c.nameEn, c.nameAr];
/** The last city that is named in the text. */
export function cityIn(text: string, cities: City[]): City | undefined {
  const t = low(text), at = (c: City) => Math.max(...names(c).map((n) => t.lastIndexOf(low(n))));
  return cities.filter((c) => at(c) >= 0).sort((a, b) => at(b) - at(a))[0];
}
/** Finishes the city that somebody is typing: "Gate 4, Ri" becomes "Gate 4, Riyadh". */
export function endWithCity(text: string, cities: City[]): { city: City; text: string }[] {
  for (const start of [Math.max(text.lastIndexOf(','), text.lastIndexOf('،')) + 1, text.trimEnd().lastIndexOf(' ') + 1]) {
    const tail = low(text.slice(start)); if (tail.length < 2) continue;
    const found = cities.flatMap((city) => { const name = names(city).find((n) => low(n).startsWith(tail)); return name ? [{ city, text: `${text.slice(0, start)}${start && !/\s$/.test(text.slice(0, start)) ? ' ' : ''}${name}` }] : []; });
    if (found.length) return found.slice(0, 3);
  }
  return [];
}
/** More words behind the address keep the point. Another address loses it: a truck must never go to the point of the old one. */
export const retype = (a: Address, text: string): Address => {
  const point = readPoint(text); if (point) return { text, at: point, set: '' };
  return a.at && text.trim() && (text.startsWith(a.set) || (a.set.startsWith(text) && text.length * 2 >= a.set.length)) ? { ...a, text } : { text, at: null, set: '' };
};

const EN = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], AR = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
/** "18 km south-east of Riyadh". The nearest city also decides the price. */
export function whereIs(at: Point, cities: City[], ar: boolean): string {
  const city = nearestCity(cities, at); if (!city) return '';
  const km = Math.round(kmBetween(city, at)), way = (Math.round((Math.atan2((at.lng - city.lng) * Math.cos((at.lat * Math.PI) / 180), at.lat - city.lat) * 4) / Math.PI) + 8) % 8;
  return km < 2 ? (ar ? `وسط ${city.nameAr}` : `Centre of ${city.nameEn}`) : ar ? `${km} كم ${AR[way]} ${city.nameAr}` : `${km} km ${EN[way]} of ${city.nameEn}`;
}
