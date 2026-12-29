'use client';
import Link from 'next/link';
import { useState, type CSSProperties, type ReactNode } from 'react';
import type { Answer } from '@/lib/api';
import { can, groupOf, isAdmin, Me, useApp, useGet, useMe, useName, useNow, useWords } from '@/lib/app';
import { common, events } from '@/lib/words';
import { ButtonLink, Columns, Icon, IconName, Loaded, MiniBars, Notice, Page, PartsRing, Ranking, Rolling, Series, ShareRing, Sheet, Tabs, TwoParts, Way } from '@/ui';
import { words } from './words';

type Graphs = Answer<'/dashboard/graphs'>;
type Group = 'staff' | 'shipper' | 'carrier';
type Period = Graphs['period'];
type Word = Extract<keyof (typeof words)['en'], string>;

export function Home() {
  const { base } = useApp(), t = useWords(words), me = useMe().data;
  if (!me) return null;
  if (me.company && me.company.status !== 'approved') return (
    <Page title={t(me.company.status === 'pending' ? 'pending_title' : 'rejected_title')} narrow><Notice kind={me.company.status === 'pending' ? 'info' : 'warn'} action={isAdmin(me) && <ButtonLink look="main" href={`${base}/company`}>{t('documents')}</ButtonLink>}>{me.company.status === 'pending' ? t('pending') : t('rejected', { reason: me.company.rejectionReason ?? '' })}</Notice></Page>);
  if (me.role === 'driver') return <Page title={t('driver')} narrow>{null}</Page>;
  if (groupOf(me) === 'staff' && !can(me, 'dashboard:read')) return <Page title={t('staff_home', { name: me.fullName.split(' ')[0]! })} narrow><Notice>{t('staff_home_text')}</Notice></Page>;
  return <Dashboard me={me} />;
}

const MAIN: Record<Group, [word: Word, path: string, icon: IconName]> = { staff: ['check_companies', 'companies', 'company'], shipper: ['new_booking', 'bookings/new', 'plus'], carrier: ['find_work', 'browse', 'search'] };
function Dashboard({ me }: { me: Me }) {
  const { base } = useApp(), t = useWords(words), group = groupOf(me) as Group, now = useNow(60_000), [period, setPeriod] = useState<Period>('days');
  const graphs = useGet('/dashboard/graphs', { period }, { refreshInterval: 30_000 }), hour = Number(new Date(now + 3 * 3_600_000).toISOString().slice(11, 13)), [word, path, icon] = MAIN[group];
  return (
    <Page title={t(hour < 12 ? 'hello_1' : hour < 18 ? 'hello_2' : 'hello_3', { name: me.fullName.split(' ')[0]! })} actions={<>
      <Tabs label={t('period')} value={period} onChange={setPeriod} options={(['days', 'weeks', 'months'] as const).map((p) => [p, t(p)])} />
      {(group !== 'staff' || can(me, 'companies:read')) && <ButtonLink look="main" icon={icon} href={`${base}/${path}`}>{t(word)}</ButtonLink>}</>}>
      <Needs me={me} />
      <Loaded of={graphs}>{(g) => <Widgets g={g} group={group} />}</Loaded>
    </Page>);
}

/** Work that waits for this person. Nothing is shown when nothing waits. */
const NEEDS: Record<Group, [count: string, word: Word, path: string, icon: IconName][]> = {
  staff: [['bookingsNeedPrice', 'need_price', 'bookings', 'money'], ['ordersWithoutDriver', 'need_driver', 'orders', 'person']],
  shipper: [['bookingsNeedPrice', 'need_price', 'bookings', 'money']],
  carrier: [['ordersWithoutDriver', 'need_driver', 'orders', 'person'], ['documentsExpiring', 'need_papers', 'papers', 'file']],
};
function Needs({ me }: { me: Me }) {
  const group = groupOf(me) as Group, { base } = useApp(), t = useWords(words), counts = useGet('/dashboard', undefined, { refreshInterval: 30_000 }).data?.counts as Record<string, number> | undefined, list = NEEDS[group].filter(([k, , path]) => counts?.[k] && (group !== 'staff' || can(me, `${path as 'bookings' | 'orders'}:read`)));
  if (!list.length) return null;
  return <ul aria-label={t('needs')} className="fade flex flex-wrap gap-2">{list.map(([k, word, path, icon]) => <li key={k}><Link href={`${base}/${path}`} className="flex min-h-11 items-center gap-2 rounded-pill bg-warning-soft ps-4 pe-3 font-medium text-warning shadow-sheet transition-shadow hover:shadow-glass"><Icon name={icon} />{t(word, { n: counts![k]! })}<Icon name="next" size={16} /></Link></li>)}</ul>;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
type Card = { icon: IconName; word: Word; path: string; value: number; picture: ReactNode; note: ReactNode; money?: boolean };
/** The names of the periods under a graph, short and long. */
function useNames() {
  const { f } = useApp(), t = useWords(words);
  return (period: Period, start: string): [string, string] => period === 'days' ? [f.weekday(start), `${f.weekday(start)} ${f.date(start)}`] : period === 'weeks' ? [f.date(start), t('week_of', { date: f.date(start) })] : [f.month(start), f.monthYear(start)];
}
function Widgets({ g, group }: { g: Graphs; group: Group }) {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), ev = useWords(events), name = useName(), names = useNames();
  const series = (k: string) => g.series[k] ?? { now: [], before: 0 }, now = (k: string) => g.now[k] ?? 0;
  /** Money is compared in riyals, so that a card never says "0 more". */
  const change = (k: string, money?: boolean) => { const n = Math.round((sum(series(k).now) - series(k).before) / (money ? 100 : 1)), size = money ? `${f.short(Math.abs(n))} ${c('sar')}` : f.number(Math.abs(n)); return n ? t(n > 0 ? 'more' : 'less', { n: size }) : t('same'); };
  const counted = (icon: IconName, word: Word, path: string, k: string, money?: boolean): Card => ({ icon, word, path, money, value: sum(series(k).now), picture: <MiniBars key={g.period} values={series(k).now} />, note: change(k, money) });
  const parts = (icon: IconName, word: Word, path: string, a: number, b: number, note: string, value = a + b): Card => ({ icon, word, path, value, picture: <TwoParts a={a} b={b} />, note });
  const closing = `${t('today', { n: now('closeToday') })} · ${t('later', { n: now('closeLater') })}`, truck = g.trucks, driving = truck.to_pickup + truck.in_transit + truck.arriving, stopped = truck.loading + truck.unloading;
  const cards: Record<Group, () => Card[]> = {
    staff: () => [counted('company', 'shippers', 'companies', 'shippers'), counted('truck', 'carriers', 'companies', 'carriers'), parts('person', 'approval', 'companies', now('shippersWaiting'), now('carriersWaiting'), t('approval_parts', { a: now('shippersWaiting'), b: now('carriersWaiting') })), counted('booking', 'accepted', 'bookings', 'accepted')],
    shipper: () => [counted('check', 'accepted_by', 'bookings', 'accepted'), parts('booking', 'no_carrier', 'bookings', now('closeToday'), now('closeLater'), closing), parts('truck', 'road', 'tracking', driving, stopped, t('road_parts', { a: driving, b: stopped })), counted('order', 'delivered', 'orders', 'delivered')],
    carrier: () => [parts('search', 'can_accept', 'browse', now('closeToday'), now('closeLater'), closing), counted('check', 'accepted_you', 'bookings', 'accepted'), parts('people', 'free', 'drivers', now('driversFree'), now('driversDriving'), t('free_parts', { n: now('driversDriving') }), now('driversFree')), counted('money', 'income', 'reports', 'income', true)],
  };
  const [title, a, aName, b, bName] = ({ staff: ['companies', 'shippers', 'shippers_short', 'carriers', 'carriers_short'], shipper: ['your_bookings', 'booked', 'booked', 'accepted', 'accepted_short'], carrier: ['work', 'offered', 'offered', 'accepted', 'accepted_you'] } as const)[group];
  const slices = (['waiting', 'to_pickup', 'loading', 'in_transit', 'arriving', 'unloading'] as const).map((k) => ({ key: k, name: ev(k), n: truck[k], icon: k as IconName, colour: `var(--ev-${k.replace('_', '-')})` }));
  const { now: share, before } = g.share, all = { staff: 'companies', shipper: 'bookings', carrier: 'browse' }[group], late = (n: number) => ({ animationDelay: `${n * 70}ms` }) as CSSProperties;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 tab:gap-5 desk:grid-cols-4">{cards[group]().map((x, n) => <div key={x.word} className="rise min-w-0" style={late(n)}><Stat card={x} href={`${base}/${x.path}`} /></div>)}</div>
      <div className="rise grid gap-5 desk:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]" style={late(3)}>
        <Sheet title={t(title)} actions={<span className="flex flex-wrap gap-x-5 gap-y-1"><Series name={t(aName)}><Rolling value={sum(series(a).now)} show={f.number} /></Series><Series second name={t(bName)}><Rolling value={sum(series(b).now)} show={f.number} /></Series></span>}>
          <Columns key={g.period} label={t(title)} a={t(aName)} b={t(bName)} items={g.starts.map((start, i) => { const [short, long] = names(g.period, start); return { name: short, long, a: series(a).now[i] ?? 0, b: series(b).now[i] ?? 0 }; })} />
        </Sheet>
        <Sheet title={t('trucks')}>{slices.some((x) => x.n) ? <PartsRing items={slices} unit={t('trips')} /> : <p className="text-ink-soft">{t('no_trucks')}</p>}</Sheet>
      </div>
      <div className="rise grid items-stretch gap-5 desk:grid-cols-3" style={late(5)}>
        <Sheet title={t(({ staff: 'routes', shipper: 'who', carrier: 'where' } as const)[group])}>{g.top.length ? <Ranking items={g.top.map((x) => ({ key: x.company?.nameEn ?? `${x.from?.nameEn}-${x.to?.nameEn}`, name: x.company ? <bdi>{name(x.company)}</bdi> : x.to ? <Way from={name(x.from)} to={name(x.to)} /> : name(x.from), n: x.value }))} /> : <p className="text-ink-soft">{t(group === 'carrier' ? 'no_work' : 'no_top')}</p>}</Sheet>
        <Sheet title={t(group === 'carrier' ? 'share_you' : 'share')}>{share.whole ? <div className="grid gap-4"><ShareRing part={share.part} whole={share.whole} text={t('of', { a: f.number(share.part), b: f.number(share.whole) })} />{before.whole > 0 && <p className="text-center text-small text-ink-soft">{t('share_before', { n: Math.round((before.part / before.whole) * 100) })}</p>}</div> : <p className="text-ink-soft">{t('share_none')}</p>}</Sheet>
        <Sheet flush title={t(({ staff: 'approval', shipper: 'no_carrier', carrier: 'open_bookings' } as const)[group])} actions={g.waiting.length > 0 && <ButtonLink small href={`${base}/${all}`}>{t('see_all')}</ButtonLink>}>
          {g.waiting.length ? <ul className="pt-2">{g.waiting.map((x) => (
            <li key={x.id}><Link href={`${base}/${x.company ? 'companies' : 'bookings'}/${x.id}`} className="flex min-h-16 items-center gap-3 border-t border-line px-5 py-2.5 transition-colors hover:bg-ground-soft tab:px-6">
              <span className="min-w-0 flex-1"><span className="block font-medium">{x.company ? <bdi>{name(x.company)}</bdi> : <Way from={name(x.from)} to={name(x.to)} />}</span>
                <span className="block text-small text-ink-soft">{x.company ? `${c(x.company.kind)} · ${t('since', { time: f.when(x.at) })}` : <><bdi>{x.carrierHalalas === null ? x.number : f.money(x.carrierHalalas)}</bdi>{` · ${t('closes', { time: f.when(x.at) })}`}</>}</span></span>
              <Icon name="next" size={16} className="text-ink-faint" /></Link></li>))}</ul>
            : <p className="px-5 pt-2 pb-6 text-ink-soft tab:px-6">{t(({ staff: 'no_company', shipper: 'no_waiting', carrier: 'no_work' } as const)[group])}</p>}
        </Sheet>
      </div>
    </>);
}
/** One big number with its small graph. The whole card opens the list behind it. */
function Stat({ card, href }: { card: Card; href: string }) {
  const { f } = useApp(), t = useWords(words), c = useWords(common);
  /** Arabic writes a word for "thousand". It stands small beside the number, because the big size has no room for it. */
  const riyals = (n: number) => { const [number, ...word] = f.short(n / 100).split(/\s/); return <>{number}<span className="ms-2 text-small font-normal [letter-spacing:0] text-ink-soft">{[...word, c('sar')].join(' ')}</span></>; };
  return (
    <Link href={href} className="flex h-full flex-col rounded-card bg-sheet p-4 shadow-sheet transition-[translate,box-shadow] duration-350 hover:-translate-y-0.5 hover:shadow-glass tab:p-5">
      <span className="flex min-h-11 items-center gap-2.5"><span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-pill bg-accent-soft text-accent-press max-tab:hidden"><Icon name={card.icon} /></span><h2 className="font-medium">{t(card.word)}</h2></span>
      <span className="mt-2 whitespace-nowrap text-page font-light tab:text-hero"><Rolling value={card.value} show={card.money ? riyals : f.number} /></span>
      <span className="mt-auto pt-3">{card.picture}</span>
      <span className="mt-2.5 text-small text-ink-soft">{card.note}</span>
    </Link>);
}
