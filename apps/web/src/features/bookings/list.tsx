'use client';
import type { Item } from '@/lib/api';
import { can, groupOf, useApp, useListAddress, useMe, usePages, useWords } from '@/lib/app';
import { bookingStates, common } from '@/lib/words';
import { BookingTag, ButtonLink, Code, Empty, Page, Place, Search, Table, Tabs, Tag } from '@/ui';
import { words } from './words';

type Filter = 'all' | keyof (typeof bookingStates)['en'];
export function Bookings() {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), s = useWords(bookingStates), me = useMe().data, group = me && groupOf(me), books = group === 'shipper' || (!!me && can(me, 'bookings:write'));
  const filters: Filter[] = group === 'carrier' ? ['all', 'accepted', 'in_progress', 'completed', 'cancelled'] : ['all', 'needs_price', 'open', 'accepted', 'in_progress', 'completed', 'cancelled'];
  const at = useListAddress(), filter = filters.find((k) => k === at.filter) ?? 'all', list = usePages('/bookings', { status: filter === 'all' ? undefined : filter, search: at.search }, at.page, at.setPage);
  return (
    <Page title={t('title')} actions={books ? <><ButtonLink icon="upload" href={`${base}/bookings/import`}>{t('import')}</ButtonLink><ButtonLink look="main" icon="plus" href={`${base}/bookings/new`}>{t('new')}</ButtonLink></> : group === 'carrier' && <ButtonLink look="main" icon="search" href={`${base}/browse`}>{t('find_work')}</ButtonLink>}
      tools={<><Search label={t('search')} value={at.q} onChange={at.setQ} className="w-full tab:w-80" /><Tabs label={t('filter')} value={filter} onChange={(k) => at.setFilter(k === 'all' ? '' : k)} options={filters.map((k) => [k, k === 'all' ? c('all') : s(k)] as const)} /></>}>
      <Table label={t('title')} list={list} rowKey={(b) => b.id} href={(b) => `${base}/bookings/${b.id}`}
        empty={at.search || filter !== 'all' ? t('empty_search') : group === 'shipper' ? <Empty icon="booking" title={t('empty_shipper')} action={<ButtonLink look="main" href={`${base}/bookings/new`}>{t('new')}</ButtonLink>} /> : group === 'carrier' ? <Empty icon="search" title={t('empty_carrier')} action={<ButtonLink look="main" href={`${base}/browse`}>{t('find_work')}</ButtonLink>} /> : t('empty_search')} columns={[
          { title: c('booking'), main: true, cell: (b) => <span className="inline-flex flex-wrap items-center gap-2"><Code>{b.number}</Code>{b.isUrgent && <Tag kind="warn">{t('urgent')}</Tag>}<span className="hidden tab:max-desk:inline"><BookingTag status={b.status} /></span></span> },
          { title: c('pickup'), cell: (b) => <Place name={b.stops[0]!.name} address={b.stops[0]!.address} more={b.stops.filter((x) => x.kind === 'pickup').length - 1} /> },
          { title: c('delivery'), cell: (b) => <Place name={b.stops.at(-1)!.name} address={b.stops.at(-1)!.address} more={b.stops.filter((x) => x.kind === 'delivery').length - 1} /> },
          { title: t('truck_driver'), cell: (b) => <Trucks of={b} /> },
          { title: c('pickup_date'), cell: (b) => <span className="flex flex-wrap gap-x-2 whitespace-nowrap max-tab:justify-end tab:grid"><span>{f.fullDate(b.pickupAt)}</span><Code className="text-ink-soft">{f.clock(b.pickupAt)}</Code></span> },
          { title: c('status'), roomy: true, cell: (b) => <BookingTag status={b.status} /> },
        ]} />
    </Page>);
}
/** The number plate and the driver. A booking with many vehicles shows the first one and counts the others. */
function Trucks({ of: b }: { of: Item<'/bookings'> }) {
  const t = useWords(words), c = useWords(common), first = b.trucks[0], more = b.trucks.length - 1, missing = b.status === 'cancelled' ? 0 : b.vehicleCount - b.trucks.length;
  if (!first) return <span className="text-ink-soft">{missing > 1 ? t('need_driver', { n: missing }) : missing ? t('no_driver') : '–'}</span>;
  return <span className="grid min-w-0 max-tab:justify-items-end max-tab:text-end"><Code className="whitespace-nowrap">{first.plate}</Code><span className="text-small wrap-break-word text-ink-soft"><bdi>{first.driverName}</bdi></span>{more > 0 && <span className="text-small text-ink-soft">{c('and_more', { n: more })}</span>}{missing > 0 && <span className="text-small text-ink-soft">{t('need_driver', { n: missing })}</span>}</span>;
}
