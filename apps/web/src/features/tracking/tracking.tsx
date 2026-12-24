'use client';
import './tracking.css';
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import useSWR from 'swr';
import { api, Answer, auth } from '@/lib/api';
import { useApp, useName, useNow, useWords } from '@/lib/app';
import { common, events } from '@/lib/words';
import { Button, Code, Cut, EventType, Icon, IconName, iconPathOf, Problem, Sheet, Tabs, tone } from '@/ui';
import { COUNTRY, frame, MAP, project, type XY } from '@freight/map-data';
import { calm, draw, isStanding, kmBetween, locate, matches, part, pointAt, railOf, Route, routeOf, Spring, Trip } from './geometry';
import { useLive } from './use-live';
import { words } from './words';

const FILTERS = ['to_pickup', 'loading', 'in_transit', 'arriving', 'unloading'] as const;
const OLD_AFTER_MIN = 10, MAX_CARDS = 40;
type Filter = 'all' | (typeof FILTERS)[number];
type City = { id: number; nameEn: string; nameAr: string; lat: number; lng: number };
type News = { orderId: string; number: string; type: EventType; text: string };
type Past = { at: string; rail: number; x: number; y: number; angle: number; speed: number | null };
/** What moves on every frame lives outside React. React draws again only when a word on the screen changes. */
type Engine = { cam: { x: Spring; y: Spring; z: Spring } | null; trucks: Map<string, { x: Spring; y: Spring; r: Spring }>; reveal: Spring; free: boolean; look: XY | null; hover: string | null; zoom: number };

export function Tracking() {
  const { dir, f, base } = useApp(), t = useWords(words), c = useWords(common), ev = useWords(events), name = useName(), now = useNow(5000);
  const { trips, connected, error, reload } = useLive();
  const cityList = useSWR('open-cities', auth.cities, { revalidateOnFocus: false }).data?.items;
  const cities = useMemo(() => new Map<number, City>((cityList ?? []).map((x) => [x.id, x])), [cityList]);
  const [sel, setSel] = useState<string | null>(null), [filter, setFilter] = useState<Filter>('all'), [q, setQ] = useState(''), [scrub, setScrub] = useState<number | null>(null), [news, setNews] = useState<{ item: News; on: boolean } | null>(null);
  const map = useRef<HTMLDivElement>(null), dots = useRef<HTMLCanvasElement>(null), hush = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [engine] = useState<Engine>(() => ({ cam: null, trucks: new Map(), reveal: new Spring(0, 5), free: false, look: null, hover: null, zoom: 1 }));

  const all = useMemo(() => [...trips ?? []].sort((a, b) => (nextEta(a) ?? '~').localeCompare(nextEta(b) ?? '~') || a.number.localeCompare(b.number)), [trips]);
  const cityNames = useCallback((id: number) => { const x = cities.get(id); return x ? [x.nameEn, x.nameAr] : []; }, [cities]);
  const routes = useMemo(() => new Map(all.map((x) => [x.orderId, routeOf(x, (id) => cities.get(id)?.nameEn ?? '')])), [all, cities]);
  const found = useMemo(() => all.filter((x) => matches(x, q, cityNames)), [all, q, cityNames]);
  const shown = useMemo(() => found.filter((x) => filter === 'all' || x.event.type === filter || x.orderId === sel), [found, filter, sel]);
  const cards = useMemo(() => { const first = shown.slice(0, MAX_CARDS), mine = shown.find((x) => x.orderId === sel); return mine && !first.includes(mine) ? [mine, ...first.slice(1)] : first; }, [shown, sel]);
  const chosen = all.find((x) => x.orderId === sel) ?? null, route = chosen && routes.get(chosen.orderId)!;

  // ----- the driven road of the chosen trip: it draws the solid line and makes the replay possible -----
  const track = useSWR(sel && ['track', sel], () => api.get('/orders/{id}/track', { id: sel!, maxPoints: 1500 }), { refreshInterval: 60_000, revalidateOnFocus: false }).data;
  const past = useMemo(() => chosen && route && track ? replayOf(track, route) : [], [chosen, route, track]);
  const liveRail = route && chosen?.position ? railOf(route, isStanding(chosen.event.type), distance(chosen, route)) : 0;
  const ghost = scrub === null ? null : past.find((p) => p.rail >= scrub) ?? past.at(-1) ?? null;

  const say = useCallback((x: Trip, type: EventType = x.event.type, stopId = x.event.stopId) => t(`say_${type}` as 'say_loading', { p: x.stops.find((s) => s.id === stopId)?.name ?? '' }), [t]);
  const pass = useRef(''); pass.current = `${filter}|${q}`; // eslint-disable-line react-hooks/refs

  // ----- one short message when a truck starts a new event -----
  const last = useRef(new Map<string, { key: string; trip: Trip }>());
  useEffect(() => {
    if (!trips) return;
    const before = last.current, next = new Map(trips.map((x) => [x.orderId, { key: `${x.event.type}${x.event.stopId}`, trip: x }]));
    last.current = next;
    if (!before.size) return;
    let item: News | null = null;
    for (const [id, x] of next) if (before.has(id) && before.get(id)!.key !== x.key) {
      item = { orderId: id, number: x.trip.number, type: x.trip.event.type, text: say(x.trip) };
      if (calm()) continue;
      document.querySelectorAll(`[data-slot="${id}"] [data-ev]`).forEach((e, i) => e.animate([{ transform: 'translateY(12px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, delay: i * 70, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
      document.querySelector(`[data-truck="${id}"] [data-ripple]`)?.animate([{ transform: 'scale(.7)', opacity: 0.9 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 1100, easing: 'ease-out' });
    }
    for (const [id, x] of before) if (!next.has(id)) item = { orderId: id, number: x.trip.number, type: 'finished', text: t('say_finished') };
    if (!item) return;
    setNews({ item, on: true }); clearTimeout(hush.current); hush.current = setTimeout(() => setNews((n) => n && { ...n, on: false }), 5000);
  }, [trips, say, t]);

  const choose = useCallback((id: string | null) => {
    engine.free = false; engine.look = null; engine.reveal.jump(0); engine.reveal.to = 1;
    setSel((old) => old === id ? null : id); setScrub(null); setNews((n) => n && { ...n, on: false });
    if (id) setTimeout(() => {
      const slot = document.querySelector<HTMLElement>(`[data-slot="${id}"][data-on=true]`), behavior = calm() ? 'auto' as const : 'smooth' as const; if (!slot) return;
      const middle = (el: Element, box: Element) => { const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(); box.scrollBy({ left: a.left + a.width / 2 - b.left - b.width / 2, behavior }); };
      middle(slot, slot.parentElement!); const node = slot.querySelector('[data-current=true]'); if (node) middle(node, slot.querySelector('.track')!);
    }, 620);
  }, [engine]);
  // A link such as /tracking?order=… opens that truck.
  const asked = useRef(false);
  useEffect(() => { const id = new URLSearchParams(location.search).get('order'); if (!trips || asked.current) return; asked.current = true; if (id && trips.some((x) => x.orderId === id)) choose(id); }, [trips, choose]);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setScrub(null); setSel(null); engine.free = false; engine.look = null; } }; addEventListener('keydown', esc); return () => removeEventListener('keydown', esc); }, [engine]);

  // ----- every frame -----
  const scene = useRef({ cards, shown, chosen, route, past, ghost, routes, cities, dir }); useLayoutEffect(() => { scene.current = { cards, shown, chosen, route, past, ghost, routes, cities, dir }; });
  useEffect(() => {
    let id = 0, before = performance.now();
    const step = (time: number) => { const dt = Math.min(0.05, (time - before) / 1000); before = time; if (map.current) tick(map.current, dots.current!, engine, scene.current, dt, time / 1000); id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id);
  }, [engine]);
  const zoomBy = (d: number) => { if (!engine.cam) return; engine.free = true; engine.cam.z.to = Math.min(5, Math.max(-0.6, engine.cam.z.to + d)); };
  const whole = () => { engine.free = false; engine.look = null; setSel(null); setScrub(null); };
  const grab = (e: React.PointerEvent) => {
    const cam = engine.cam; if (!cam || (e.target as Element).closest('button')) return;
    const x0 = e.clientX, y0 = e.clientY, cx = cam.x.v, cy = cam.y.v; let moved = false;
    const move = (m: PointerEvent) => { if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return; moved = true; engine.free = true; cam.z.to = cam.z.v; cam.x.jump(cx - (m.clientX - x0) / engine.zoom); cam.y.jump(cy - (m.clientY - y0) / engine.zoom); };
    const up = (m: PointerEvent) => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (!moved) { const hit = dotAt(map.current!, engine, scene.current, m.clientX, m.clientY); if (hit) choose(hit); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  const wheel = (e: React.WheelEvent) => zoomBy(-e.deltaY / 400);

  if (error && !trips) return <main className="grid min-h-dvh place-items-center p-6"><Sheet className="w-full max-w-lg"><Problem error={error} retry={reload} /></Sheet></main>;
  const towns = (cityList ?? []).filter((x) => !['Al Khobar', 'Makkah'].includes(x.nameEn));
  return (
    <main className="sky">
      <h1 className="sr-only">{t('title')}</h1>
      <div ref={map} className="map" role="group" aria-label={t('map')} onPointerDown={grab} onWheel={wheel}>
        <svg aria-hidden className="absolute inset-0 h-full w-full"><g data-world strokeLinejoin="round" strokeLinecap="round" fill="none">
          <path d={MAP.others} className="fill-map-other stroke-map-border" strokeWidth="1" vectorEffect="non-scaling-stroke" /><path d={MAP.far} className="fill-map-other" /><path d={MAP.land} className="fill-map-land stroke-sheet" strokeWidth="2" vectorEffect="non-scaling-stroke" /><path d={MAP.roads} className="stroke-map-road" strokeWidth="3" vectorEffect="non-scaling-stroke" />
          <path data-line="peek" className="stroke-accent" strokeOpacity=".35" strokeWidth="5" vectorEffect="non-scaling-stroke" /><path data-line="later" className="stroke-route-later" strokeWidth="4" strokeDasharray="0.1 10" vectorEffect="non-scaling-stroke" /><path data-line="next" className="stroke-route-next" strokeWidth="8" vectorEffect="non-scaling-stroke" />
          <path data-line="flow" className="stroke-sheet" strokeWidth="3" strokeDasharray="0.1 18" vectorEffect="non-scaling-stroke" /><path data-line="done" className="stroke-accent" strokeWidth="8" vectorEffect="non-scaling-stroke" />
        </g></svg>
        <canvas ref={dots} aria-hidden className="absolute inset-0 h-full w-full" />
        {towns.map((x) => <span key={x.id} data-city={x.id} className="pointer-events-none absolute transition-opacity duration-350" style={{ left: 0, top: 0 }}><span className="absolute -m-1 size-2 rounded-pill border-2 border-route-later bg-sheet" /><span data-name className="halo absolute -top-2.5 text-tiny whitespace-nowrap text-ink-soft transition-[transform,opacity] duration-350" style={{ left: 0 }}>{name(x)}</span></span>)}
        {route?.stops.map((s, k) => {
          const state = s.status !== 'pending' ? 'past' : k === route.now ? 'now' : 'later';
          return (
            <div key={s.id} data-pin={k} className="pin">
              <span className={`absolute -m-3.25 grid size-6.5 place-items-center border-2 text-tiny font-semibold shadow-glass ${s.kind === 'pickup' ? 'rounded-small' : 'rounded-pill'} ${s.status === 'failed' ? 'border-sheet bg-danger text-on-accent' : state === 'past' ? 'border-sheet bg-control text-ink' : state === 'now' ? 'border-sheet bg-ink text-on-ink' : 'border-route-later bg-sheet text-ink'}`}>{s.seq}</span>
              <span data-side className="halo absolute text-small whitespace-nowrap transition-transform duration-350" style={{ left: 0, top: 0 }}><b className="block font-semibold">{s.name}</b><Code className="block text-ink-soft">{f.when(s.completedAt ?? s.arrivedAt ?? s.eta)}</Code></span>
            </div>);
        })}
        {cards.map((x) => <Truck key={x.orderId} trip={x} on={x.orderId === sel} old={isOld(x, now)} past={x.orderId === sel ? ghost : null} label={`${x.number}, ${say(x)}`} since={x.event.since} now={now} onPick={() => choose(x.orderId)} onHover={(h) => { engine.hover = h ? x.orderId : null; }} />)}
      </div>

      <div className="finder glass absolute inset-x-0 z-10 mx-auto flex w-max max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-0.5 rounded-card p-1.25">
        <label className="flex items-center gap-2.5 ps-3.5 pe-1.5 max-tab:w-full"><Icon name="search" className="text-ink-soft" /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setSel(null); setScrub(null); }} placeholder={t('search')} aria-label={t('find')} className="h-11 w-53 min-w-0 flex-1 rounded-control bg-transparent -outline-offset-2" /></label>
        <Tabs label={t('filter')} value={filter} onChange={(v) => { setFilter(v); setSel(null); setScrub(null); }} options={[['all', c('all'), found.length], ...FILTERS.map((k) => [k, ev(k), found.filter((x) => x.event.type === k).length] as const)]} />
      </div>
      <div className="glass absolute end-6 top-38 z-10 grid rounded-card py-1 max-desk:hidden wide:top-22">
        {([['plus', 'zoom_in', () => zoomBy(0.5)], ['whole', 'whole', whole], ['minus', 'zoom_out', () => zoomBy(-0.5)]] as const).map(([icon, word, run]) => <button key={icon} type="button" onClick={run} aria-label={t(word)} title={t(word)} className="grid h-11 w-12 place-items-center rounded-card hover:bg-sheet"><Icon name={icon} /></button>)}
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-0 justify-center *:pointer-events-auto">
        <button type="button" className="note glass absolute top-39 flex h-12 max-w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-pill ps-2 pe-5 max-[899px]:top-52 wide:top-39" data-on={!!news?.on && scrub === null} style={news ? tone(news.item.type) : undefined} onClick={() => { if (news && news.item.type !== 'finished' && sel !== news.item.orderId) choose(news.item.orderId); }}>
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-pill bg-tone text-on-accent"><Icon name={news?.item.type ?? 'finished'} /></span><span aria-live="polite" className="truncate">{news && <><Code className="font-semibold">{news.item.number}</Code> {news.item.text}</>}</span>
        </button>
        <button type="button" className="note absolute top-39 flex h-12 items-center gap-3.5 rounded-pill bg-ink px-5 whitespace-nowrap text-on-ink shadow-glass max-[899px]:top-52" data-on={scrub !== null} onClick={() => setScrub(null)}><Code className="text-lead font-light">{ghost ? f.when(ghost.at) : ''}</Code><span className="font-medium">{t('to_now')}</span></button>
        {!connected && trips && <p role="status" className="absolute top-55 flex h-11 items-center gap-2 rounded-pill bg-warning-soft px-4 text-warning shadow-glass"><Icon name="warning" />{t('reconnecting')}</p>}
      </div>

      {trips && !shown.length && <div className="glass rise absolute inset-x-0 bottom-12 z-10 mx-auto flex w-max max-w-[86vw] flex-wrap items-center gap-4 rounded-card py-3.5 ps-6 pe-3.5">{all.length ? <><span>{t('nothing')}</span><Button small look="ink" onClick={() => { setQ(''); setFilter('all'); }}>{t('show_all')}</Button></> : <span className="py-2 pe-2.5">{t('empty')}</span>}</div>}

      <div className="dock" role="list" aria-label={t('orders')}>
        {cards.map((x, i) => <Card key={x.orderId} {...{ x, i, now, base }} on={x.orderId === sel} route={routes.get(x.orderId)!} ghost={x.orderId === sel ? ghost : null} scrub={x.orderId === sel ? scrub : null} liveRail={x.orderId === sel ? liveRail : null} canReplay={x.orderId === sel && past.length > 1} onPick={() => choose(x.orderId)} onClose={whole} onScrub={setScrub} onHover={(h) => { engine.hover = h ? x.orderId : null; }} onLook={(p) => { engine.free = false; engine.look = engine.look && engine.look[0] === p[0] && engine.look[1] === p[1] ? null : p; }} />)}
        {shown.length > cards.length && <p className="glass mb-3 shrink-0 self-center rounded-pill px-5 py-3" style={{ pointerEvents: 'auto' }}>{t('more', { n: shown.length - cards.length })}</p>}
      </div>
    </main>);
}

const nextEta = (t: Trip) => t.stops.find((s) => s.id === t.event.stopId)?.eta ?? null;
const isOld = (t: Trip, now: number) => !!t.position && now - Date.parse(t.position.recordedAt) > OLD_AFTER_MIN * 60_000;
function distance(t: Trip, r: Route) {
  if (isStanding(t.event.type) || !t.position) return r.at[r.now]!;
  return locate(r, project(t.position.lat, t.position.lng), r.at[Math.max(0, r.now - 1)]!, r.at[r.now]!);
}
/** The saved points, each with its place on the rail of stops. The rail only grows, so the replay never jumps back. */
function replayOf(track: Answer<'/orders/{id}/track'>, r: Route): Past[] {
  let top = 0, before: XY | null = null, angle = 0;
  return track.points.map((p) => {
    const [x, y] = project(p.lat, p.lng), n = r.stops.findIndex((s) => !s.completedAt || s.completedAt > p.recordedAt), stop = n < 0 ? r.stops.length - 1 : n;
    const s = r.stops[stop]!, standing = n < 0 || (!!s.arrivedAt && s.arrivedAt <= p.recordedAt && kmBetween(p, s) < 3);
    top = Math.max(top, railOf(r, standing, stop ? locate(r, [x, y], r.at[stop - 1]!, r.at[stop]!) : 0, stop));
    if (before && Math.hypot(x - before[0], y - before[1]) > 0.02) angle = (Math.atan2(y - before[1], x - before[0]) * 180) / Math.PI;
    before = [x, y];
    return { at: p.recordedAt, rail: top, x, y, angle, speed: p.speedKmh };
  });
}

function Truck({ trip: x, on, old, past, label, since, now, onPick, onHover }: { trip: Trip; on: boolean; old: boolean; past: Past | null; label: string; since: string | null; now: number; onPick: () => void; onHover: (h: boolean) => void }) {
  const standing = isStanding(x.event.type) && !past, dashed = old && !past;
  // The ring grows while the truck stands at a stop. Full means 45 minutes, the usual time.
  const ring = standing && since ? Math.min(1, (now - Date.parse(since)) / (45 * 60_000)) : 0;
  return (
    <button type="button" className="truck" data-truck={x.orderId} data-on={on} data-event={past ? 'in_transit' : x.event.type} style={tone(past ? 'in_transit' : x.event.type)} onClick={onPick} onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)} aria-label={label}>
      <span className="ping bg-tone" aria-hidden /><span data-ripple aria-hidden className="absolute inset-1 rounded-pill border-3 border-tone opacity-0" />
      <i aria-hidden className={dashed ? 'border-3 border-dashed border-tone bg-sheet text-tone' : 'border-3 border-sheet bg-tone text-on-accent'}>
        {standing ? <svg viewBox="-6 -6 36 36" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="absolute inset-0"><path d={iconPathOf(x.event.type)} /></svg> : <svg data-nose viewBox="0 0 24 24" className="absolute inset-0"><path d="M8.5 6.5L17.5 12L8.5 17.5L10.6 12Z" fill="currentColor" /></svg>}
      </i>
      {standing && <svg viewBox="0 0 48 48" aria-hidden className="absolute inset-0 -rotate-90 text-tone" fill="none" stroke="currentColor" strokeWidth="3.5"><circle cx="24" cy="24" r="19" strokeOpacity=".22" /><circle cx="24" cy="24" r="19" strokeLinecap="round" strokeDasharray={`${ring * 119.4} 120`} className="transition-all duration-550" /></svg>}
      <span className="tag rounded-pill bg-ink px-2.5 py-0.5 text-tiny font-medium whitespace-nowrap text-on-ink"><Code>{x.number}</Code></span>
    </button>);
}

type CardProps = { x: Trip; i: number; now: number; base: string; on: boolean; route: Route; ghost: Past | null; scrub: number | null; liveRail: number | null; canReplay: boolean; onPick: () => void; onClose: () => void; onScrub: (r: number | null) => void; onHover: (h: boolean) => void; onLook: (p: XY) => void };
function Card({ x, i, now, base, on, route: r, ghost, scrub, liveRail, canReplay, onPick, onClose, onScrub, onHover, onLook }: CardProps) {
  const { f } = useApp(), t = useWords(words), c = useWords(common), ev = useWords(events);
  const stop = r.stops[r.now]!, standing = isStanding(x.event.type), last = Math.max(1, r.stops.length - 1), type = x.event.type, rail = liveRail ?? railOf(r, standing, distance(x, r));
  const at = ghost ? ghost.rail : rail, max = Math.max(1, Math.round(rail * 1000)), stepWidth = Math.max(88, 440 / last), seen = x.position ? (now - Date.parse(x.position.recordedAt)) / 60_000 : null;
  const long = type === 'arriving' ? t(stop.kind === 'pickup' ? 'arriving_pickup' : 'arriving_delivery') : type === 'to_pickup' ? t('going_pickup') : ev(type);
  return (
    <div className="slot" role="listitem" data-slot={x.orderId} data-on={on} style={{ '--wide': `${last * 88 + 56}px`, ...tone(type) } as CSSProperties}>
      <article className="card glass rise" style={{ animationDelay: `${0.05 + Math.min(i, 12) * 0.04}s` }} onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
        <button type="button" className="head" onClick={onPick} aria-expanded={on}>
          <span className="flex justify-between gap-2 text-tiny text-ink-soft"><span className="flex min-w-0 items-center gap-2.5"><Code>{x.number}</Code>{x.parentNumber && <span className="long rounded-pill bg-control px-2.5 text-ink">{c('return_of', { order: x.parentNumber })}</span>}{r.stops.length > 2 && <span className="long rounded-pill bg-control px-2.5 text-ink">{c('stop_n', { a: r.now + 1, b: r.stops.length })}</span>}</span>{x.parentNumber ? <span className="short"><Icon name="return" size={16} /></span> : r.stops.length > 2 && <span className="count"><span className="short">{t('of', { a: r.now + 1, b: r.stops.length })}</span></span>}</span>
          <span className="ev mt-1.5 flex items-center gap-1.5 font-medium whitespace-nowrap text-tone" data-ev><Icon name={type as IconName} size={16} /><span className="short">{ev(type)}</span><span className="long">{long}</span></span>
          <span className="place flex gap-[.3em] font-medium" data-ev><span className="prep">{standing ? t('at') : t('to')}</span><Cut>{stop.name}</Cut></span>
        </button>
        <div className="track"><div className="in">
          <div className="rail" style={{ '--r': at / last } as CSSProperties}>
            <span aria-hidden className="absolute inset-x-0 top-1/2 -mt-0.5 h-1 rounded-pill bg-line" /><span aria-hidden className="absolute start-0 top-1/2 -mt-0.5 h-1 rounded-pill bg-tone" style={{ width: 'calc(var(--r) * 100%)' }} />
            {r.stops.map((s, k) => <span key={s.id} data-current={k === r.now} aria-hidden className={`node ${s.kind === 'pickup' ? 'rounded-[3px]' : 'rounded-pill'} ${s.status === 'failed' ? 'border-danger bg-danger' : s.status !== 'pending' || (k === r.now && standing) ? 'border-tone bg-tone' : k === r.now ? 'border-tone bg-sheet' : 'border-line-strong bg-sheet'}`} style={{ insetInlineStart: `${(k / last) * 100}%` }} /> /* design-ok: a 10px square needs a smaller corner */)}
            <span className="puck bg-tone" aria-hidden><svg viewBox="0 0 24 24" className="mirror absolute inset-0 text-on-accent"><path d="M9 7L17 12L9 17L10.8 12Z" fill="currentColor" /></svg></span>
            <input type="range" min={0} max={max} step={1} disabled={!on || !canReplay} value={Math.min(max, Math.round((scrub ?? rail) * 1000))} onChange={(e) => { const v = Number(e.target.value); onScrub(v >= max - 2 ? null : v / 1000); }} aria-label={t('drag')} aria-valuetext={ghost ? f.when(ghost.at) : t('now')} title={on && canReplay ? t('drag') : undefined} />
          </div>
          <div className="grow"><div><div className="relative mx-7 h-15.5">
            {r.stops.map((s, k) => <button key={s.id} type="button" onClick={() => onLook(project(s.lat, s.lng))} className={`absolute top-0 text-tiny hover:underline ${k === 0 ? 'text-start' : k === last ? 'text-end' : 'text-center'} ${k === r.now ? 'text-tone' : s.status === 'pending' ? 'text-ink-soft' : 'text-ink'}`} style={{ insetInlineStart: `${(k / last) * 100}%`, width: k % last ? stepWidth - 8 : stepWidth / 2 + 2, marginInlineStart: k === 0 ? -7 : k === last ? -(stepWidth / 2 + 2) + 7 : -(stepWidth - 8) / 2 }}><Cut at={k === 0 ? 'start' : k === last ? 'end' : 'center'} className="font-semibold">{s.name}</Cut><Code className="block">{f.when(s.completedAt ?? s.arrivedAt ?? s.eta)}</Code><span className="block text-ink-faint">{s.status === 'failed' ? t('failed') : s.failedAttempts ? t('again') : c(s.kind)}</span></button>)}
          </div></div></div>
        </div></div>
        <div className="grow"><div><div className="px-5.5 pt-3 pb-5">
          <div className="flex items-end justify-between gap-4">
            <div><div className="text-tiny text-ink-soft">{ghost ? t('was_here') : standing ? t('arrived') : t('arrives')}</div><Code className="block text-hero font-light">{ghost ? f.clock(ghost.at) : standing && x.event.since ? f.clock(x.event.since) : stop.eta ? f.clock(stop.eta) : '–'}</Code></div>
            <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 text-small whitespace-nowrap *:odd:text-ink-soft *:even:font-medium">
              {!ghost && <><dt>{standing ? t('standing') : t('left')}</dt><dd>{standing && x.event.since ? f.span((now - Date.parse(x.event.since)) / 60_000) : stop.km !== null ? f.km(stop.km) : '–'}</dd></>}
              <dt>{t('speed')}</dt><dd>{f.speed(Math.round(ghost ? ghost.speed ?? 0 : x.position?.speedKmh ?? 0))}</dd>
              <dt>{c('updated')}</dt><dd>{seen === null ? t('no_position') : seen < 1.5 ? t('now') : t('ago', { t: f.span(seen) })}</dd>
            </dl>
          </div>
          <div className="mt-4.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 basis-32"><Cut className="font-medium">{x.driverName}</Cut><div className="truncate text-tiny text-ink-soft"><Code>{x.plate}</Code>, <bdi>{x.goodsDescription}</bdi></div></div>
            <span className="flex shrink-0 gap-2 max-tab:grow max-tab:*:flex-1 max-tab:*:justify-center"><Link href={`${base}/orders/${x.orderId}`} className="flex h-12 items-center rounded-pill bg-control px-5 font-medium transition-colors hover:bg-control-press">{t('details')}</Link><a href={`tel:${x.driverPhone}`} className="flex h-12 items-center rounded-pill bg-accent px-5 font-medium text-on-accent transition-colors hover:bg-accent-press">{t('call')}</a></span>
          </div>
        </div></div></div>
        {on && <button type="button" onClick={onClose} aria-label={c('close')} className="absolute end-3 top-3 grid size-11 place-items-center rounded-pill bg-control transition-colors hover:bg-control-press"><Icon name="close" size={16} /></button>}
      </article>
    </div>);
}

// ----- drawing one frame -----
type Scene = { cards: Trip[]; shown: Trip[]; chosen: Trip | null; route: Route | null; past: Past[]; ghost: Past | null; routes: Map<string, Route>; cities: Map<number, City>; dir: string };
function aim(m: HTMLElement, e: Engine, s: Scene) {
  const w = m.clientWidth || 1440, h = m.clientHeight || 900, small = w < 900, rtl = s.dir === 'rtl', side = small ? 0 : 90;
  const pad = (l: number, r: number, t: number, b: number) => rtl ? { l: r, r: l + side, t, b } : { l: l + side, r, t, b };
  if (!s.chosen || !s.route) return frame(COUNTRY, w, h, small ? pad(10, 10, 200, 190) : pad(0, 20, 130, 186));
  const here: XY[] = s.chosen.position ? [project(s.chosen.position.lat, s.chosen.position.lng)] : [];
  const see: XY[] = e.look ? [[e.look[0] - 4, e.look[1] - 4], [e.look[0] + 4, e.look[1] + 4]] : [...s.route.line, ...here];
  const above = frame(see, w, h, small ? pad(44, 60, 230, 490) : pad(60, 160, 190, 440), 60), slot = small ? null : m.parentElement!.querySelector<HTMLElement>(`[data-slot="${s.chosen.orderId}"]`);
  if (!slot) return above;
  /* The open card leaves free space above it and beside it: take the place that shows more. */
  const box = slot.getBoundingClientRect(), beside = box.left + box.right < w ? frame(see, w, h, { l: box.right + 90, r: rtl ? 200 : 170, t: 190, b: 190 }, 60) : frame(see, w, h, { l: rtl ? 100 : 170, r: w - box.left + 100, t: 190, b: 190 }, 60);
  return beside.z > above.z * 1.15 ? beside : above;
}
const camera = (m: HTMLElement, e: Engine) => { const w = m.clientWidth, h = m.clientHeight, c = e.cam!; return { X: (x: number) => (x - c.x.v) * e.zoom + w / 2, Y: (y: number) => (y - c.y.v) * e.zoom + h / 2 }; };
function dotAt(m: HTMLElement, e: Engine, s: Scene, px: number, py: number): string | null {
  const { X, Y } = camera(m, e), box = m.getBoundingClientRect(); let best: string | null = null, near = 14;
  for (const t of s.shown.slice(MAX_CARDS)) { if (!t.position) continue; const [x, y] = project(t.position.lat, t.position.lng), d = Math.hypot(X(x) - px + box.left, Y(y) - py + box.top); if (d < near) { near = d; best = t.orderId; } }
  return best;
}
let colours: Record<string, string> = {};
function tick(m: HTMLElement, canvas: HTMLCanvasElement, e: Engine, s: Scene, dt: number, time: number) {
  const target = !e.cam || !e.free ? aim(m, e, s) : null;
  if (!e.cam) e.cam = { x: new Spring(target!.x, 4.2), y: new Spring(target!.y, 4.2), z: new Spring(Math.log(target!.z * 0.72), 4.2) };
  if (target) { e.cam.x.to = target.x; e.cam.y.to = target.y; e.cam.z.to = Math.log(target.z); }
  e.cam.x.step(dt); e.cam.y.step(dt); const z = e.zoom = Math.exp(e.cam.z.step(dt)), { X, Y } = camera(m, e);
  m.querySelector('[data-world]')!.setAttribute('transform', `translate(${X(0)} ${Y(0)}) scale(${z})`);

  /* Trucks glide between two GPS points. Those that would cover each other move apart a little. */
  const seen = s.cards.flatMap((t) => {
    const r = s.routes.get(t.orderId)!, on = t === s.chosen, first = project(r.stops[r.now]!.lat, r.stops[r.now]!.lng), real = t.position ? project(t.position.lat, t.position.lng) : first;
    let k = e.trucks.get(t.orderId); if (!k) { k = { x: new Spring(real[0], 2), y: new Spring(real[1], 2), r: new Spring(0, 5) }; e.trucks.set(t.orderId, k); }
    [k.x.to, k.y.to] = on && s.ghost ? [s.ghost.x, s.ghost.y] : real;
    if (on && s.ghost) { k.x.jump(k.x.to); k.y.jump(k.y.to); }
    const x = k.x.step(dt), y = k.y.step(dt); return [{ t, r, on, wx: x, wy: y, x: X(x), y: Y(y) }];
  });
  if (seen.length <= 40) for (let k = 0; k < 3; k++) for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) { const a = seen[i]!, b = seen[j]!; if (a.on || b.on) continue; let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy) || 0.01; if (d < 38) { if (d < 0.1) { dx = 0.01; dy = 0; } const push = (38 - d) / 2 / d; a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push; } }
  for (const o of seen) {
    const el = m.querySelector<HTMLElement>(`[data-truck="${o.t.orderId}"]`); if (!el) continue;
    el.style.transform = `translate(${o.x}px,${o.y}px)`; el.style.zIndex = o.on ? '5' : '3'; el.style.opacity = s.chosen && !o.on ? '0.3' : '1';
    const nose = el.querySelector<HTMLElement>('[data-nose]'); if (nose) nose.style.transform = `rotate(${o.on && s.ghost ? s.ghost.angle : heading(o.t, o.r)}deg)`;
  }
  /* More than forty trucks: the others are dots on one canvas, so a thousand trucks stay smooth. */
  const dpr = Math.min(2, devicePixelRatio || 1), w = m.clientWidth, h = m.clientHeight, rest = s.shown.slice(MAX_CARDS), g = canvas.getContext('2d')!;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  if (rest.length) {
    const css = getComputedStyle(document.documentElement); if (!colours.edge) colours = { edge: css.getPropertyValue('--c-sheet') };
    g.globalAlpha = s.chosen ? 0.3 : 1; g.lineWidth = 2; g.strokeStyle = colours.edge!;
    for (const t of rest) { if (!t.position) continue; const [x, y] = project(t.position.lat, t.position.lng); g.fillStyle = colours[t.event.type] ??= css.getPropertyValue(`--ev-${t.event.type.replace('_', '-')}`); g.beginPath(); g.arc(X(x), Y(y), 7, 0, 7); g.fill(); g.stroke(); }
    g.globalAlpha = 1;
  }
  cityNames(m, s, seen, X, Y, z);

  const line = (n: string, d: string) => m.querySelector(`[data-line="${n}"]`)!.setAttribute('d', d), r = e.reveal.step(dt), me = seen.find((o) => o.on);
  if (s.chosen && s.route && me) {
    const R = s.route, standing = isStanding(s.chosen.event.type), here: XY = [me.wx, me.wy], d = s.ghost ? 0 : distance(s.chosen, R), next = R.at[R.now]!, limit = d + (R.total - d) * r;
    const until = s.ghost ? s.past.findIndex((p) => p === s.ghost) + 1 : s.past.length, from = Math.floor((1 - r) * until), start = R.stops[0]!.completedAt;
    const driven = s.past.slice(from, until).filter((p) => !start || p.at >= start).map((p): XY => [p.x, p.y]);
    line('done', s.past.length > 1 ? draw(driven.length ? [...driven, here] : []) : R.now ? part(R, d - d * r, d) : '');
    const ahead = s.ghost ? draw([here, ...s.past.slice(until).filter((_, i) => i % 3 === 0).map((p): XY => [p.x, p.y])]) : R.now === 0 && !standing ? draw([here, R.line[0]!]) : part(R, d, Math.min(next, limit));
    line('next', ahead); line('flow', standing || s.ghost ? '' : ahead); line('later', limit > next ? part(R, next, limit) : '');
    if (!calm()) m.querySelector('[data-line="flow"]')!.setAttribute('stroke-dashoffset', String(-time * 26));
    m.querySelectorAll<HTMLElement>('[data-pin]').forEach((el, k) => { const q = R.stops[k]; if (!q) return; const [x, y] = project(q.lat, q.lng), show = r > (k / R.stops.length) * 0.8; el.style.transform = `translate(${X(x)}px,${Y(y)}px)`; el.style.opacity = show ? '1' : '0'; el.style.scale = show ? '1' : '.4'; });
    pinNames(m, R, me, X, Y);
  } else for (const n of ['done', 'next', 'flow', 'later']) line(n, '');
  const hover = e.hover && e.hover !== s.chosen?.orderId ? s.routes.get(e.hover) : null; line('peek', hover ? part(hover, 0, hover.total) : '');
}
function heading(t: Trip, r: Route) {
  if (t.position?.heading !== null && t.position?.heading !== undefined) return t.position.heading - 90;
  const a = pointAt(r, distance(t, r)), b = pointAt(r, Math.min(r.total, distance(t, r) + 1)); return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}
type Seen = { on: boolean; x: number; y: number };
/** City names step aside when a truck stands on them. */
function cityNames(m: HTMLElement, s: Scene, seen: Seen[], X: (n: number) => number, Y: (n: number) => number, z: number) {
  const names: number[][] = [];
  for (const el of m.querySelectorAll<HTMLElement>('[data-city]')) {
    const id = Number(el.dataset.city), city = s.cities.get(id), at = city && project(city.lat, city.lng); if (!at) { el.style.opacity = '0'; continue; }
    const x = X(at[0]), y = Y(at[1]), label = el.querySelector<HTMLElement>('[data-name]')!, w = label.offsetWidth, own = !!s.route?.stops.some((q) => q.cityId === id); el.style.transform = `translate(${x}px,${y}px)`; el.style.opacity = own || z > 9 ? '0' : '1';
    const rect = ([a, b]: number[]) => [x + a!, y + b! - 9, x + a! + w, y + b! + 9], hit = ([a, b]: number[]) => seen.some((o) => o.x > x + a! - 18 && o.x < x + a! + w + 18 && Math.abs(o.y - y - b!) < 25), meets = (p: number[]) => { const q = rect(p); return names.some((d) => q[0]! < d[2]! && q[2]! > d[0]! && q[1]! < d[3]! && q[3]! > d[1]!); };
    const best = [[10, 0], [-10 - w, 0], [-w / 2, 17], [-w / 2, -17], [28, 0], [-28 - w, 0], [-w / 2, 33], [-w / 2, -33]].find((p) => !hit(p) && !meets(p));
    label.style.opacity = best ? '1' : '0'; if (best) { label.style.transform = `translate(${best[0]}px,${best[1]}px)`; if (el.style.opacity === '1') names.push(rect(best)); }
  }
}
/** Each stop name takes the first free side of its pin. */
function pinNames(m: HTMLElement, r: Route, me: Seen, X: (n: number) => number, Y: (n: number) => number) {
  const at = r.stops.map((q) => { const [x, y] = project(q.lat, q.lng); return [X(x), Y(y)] as XY; }), taken = [...at.map(([x, y]) => [x - 15, y - 15, x + 15, y + 15]), [me.x - 24, me.y - 24, me.x + 24, me.y + 24]];
  m.querySelectorAll<HTMLElement>('[data-pin]').forEach((el, k) => {
    const p = at[k], tag = el.querySelector<HTMLElement>('[data-side]')!; if (!p) return;
    const w = tag.offsetWidth, [x, y] = p, over = Math.hypot(me.x - x, me.y - y) < 30, g = over ? 30 : 20, spots = [[g, -18], [-g - w, -18], [-w / 2, -g - 34], [-w / 2, over ? 28 : 17]], box = ([a, b]: number[]) => [x + a! - 2, y + b!, x + a! + w + 2, y + b! + 36];
    const cost = (q: number[]) => { const c = box(q); return taken.reduce((sum, d) => sum + Math.max(0, Math.min(c[2]!, d[2]!) - Math.max(c[0]!, d[0]!)) * Math.max(0, Math.min(c[3]!, d[3]!) - Math.max(c[1]!, d[1]!)), 0) + (c[1]! < 150 ? 900 : 0) + (c[0]! < 90 || c[2]! > m.clientWidth - 20 ? 500 : 0); };
    let best = 0; spots.forEach((q, i) => { if (cost(q) < cost(spots[best]!) - 1) best = i; }); tag.style.transform = `translate(${spots[best]![0]}px,${spots[best]![1]}px)`; tag.style.textAlign = best === 1 ? 'right' : best > 1 ? 'center' : 'left'; taken.push(box(spots[best]!));
  });
}
