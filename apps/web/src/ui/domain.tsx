'use client';
import type { CSSProperties, ReactNode } from 'react';
import { useApp, useWords } from '@/lib/app';
import { bookingStates, common, events, orderStates } from '@/lib/words';
import { Code, Tag } from './basic';
import { Icon, IconName } from './icon';

export type EventType = keyof (typeof events)['en'];
/** The colour of an event as the CSS variable `--tone`, for `text-tone`, `bg-tone` and `border-tone` inside. */
export const tone = (type: EventType) => ({ '--tone': `var(--ev-${type.replace('_', '-')})` }) as CSSProperties;
const OF_STATUS: Record<string, EventType> = { created: 'waiting', assigned: 'waiting', driver_accepted: 'to_pickup', loading: 'loading', in_transit: 'in_transit', delivered: 'finished', partly_delivered: 'finished', not_delivered: 'cancelled', cancelled: 'cancelled' };

/** What the truck does now, with its icon and colour. `big` stands beside a page title, on its own white pill: the colours are too pale on the ground. */
export function EventTag({ type, text, big }: { type: EventType; text?: ReactNode; big?: boolean }) {
  const t = useWords(events);
  return <span style={tone(type)} className={`inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-tone ${big ? 'rounded-pill bg-sheet py-1.5 ps-3 pe-4 text-lead shadow-sheet' : ''}`}><Icon name={type} size={big ? 24 : 20} />{text ?? t(type)}</span>;
}
/** An order in a list. */
export function OrderTag({ status, big }: { status: keyof (typeof orderStates)['en']; big?: boolean }) { const t = useWords(orderStates); return <EventTag big={big} type={OF_STATUS[status]!} text={t(status)} />; }
const BOOKING_TAG = { needs_price: 'warn', open: 'accent', accepted: 'accent', in_progress: 'accent', completed: 'good', cancelled: 'calm' } as const;
export function BookingTag({ status }: { status: keyof typeof BOOKING_TAG }) { const t = useWords(bookingStates); return <Tag kind={BOOKING_TAG[status]}>{t(status)}</Tag>; }
export const Money = ({ halalas, big }: { halalas: number | null | undefined; big?: boolean }) => { const { f } = useApp(); return <bdi className={big ? 'text-page font-medium' : 'whitespace-nowrap'}>{f.money(halalas)}</bdi>; };
export const Phone = ({ number }: { number: string | null | undefined }) => number ? <a href={`tel:${number}`} className="relative z-1 rounded-small text-accent underline-offset-4 hover:underline"><Code>{number}</Code></a> : <>–</>;
/** `Riyadh warehouse → Jeddah branch`, with the number of stops between them. */
export function Way({ from, to, stops }: { from: string; to: string; stops?: number }) {
  return <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2">{from}<Icon name="next" size={16} className="text-ink-faint" />{!!stops && stops > 2 && <><span className="rounded-pill bg-control px-2 text-tiny">+{stops - 2}</span><Icon name="next" size={16} className="text-ink-faint" /></>}{to}</span>;
}
/** One end of a route in a list: the name of the place, and its address below. Each takes two lines at most and then ends with "…"; the page behind the row has all of it. */
export function Place({ name, address, more = 0 }: { name: string; address: string; more?: number }) {
  const t = useWords(common);
  return <span className="grid min-w-0 justify-items-start max-tab:justify-items-end tab:max-w-52 tab:min-w-24"><span dir="auto" className="line-clamp-2 text-start wrap-anywhere">{name}</span><span dir="auto" className="line-clamp-2 text-start text-small wrap-anywhere text-ink-soft">{address}</span>{more > 0 && <span className="text-small text-ink-soft">{t('more_stops', { n: more })}</span>}</span>;
}

export type RailStop = { id: string; seq: number; kind: 'pickup' | 'delivery'; name: string; status: string; note?: ReactNode; side?: ReactNode };
/** The stops of an order from top to bottom. Square = pickup, circle = delivery, filled = done, crossed = failed. */
export function StopList({ stops, current, event }: { stops: RailStop[]; current?: string | null; event?: EventType }) {
  const t = useWords(common);
  return (
    <ol style={tone(event ?? 'in_transit')} className="grid">
      {stops.map((s, n) => {
        const done = s.status === 'completed', failed = s.status === 'failed', skipped = s.status === 'skipped', now = s.id === current;
        return (
          <li key={s.id} aria-current={now ? 'step' : undefined} className="relative grid grid-cols-[2rem_minmax(0,1fr)_auto] gap-x-3 pb-6 last:pb-0">
            {n < stops.length - 1 && <span aria-hidden className={`absolute start-4 top-4 -ms-px h-full border-s-2 ${done || failed || skipped ? 'border-tone' : 'border-dotted border-route-later'}`} />}
            <span aria-hidden className={`relative z-1 grid size-8 place-items-center text-tiny font-semibold ${s.kind === 'pickup' ? 'rounded-small' : 'rounded-pill'} ${failed ? 'bg-danger text-on-accent' : done ? 'bg-tone text-on-accent' : now ? 'border-2 border-tone bg-sheet text-tone' : 'border-2 border-line-strong bg-sheet text-ink-soft'}`}>{failed ? <Icon name="close" size={16} /> : done ? <Icon name="check" size={16} /> : s.seq}</span>
            <div className={`min-w-0 pt-1 ${skipped ? 'text-ink-faint line-through' : ''}`}><p className="font-medium wrap-anywhere">{s.name}</p><p className="text-small text-ink-soft">{t(s.kind)}</p>{s.note && <div className="mt-1 text-small text-ink-soft">{s.note}</div>}</div>
            {s.side && <div className="pt-1 text-end text-small">{s.side}</div>}
          </li>);
      })}
    </ol>);
}
/** A choice from a short list as big rows, for example a driver or a vehicle. */
export function Choice({ name, value, checked, onChange, title, children, disabled }: { name: string; value: string; checked: boolean; onChange: (v: string) => void; title: ReactNode; children?: ReactNode; disabled?: boolean }) {
  return (
    <label className={`flex min-h-16 cursor-pointer items-center gap-4 rounded-control px-4 py-3 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-accent ${checked ? 'bg-accent-soft' : 'bg-control hover:bg-control-press'} ${disabled ? 'opacity-50' : ''}`}>
      <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={() => onChange(value)} className="peer sr-only" />
      <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-pill border-2 ${checked ? 'border-accent bg-accent text-on-accent' : 'border-line-strong bg-sheet'}`}>{checked && <Icon name="check" size={16} />}</span>
      <span className="min-w-0 flex-1"><span className="block font-medium">{title}</span>{children && <span className="block text-small text-ink-soft">{children}</span>}</span>
    </label>);
}
/** One number that opens a list. */
export function Count({ icon, children, value, warn }: { icon: IconName; children: ReactNode; value: number | undefined; warn?: boolean }) {
  const { f } = useApp();
  return <span className="flex items-center gap-4"><span className={`grid size-11 shrink-0 place-items-center rounded-pill ${warn && value ? 'bg-warning-soft text-warning' : 'bg-control text-ink-soft'}`}><Icon name={icon} /></span><span className="min-w-0 flex-1">{children}</span><span className="text-heading font-light">{value === undefined ? '–' : f.number(value)}</span></span>;
}
