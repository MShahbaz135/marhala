'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '@/lib/app';
import { Icon, IconName } from './icon';
import { scaleTop } from './scale';

/** Movement of a graph always comes from a real change: the first numbers, another period, or a new value. Rule: docs/DESIGN.md, "Graphs". */
const TIME = 550;
/** A number that counts from what is on the screen to its new value. */
export function Rolling({ value, show }: { value: number; show: (n: number) => ReactNode }) {
  const [shown, setShown] = useState(0), at = useRef(0);
  useEffect(() => {
    const from = at.current, began = performance.now(), put = (n: number) => { at.current = n; setShown(n); };
    let frame = 0;
    const step = (now: number) => { const x = Math.min(1, Math.max(0, (now - began) / TIME)); put(x < 1 ? from + (value - from) * (1 - (1 - x) ** 4) : value); if (x < 1) frame = requestAnimationFrame(step); };
    const still = from === value || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!still) frame = requestAnimationFrame(step);
    const end = setTimeout(() => put(value), still ? 0 : TIME + 200); // a tab in the background draws no frames
    return () => { cancelAnimationFrame(frame); clearTimeout(end); };
  }, [value]);
  return <bdi className="tabular-nums">{show(Math.round(shown))}</bdi>;
}

export type Pair = { name: string; long: string; a: number; b: number };
/** Two series side by side in every period, for example new shippers and new carriers. Mouse, finger and Tab show the numbers. */
export function Columns({ label, items, a, b }: { label: string; items: Pair[]; a: string; b: string }) {
  const { f } = useApp(), [hot, setHot] = useState<number | null>(null), top = scaleTop(Math.max(0, ...items.flatMap((x) => [x.a, x.b]))), now = hot === null ? undefined : items[hot];
  const bar = (v: number, colour: string) => <span className={`bar-up w-1/3 max-w-6 rounded-t-small transition-[height] duration-550 ${colour}`} style={{ height: `${(v / top) * 100}%` }} />;
  return (
    <div className="relative h-80 desk:h-102" onMouseLeave={() => setHot(null)}>
      <div className="absolute inset-x-0 top-2 bottom-8 ms-10">
        {[0, 1, 2, 3, 4].map((n) => <span key={n} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ bottom: `${n * 25}%` }}><span className="absolute -start-10 -top-2.5 w-8 text-end text-tiny text-ink-faint">{f.short((top * n) / 4)}</span></span>)}
        <ol aria-label={label} className="absolute inset-0 flex">
          {items.map((x, n) => (
            <li key={n} className="h-full min-w-0 flex-1">
              <button type="button" aria-label={`${x.long}: ${a} ${f.number(x.a)}, ${b} ${f.number(x.b)}`} onMouseEnter={() => setHot(n)} onFocus={() => setHot(n)} onBlur={() => setHot(null)} onClick={() => setHot(n)} className={`relative flex size-full items-end justify-center gap-0.5 rounded-small transition-colors ${hot === n ? 'bg-ground-soft' : ''}`}>
                {bar(x.a, 'bg-accent')}{bar(x.b, 'bg-graph-second')}
                <span className={`absolute inset-x-0 top-full mt-1.5 text-center text-tiny whitespace-nowrap ${hot === n ? 'text-ink' : 'text-ink-faint'} ${items.length > 7 && n % 2 !== (items.length - 1) % 2 ? 'max-tab:hidden' : ''}`}>{x.name}</span>
              </button>
            </li>))}
        </ol>
        {now && <span aria-hidden className="pointer-events-none absolute z-1 w-0 transition-all" style={{ insetInlineStart: `clamp(5.5rem, ${((hot! + 0.5) / items.length) * 100}%, calc(100% - 5.5rem))`, bottom: `${Math.min(64, (Math.max(now.a, now.b) / top) * 100)}%` }}>
          <span className="fade absolute -start-22 bottom-2 grid w-44 gap-1 rounded-control bg-ink px-4 py-3 text-small text-on-ink">
            <span className="text-tiny">{now.long}</span>
            {([[a, now.a, 'bg-accent'], [b, now.b, 'bg-graph-second']] as const).map(([name, v, colour]) => <span key={name} className="flex items-center gap-2"><span className={`h-1 w-3 rounded-pill ${colour}`} /><span className="min-w-0 flex-1 truncate">{name}</span><b className="font-semibold">{f.number(v)}</b></span>)}
          </span></span>}
      </div>
    </div>);
}
/** The name of a series with its colour and its total. */
export const Series = ({ second, name, children }: { second?: boolean; name: string; children: ReactNode }) => <span className="flex items-center gap-2"><span aria-hidden className={`size-3 rounded-small ${second ? 'bg-graph-second' : 'bg-accent'}`} />{name}<b className="text-lead font-medium">{children}</b></span>;

/** Small bars under a number. The newest one is the strong one. Only a picture: the number and its text stand beside it. */
export function MiniBars({ values }: { values: number[] }) {
  const top = Math.max(1, ...values);
  return <span aria-hidden className="flex h-9 items-end gap-0.5">{values.map((v, n) => <span key={n} className={`bar-up min-w-0 flex-1 rounded-t-small transition-[height] duration-550 ${n === values.length - 1 ? 'bg-accent' : 'bg-graph-pale'}`} style={{ height: `${Math.max(6, (v / top) * 100)}%` }} />)}</span>;
}
/** One number in its two parts, for example 2 close today and 3 later. */
export const TwoParts = ({ a, b }: { a: number; b: number }) => (
  <span aria-hidden className="flex h-9 items-end"><span className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-pill bg-control">{a + b > 0 && <><span className="spread bg-accent transition-[flex-grow] duration-550" style={{ flexGrow: a }} /><span className="spread bg-graph-pale transition-[flex-grow] duration-550" style={{ flexGrow: b }} /></>}</span></span>);

const Ring = ({ children, size }: { children: ReactNode; size: string }) => <svg aria-hidden viewBox="0 0 120 120" className={`block -rotate-90 ${size}`} fill="none">{children}</svg>;
export type Slice = { key: string; name: string; n: number; icon: IconName; colour: string };
/** Several parts of one number, with the list beside it. Pointing at a part shows it in the middle. */
export function PartsRing({ items, unit }: { items: Slice[]; unit: string }) {
  const { f } = useApp(), [hot, setHot] = useState<string | null>(null), all = items.reduce((s, x) => s + x.n, 0), now = items.find((x) => x.key === hot && x.n);
  let at = 0;
  const parts = items.map((x) => { const from = at, size = all ? (x.n / all) * 100 : 0; at += size; return { ...x, from, size }; });
  return (
    <div className="grid items-center gap-5 tab:max-desk:grid-cols-2" onMouseLeave={() => setHot(null)}>
      <div className="relative mx-auto size-42">
        <Ring size="size-42"><circle cx="60" cy="60" r="50" strokeWidth="12" className="stroke-control" />
          {parts.map((x) => <circle key={x.key} cx="60" cy="60" r="50" pathLength="100" strokeWidth={hot === x.key ? 17 : 12} stroke={x.colour} strokeDasharray={`${x.size && Math.max(0.5, x.size - (x.size < 100 ? 1.2 : 0))} 100`} strokeDashoffset={-x.from} onMouseEnter={() => setHot(x.key)} className="draw transition-all duration-550" style={{ opacity: !x.n ? 0 : now && now.key !== x.key ? 0.35 : 1 }} />)}</Ring>
        <p className="pointer-events-none absolute inset-0 grid place-content-center justify-items-center text-center"><span className="text-page font-light">{now ? f.number(now.n) : <Rolling value={all} show={f.number} />}</span><span className="max-w-26 text-tiny text-ink-soft">{now ? now.name : unit}</span></p>
      </div>
      <ul className="grid">{items.map((x) => <li key={x.key} onMouseEnter={() => setHot(x.key)} className={`flex min-h-9 items-center gap-2.5 rounded-small px-2.5 transition-colors ${hot === x.key ? 'bg-ground-soft' : ''}`}><span style={{ color: x.colour }}><Icon name={x.icon} /></span><span className="min-w-0 flex-1">{x.name}</span><b className="font-medium">{f.number(x.n)}</b></li>)}</ul>
    </div>);
}
/** A part of a whole in percent. */
export function ShareRing({ part, whole, text }: { part: number; whole: number; text: string }) {
  const percent = whole ? Math.round((part / whole) * 100) : 0;
  return (
    <div className="relative mx-auto size-52">
      <Ring size="size-52"><circle cx="60" cy="60" r="52" strokeWidth="11" className="stroke-accent-soft" />{percent > 0 && <circle cx="60" cy="60" r="52" pathLength="100" strokeWidth="11" strokeLinecap="round" strokeDasharray={`${percent} 100`} className="draw stroke-accent transition-all duration-550" />}</Ring>
      <p className="absolute inset-0 grid place-content-center justify-items-center gap-1 text-center"><span className="text-hero font-light"><Rolling value={percent} show={(n) => `${n}%`} /></span><span className="text-small text-ink-soft">{text}</span></p>
    </div>);
}
/** A short list from most to least. */
export function Ranking({ items }: { items: { key: string; name: ReactNode; n: number }[] }) {
  const { f } = useApp(), top = Math.max(1, ...items.map((x) => x.n));
  return <ol className="grid gap-4">{items.map((x) => <li key={x.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5"><span className="min-w-0">{x.name}</span><b className="font-medium"><Rolling value={x.n} show={f.number} /></b><span aria-hidden className="col-span-2 h-2 overflow-hidden rounded-pill bg-control"><span className="spread block h-full rounded-pill bg-accent transition-[width] duration-550" style={{ width: `${(x.n / top) * 100}%` }} /></span></li>)}</ol>;
}
