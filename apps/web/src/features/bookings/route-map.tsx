'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { COUNTRY, frame, MAP, project, routeBetween, type XY } from '@freight/map-data';
import { useName, useWords } from '@/lib/app';
import { Icon } from '@/ui';
import { unproject } from '../places/pick-map';
import { calm, draw, kmBetween } from '../tracking/geometry';
import type { City, Point } from './address';
import { words } from './words';

/** `at` is the exact point. Without it the stop stands in the middle of its city, and its pin is empty. */
export type MapStop = { key: string; kind: 'pickup' | 'delivery'; at: Point | null; city: City | undefined };
type Camera = { x: number; y: number; z: number };
const PAD = { l: 60, r: 60, t: 76, b: 44 }, SLOW = 550;

/** The road from stop to stop, in degrees. Points in one city are joined by a straight line. */
function roadOf(stops: MapStop[]): [number, number][] {
  const line: [number, number][] = []; let last: MapStop | null = null;
  for (const s of stops) {
    const here = s.at ?? s.city; if (!here) continue; // not typed yet: the road goes on to the next one
    if (last?.city && s.city && last.city.id !== s.city.id) line.push(...routeBetween(last.city.nameEn, s.city.nameEn)?.slice(3, -3) ?? []);
    line.push([here.lat, here.lng]); last = s;
  }
  return line;
}
/** The route of a booking while it is being made. It always shows the whole route. A press gives the place to `onPick`; by keyboard the button in each address field does the same. */
export function RouteMap({ stops, cities, target, onPick }: { stops: MapStop[]; cities: City[]; target: string | null; onPick: (p: Point) => void }) {
  const t = useWords(words), name = useName(), box = useRef<HTMLDivElement>(null), now = useRef<Camera | null>(null), [size, setSize] = useState({ w: 0, h: 0 }), [cam, setCam] = useState<Camera | null>(null);
  const known = stops.filter((s) => s.at ?? s.city), road = roadOf(stops), line = road.map(([lat, lng]) => project(lat, lng)), path = draw(line);
  const km = road.reduce((n, [lat, lng], i) => i ? n + kmBetween({ lat: road[i - 1]![0], lng: road[i - 1]![1] }, { lat, lng }) : 0, 0);
  const pins = known.map((s) => ({ ...s, n: stops.indexOf(s) + 1, xy: project((s.at ?? s.city)!.lat, (s.at ?? s.city)!.lng) }));
  const seen: XY[] = pins.length ? [...pins.map((p) => p.xy), ...line] : COUNTRY, to = frame(seen, size.w || 1, size.h || 1, pins.length ? PAD : { l: 0, r: 0, t: 0, b: 0 }, pins.length > 1 ? 5 : 1.4);

  useEffect(() => { const el = box.current!, r = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); r.observe(el); return () => r.disconnect(); }, []);
  // The camera moves only when the route or the size of the map changes.
  useEffect(() => {
    if (!size.w) return;
    let id = 0; const from = now.current, start = performance.now(), end = { x: to.x, y: to.y, z: to.z };
    const step = (time: number) => {
      const p = !from || calm() ? 1 : Math.min(1, Math.max(0, (time - start) / SLOW)), k = 1 - (1 - p) ** 4;
      const next = p === 1 || !from ? end : { x: from.x + (end.x - from.x) * k, y: from.y + (end.y - from.y) * k, z: from.z + (end.z - from.z) * k };
      now.current = next; setCam(next); if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id);
  }, [size.w, size.h, to.x, to.y, to.z]);

  const place = ([x, y]: XY): XY => cam ? [(x - cam.x) * cam.z + size.w / 2, (y - cam.y) * cam.z + size.h / 2] : [0, 0];
  const spots = useMemo(() => [...cities].sort((a, b) => a.id - b.id).map((c) => ({ c, xy: project(c.lat, c.lng) })), [cities]), taken: XY[] = pins.map((p) => place(p.xy));
  /** A city name is left out where it would lie on a pin or on another name. */
  const names = !cam ? [] : spots.flatMap(({ c, xy }) => {
    const [x, y] = place(xy); if (x < 40 || x > size.w - 40 || y < (size.w < 500 ? 64 : 12) || y > size.h - 26 || taken.some(([a, b]) => Math.abs(a - x) < 70 && Math.abs(b - y) < 26)) return [];
    taken.push([x, y]); return [{ c, x, y }];
  });
  const press = (e: React.MouseEvent) => {
    if (!cam || !target) return;
    const r = box.current!.getBoundingClientRect(), p = unproject(cam.x + (e.clientX - r.x - size.w / 2) / cam.z, cam.y + (e.clientY - r.y - size.h / 2) / cam.z);
    onPick({ lat: Math.min(33, Math.max(15, p.lat)), lng: Math.min(57, Math.max(33, p.lng)) });
  };
  return (
    <section className="relative h-70 overflow-hidden rounded-card bg-map-sea shadow-sheet tab:h-82">
      <div ref={box} dir="ltr" role="img" aria-label={t('route_map')} onClick={press} className={`absolute inset-0 select-none ${target ? 'cursor-crosshair' : ''}`}>
        {cam && <>
          <svg aria-hidden viewBox={`${cam.x - size.w / 2 / cam.z} ${cam.y - size.h / 2 / cam.z} ${size.w / cam.z} ${size.h / cam.z}`} className="absolute inset-0 size-full" fill="none" strokeLinejoin="round" strokeLinecap="round">
            <path d={MAP.others} className="fill-map-other stroke-map-border" vectorEffect="non-scaling-stroke" /><path d={MAP.far} className="fill-map-other" />
            <path d={MAP.land} className="fill-map-land stroke-map-border" vectorEffect="non-scaling-stroke" /><path d={MAP.roads} className="stroke-map-road" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            {path && <path key={path} d={path} data-route pathLength={100} className="draw stroke-accent" strokeWidth={5 / cam.z} />}
          </svg>
          {names.map(({ c, x, y }) => <span key={c.id} className="absolute" style={{ left: x, top: y }}><span className="absolute -m-1 size-2 rounded-pill border-2 border-route-later bg-sheet" /><span className="halo absolute top-1 -translate-x-1/2 text-tiny whitespace-nowrap text-ink-soft">{name(c)}</span></span>)}
          {pins.map((p) => { const [x, y] = place(p.xy); return <span key={p.key} data-pin={p.n} className="absolute" style={{ left: x, top: y }}><span className={`fade absolute -m-4 grid size-8 place-items-center border-2 text-tiny font-semibold shadow-glass ${p.kind === 'pickup' ? 'rounded-small' : 'rounded-pill'} ${p.at ? 'border-sheet bg-ink text-on-ink' : 'border-line-strong bg-sheet text-ink'}`}>{p.n}</span></span>; })}
        </>}
      </div>
      <p aria-live="polite" className={`pointer-events-none absolute start-4 top-4 flex min-h-11 max-w-[calc(100%-2rem)] items-center gap-2.5 rounded-pill px-4 transition-colors ${target ? 'bg-ink text-on-ink' : 'glass'}`}><Icon name="place" />{target ? t('press_map', { what: target }) : t('road_km', { n: Math.max(1, Math.round(km)) })}</p>
    </section>);
}
