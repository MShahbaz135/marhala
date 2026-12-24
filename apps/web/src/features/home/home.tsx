'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { groupOf, isAdmin, Me, useApp, useGet, useMe, useNow, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common, events } from '@/lib/words';
import { ButtonLink, Code, Count, EventTag, Icon, IconName, Notice, OrderTag, Page, Sheet, Split, Table, Way } from '@/ui';

const words = both({
  en: { hello_1: 'Good morning, {name}', hello_2: 'Good afternoon, {name}', hello_3: 'Good evening, {name}', now: 'What needs you now', all_good: 'Nothing waits for you.', road: 'On the road now', no_road: 'No truck is on the road.', recent: 'Last orders', no_orders: 'No orders yet.', month: 'This month', week: 'Orders of the last 14 days', per_day: '{date}: {n}', new_booking: 'New booking', find_work: 'Find work', open_map: 'Open the map', to: 'to {place}', at: 'at {place}',
    bookingsOpen: 'Bookings open for carriers', bookingsNeedPrice: 'Bookings waiting for a price', tripsActive: 'Trips on the road', deliveredThisMonth: 'Delivered orders', returnsThisMonth: 'Returns', bookingsToBrowse: 'Bookings you can accept', ordersWithoutDriver: 'Orders that need a driver', driversFree: 'Free drivers', documentsExpiring: 'Papers that expire soon', companiesWaiting: 'Companies waiting for approval',
    pending_title: 'Our team checks your company', pending: 'You can use everything after the approval. Add your documents now, so it goes faster.', rejected_title: 'Your company is not approved yet', rejected: 'Reason: {reason}. Change your details or add documents, and we check again.', documents: 'Add documents', driver: 'Drivers use the phone app' },
  ar: { hello_1: 'صباح الخير، {name}', hello_2: 'مساء الخير، {name}', hello_3: 'مساء الخير، {name}', now: 'ما يحتاج إليك الآن', all_good: 'لا شيء ينتظرك.', road: 'على الطريق الآن', no_road: 'لا توجد شاحنة على الطريق.', recent: 'آخر الطلبات', no_orders: 'لا توجد طلبات بعد.', month: 'هذا الشهر', week: 'طلبات آخر 14 يوما', per_day: '{date}: {n}', new_booking: 'حجز جديد', find_work: 'ابحث عن عمل', open_map: 'افتح الخريطة', to: 'إلى {place}', at: 'في {place}',
    bookingsOpen: 'حجوزات مفتوحة للناقلين', bookingsNeedPrice: 'حجوزات بانتظار السعر', tripsActive: 'رحلات على الطريق', deliveredThisMonth: 'طلبات تم تسليمها', returnsThisMonth: 'الإرجاع', bookingsToBrowse: 'حجوزات يمكنك قبولها', ordersWithoutDriver: 'طلبات تحتاج إلى سائق', driversFree: 'سائقون متاحون', documentsExpiring: 'مستندات تنتهي قريبا', companiesWaiting: 'شركات بانتظار الموافقة',
    pending_title: 'فريقنا يراجع شركتك', pending: 'يمكنك استخدام كل شيء بعد الموافقة. أضف مستنداتك الآن لتسريع ذلك.', rejected_title: 'لم تتم الموافقة على شركتك بعد', rejected: 'السبب: {reason}. عدل بياناتك أو أضف مستندات وسنراجعها مجددا.', documents: 'أضف المستندات', driver: 'يستخدم السائقون تطبيق الجوال' },
});
type Key = Exclude<Extract<keyof (typeof words)['en'], string>, 'hello'>;
type Need = [count: Key, path: string, icon: IconName, quiet?: boolean];
/** What needs attention for each kind of person, and where to do it. */
const NEEDS: Record<'shipper' | 'carrier' | 'staff', Need[]> = {
  shipper: [['bookingsNeedPrice', 'bookings', 'money', true], ['bookingsOpen', 'bookings', 'booking', true], ['tripsActive', 'tracking', 'truck', true]],
  carrier: [['ordersWithoutDriver', 'orders', 'person'], ['bookingsToBrowse', 'browse', 'search', true], ['driversFree', 'drivers', 'people', true], ['documentsExpiring', 'papers', 'file'], ['tripsActive', 'tracking', 'truck', true]],
  staff: [['companiesWaiting', 'companies', 'company'], ['bookingsNeedPrice', 'bookings', 'money'], ['ordersWithoutDriver', 'orders', 'person'], ['tripsActive', 'tracking', 'truck', true]],
};
export function Home() {
  const { base } = useApp(), t = useWords(words), me = useMe().data;
  if (!me) return null;
  if (me.company && me.company.status !== 'approved') return (
    <Page title={t(me.company.status === 'pending' ? 'pending_title' : 'rejected_title')} narrow><Notice kind={me.company.status === 'pending' ? 'info' : 'warn'} action={isAdmin(me) && <ButtonLink look="main" href={`${base}/company`}>{t('documents')}</ButtonLink>}>{me.company.status === 'pending' ? t('pending') : t('rejected', { reason: me.company.rejectionReason ?? '' })}</Notice></Page>);
  if (me.role === 'driver') return <Page title={t('driver')} narrow>{null}</Page>;
  return <Dashboard me={me} />;
}
function Dashboard({ me }: { me: Me }) {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), ev = useWords(events), group = groupOf(me) as 'staff' | 'shipper' | 'carrier', board = useGet('/dashboard', undefined, { refreshInterval: 30_000 }).data, live = useGet('/tracking/live', undefined, { refreshInterval: 20_000 }).data?.items, now = useNow(60_000);
  const hour = Number(new Date(now + 3 * 3_600_000).toISOString().slice(11, 13)), count = (k: Key) => board?.counts[k as 'tripsActive'], top = Math.max(1, ...board?.week.map((d) => d.orders) ?? [1]);
  const row = (key: string, href: string, children: ReactNode) => <li key={key}><Link href={href} className="flex min-h-16 items-center gap-3 border-t border-line px-5 py-2.5 transition-colors hover:bg-ground-soft tab:px-6">{children}<Icon name="next" size={16} className="text-ink-faint" /></Link></li>;
  return (
    <Page title={t(hour < 12 ? 'hello_1' : hour < 18 ? 'hello_2' : 'hello_3', { name: me.fullName.split(' ')[0]! })} actions={group === 'shipper' ? <ButtonLink look="main" icon="plus" href={`${base}/bookings/new`}>{t('new_booking')}</ButtonLink> : group === 'carrier' ? <ButtonLink look="main" icon="search" href={`${base}/browse`}>{t('find_work')}</ButtonLink> : null}>
      <Split side={<>
        <Sheet title={t('month')}><dl className="grid grid-cols-2 gap-4">{(['deliveredThisMonth', 'returnsThisMonth'] as const).filter((k) => count(k) !== undefined).map((k) => <div key={k} className="flex flex-col-reverse justify-end"><dt className="text-small text-ink-soft">{t(k)}</dt><dd className="text-hero font-light">{f.number(count(k)!)}</dd></div>)}</dl></Sheet>
        <Sheet title={t('week')}><ol className="flex h-28 items-end gap-1">{board?.week.map((d, n) => <li key={d.date} title={t('per_day', { date: f.date(d.date), n: d.orders })} className="flex h-full flex-1 flex-col justify-end"><span className="sr-only">{t('per_day', { date: f.date(d.date), n: d.orders })}</span><span aria-hidden className={`rounded-small transition-all duration-550 ${n === board.week.length - 1 ? 'bg-accent' : 'bg-route-next'}`} style={{ height: `${Math.max(3, (d.orders / top) * 100)}%` }} /></li>)}</ol>{board && <p className="mt-2 flex justify-between text-tiny text-ink-soft"><span>{f.date(board.week[0]!.date)}</span><span>{f.date(board.week.at(-1)!.date)}</span></p>}</Sheet>
      </>}>
        <Sheet title={t('now')} flush><ul className="pt-2">{NEEDS[group].map(([k, path, icon, quiet]) => <li key={k}><Link href={`${base}/${path}`} className="block border-t border-line px-5 py-3 transition-colors hover:bg-ground-soft tab:px-6"><Count icon={icon} value={count(k)} warn={!quiet}>{t(k)}</Count></Link></li>)}</ul></Sheet>
        <Sheet title={t('road')} flush actions={!!live?.length && <ButtonLink small icon="map" href={`${base}/tracking`}>{t('open_map')}</ButtonLink>}>
          {live && !live.length ? <p className="px-6 pt-2 pb-6 text-ink-soft">{t('no_road')}</p> : <ul className="pt-2">{live?.slice(0, 6).map((x) => { const stop = x.stops.find((q) => q.id === x.event.stopId); return row(x.orderId, `${base}/tracking?order=${x.orderId}`, <><span className="min-w-0 flex-1"><Code className="block text-small text-ink-soft">{x.number}</Code><span className="flex flex-wrap items-center gap-x-2"><EventTag type={x.event.type} text={ev(x.event.type)} /><span className="font-medium">{stop && t(x.event.type === 'loading' || x.event.type === 'unloading' ? 'at' : 'to', { place: stop.name })}</span></span></span>{stop?.eta && <Code className="text-lead font-light">{f.when(stop.eta)}</Code>}</>); })}</ul>}
        </Sheet>
        <Table label={t('recent')} list={{ items: board?.recent }} rowKey={(o) => o.id} href={(o) => `${base}/orders/${o.id}`} empty={t('no_orders')} columns={[{ title: t('recent'), main: true, cell: (o) => <Code>{o.number}</Code> }, { title: c('route'), cell: (o) => <Way from={o.from} to={o.to} /> }, { title: c('status'), cell: (o) => <OrderTag status={o.status} /> }]} />
      </Split>
    </Page>);
}
