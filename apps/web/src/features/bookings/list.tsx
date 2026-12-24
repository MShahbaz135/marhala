'use client';
import { useState } from 'react';
import { groupOf, useApp, useCalm, useList, useMe, useWords } from '@/lib/app';
import { bookingStates, common, vehicleTypes } from '@/lib/words';
import { BookingTag, ButtonLink, Code, Empty, Money, Page, Search, Table, Tabs, Tag, Way } from '@/ui';
import { words } from './words';

type Filter = 'all' | keyof (typeof bookingStates)['en'];
export function Bookings() {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), s = useWords(bookingStates), vt = useWords(vehicleTypes), me = useMe().data, group = me && groupOf(me);
  const [filter, setFilter] = useState<Filter>('all'), [q, setQ] = useState(''), search = useCalm(q), list = useList('/bookings', { status: filter === 'all' ? undefined : filter, search });
  const filters: Filter[] = group === 'carrier' ? ['all', 'accepted', 'in_progress', 'completed', 'cancelled'] : ['all', 'needs_price', 'open', 'accepted', 'in_progress', 'completed', 'cancelled'];
  return (
    <Page title={t('title')} actions={group === 'shipper' ? <><ButtonLink icon="upload" href={`${base}/bookings/import`}>{t('import')}</ButtonLink><ButtonLink look="main" icon="plus" href={`${base}/bookings/new`}>{t('new')}</ButtonLink></> : group === 'carrier' && <ButtonLink look="main" icon="search" href={`${base}/browse`}>{t('find_work')}</ButtonLink>}
      tools={<><Search label={t('search')} value={q} onChange={setQ} className="w-full tab:w-80" /><Tabs label={t('filter')} value={filter} onChange={setFilter} options={filters.map((k) => [k, k === 'all' ? c('all') : s(k)] as const)} /></>}>
      <Table label={t('title')} list={list} rowKey={(b) => b.id} href={(b) => `${base}/bookings/${b.id}`}
        empty={search || filter !== 'all' ? t('empty_search') : group === 'shipper' ? <Empty icon="booking" title={t('empty_shipper')} action={<ButtonLink look="main" href={`${base}/bookings/new`}>{t('new')}</ButtonLink>} /> : group === 'carrier' ? <Empty icon="search" title={t('empty_carrier')} action={<ButtonLink look="main" href={`${base}/browse`}>{t('find_work')}</ButtonLink>} /> : t('empty_search')} columns={[
          { title: c('booking'), main: true, cell: (b) => <span className="inline-flex items-center gap-2"><Code>{b.number}</Code>{b.isUrgent && <Tag kind="warn">{t('urgent')}</Tag>}</span> },
          { title: c('route'), cell: (b) => <Way from={b.stops[0]!.name} to={b.stops.at(-1)!.name} stops={b.stops.length} /> },
          { title: c('vehicles'), wide: true, cell: (b) => t('vehicles_n', { n: b.vehicleCount, type: vt(b.vehicleType) }) },
          { title: c('pickup_time'), cell: (b) => f.when(b.pickupAt) },
          { title: c('status'), cell: (b) => <BookingTag status={b.status} /> },
          { title: group === 'carrier' ? c('your_pay') : c('price'), end: true, cell: (b) => <Money halalas={b.price.totalHalalas ?? b.price.carrierHalalas} /> },
        ]} />
    </Page>);
}
