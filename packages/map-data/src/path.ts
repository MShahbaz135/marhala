import { roadBetween, ROADS } from './data';
type P = [number, number];
const key = (s: string) => s.replace(/\s/g, '');
const size = (line: P[]) => line.reduce((sum, p, i) => i ? sum + Math.hypot(p[0] - line[i - 1]![0], (p[1] - line[i - 1]![1]) * 0.91) : 0, 0);

/** The shortest way over the main highways, also through other cities. Null when a city is not on the map. */
export function routeBetween(from: string, to: string): P[] | null {
  const direct = roadBetween(from, to);
  if (direct) return direct;
  const next = new Map<string, [string, number][]>();
  for (const [id, line] of Object.entries(ROADS)) { const [a, b] = id.split('-') as [string, string], d = size(line); next.set(a, [...(next.get(a) ?? []), [b, d]]); next.set(b, [...(next.get(b) ?? []), [a, d]]); }
  const best = new Map([[key(from), 0]]), via = new Map<string, string>(), open = new Set([key(from)]);
  while (open.size) {
    const here = [...open].reduce((a, b) => best.get(a)! <= best.get(b)! ? a : b); open.delete(here);
    if (here === key(to)) break;
    for (const [city, d] of next.get(here) ?? []) if (best.get(here)! + d < (best.get(city) ?? Infinity)) { best.set(city, best.get(here)! + d); via.set(city, here); open.add(city); }
  }
  if (!via.has(key(to))) return null;
  const cities = [key(to)]; while (cities[0] !== key(from)) cities.unshift(via.get(cities[0]!)!);
  return cities.slice(1).flatMap((c, i) => roadBetween(cities[i]!, c)!.slice(i ? 1 : 0));
}
