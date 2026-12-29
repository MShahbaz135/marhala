'use client';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useGet, useName, useWords } from '@/lib/app';
import { MAP, project } from '@freight/map-data';
import { Icon, IconButton } from '@/ui';
import { words } from './words';

const UNITS = 48, RAD = Math.PI / 180, TOP = project(0, 33)[1];
export const unproject = (x: number, y: number) => ({ lng: x / UNITS + 33, lat: (2 * Math.atan(Math.exp(((TOP - y) / UNITS) * RAD)) - Math.PI / 2) / RAD });
/** How many metres one unit of the map is at this latitude. */
const metres = (lat: number) => (111_320 * Math.cos(lat * RAD)) / UNITS;
const limit = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const WIDE = 4 / 3;

/** The pin stays in the middle and the map moves under it. A press moves the pin to that place. The circles, if any, are drawn to scale. `view` is the width at the start, in map units. */
export function PickMap({ lat, lng, inner = 0, outer = 0, view, onMove }: { lat: number; lng: number; inner?: number; outer?: number; view?: number; onMove: (lat: number, lng: number) => void }) {
  const t = useWords(words), name = useName(), cities = useGet('/cities').data?.items, box = useRef<HTMLDivElement>(null), from = useRef<{ x: number; y: number; moved: number } | null>(null);
  const [span, setSpan] = useState(() => view ?? limit((outer * 5) / metres(lat), 4, 1100)); // width of the view in map units
  const [x, y] = project(lat, lng), h = span / WIDE;
  const zoom = (factor: number) => setSpan((s) => limit(s * factor, 1, 1100));
  const shift = (dx: number, dy: number) => { const p = unproject(x + dx, y + dy); onMove(limit(p.lat, 15, 33), limit(p.lng, 33, 57)); };
  useEffect(() => {
    const el = box.current!, wheel = (e: WheelEvent) => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.25 : 0.8); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  const drag = (e: PointerEvent) => {
    if (!from.current) return;
    const k = span / box.current!.clientWidth, dx = e.clientX - from.current.x, dy = e.clientY - from.current.y;
    const moved = from.current.moved + Math.abs(dx) + Math.abs(dy);
    if (moved < 4) return; // a hand is never quite still
    from.current = { x: e.clientX, y: e.clientY, moved }; shift(-dx * k, -dy * k);
  };
  const press = (e: PointerEvent) => {
    const still = from.current && from.current.moved < 4, r = box.current!.getBoundingClientRect(), k = span / r.width; from.current = null;
    if (still) shift((e.clientX - r.left - r.width / 2) * k, (e.clientY - r.top - r.height / 2) * k); /* design-ok: measured on the map */
  };
  const key = (e: KeyboardEvent) => {
    const step = span / 40, move = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, number[]>)[e.key];
    if (move) { e.preventDefault(); shift(move[0]!, move[1]!); }
    if (e.key === '+' || e.key === '-') { e.preventDefault(); zoom(e.key === '+' ? 0.8 : 1.25); }
  };
  const scale = metres(lat);
  return (
    <div className="grid gap-2">
      <div className="relative" dir="ltr">
        <div ref={box} role="application" tabIndex={0} aria-label={t('map')} onKeyDown={key} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY, moved: 0 }; }} onPointerMove={drag} onPointerUp={press} onPointerCancel={() => { from.current = null; }}
          className="relative aspect-4/3 w-full cursor-grab touch-none overflow-hidden rounded-control bg-map-sea select-none active:cursor-grabbing">
          <svg aria-hidden viewBox={`${x - span / 2} ${y - h / 2} ${span} ${h}`} className="absolute inset-0 size-full" fill="none" strokeLinejoin="round">
            <path d={MAP.others} className="fill-map-other stroke-map-border" vectorEffect="non-scaling-stroke" /><path d={MAP.far} className="fill-map-other" />
            <path d={MAP.land} className="fill-map-land stroke-map-border" vectorEffect="non-scaling-stroke" />
            <path d={MAP.roads} className="stroke-map-road" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            {outer > 0 && <circle data-circle="outer" cx={x} cy={y} r={outer / scale} className="fill-accent stroke-accent" fillOpacity=".08" strokeDasharray="6 5" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
            {inner > 0 && <circle data-circle="inner" cx={x} cy={y} r={inner / scale} className="fill-accent stroke-accent" fillOpacity=".14" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
          </svg>
          {cities?.map((c) => {
            const [cx, cy] = project(c.lat, c.lng), left = 50 + ((cx - x) / span) * 100, top = 50 + ((cy - y) / h) * 100;
            return left > 5 && left < 95 && top > 5 && top < 95 ? <span key={c.id} aria-hidden style={{ left: `${left}%`, top: `${top}%` }} className="pointer-events-none absolute -translate-x-1/2 translate-y-1 text-tiny whitespace-nowrap text-ink-soft">{name(c)}</span> : null; /* design-ok: a point on a map is measured from the left */
          })}
          <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center"><Icon name="place" size={28} className="-translate-y-1/2 text-accent" /></span>
        </div>
        <div className="absolute end-2 top-2 grid gap-1"><IconButton icon="plus" label={t('zoom_in')} look="soft" onClick={() => zoom(1 / 1.5)} /><IconButton icon="minus" label={t('zoom_out')} look="soft" onClick={() => zoom(1.5)} /></div>
      </div>
      {outer > 0 && <p className="text-small text-ink-faint">{t('circles')}</p>}
    </div>);
}
