'use client';
import { useApp, useListAddress, usePages, useWords } from '@/lib/app';
import { common } from '@/lib/words';
import { Code, OrderTag, Page, Search, Table, Tabs, Way, Tag } from '@/ui';
import { words } from './words';

const FILTER = { all: {}, on_road: { active: true }, needs_driver: { status: 'created' }, finished: { status: 'delivered' }, problems: { status: 'not_delivered' }, returns: { kind: 'return' } } as const;
const FILTERS = Object.keys(FILTER) as (keyof typeof FILTER)[];
/** The example for every list page: words, `usePages`, `Page` with tools, `Table`. */
export function Orders() {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), at = useListAddress(), filter = FILTERS.find((k) => k === at.filter) ?? 'all';
  const list = usePages('/orders', { ...FILTER[filter], search: at.search }, at.page, at.setPage);
  return (
    <Page title={t('title')} tools={<><Search label={t('search')} value={at.q} onChange={at.setQ} className="w-full tab:w-96" /><Tabs label={t('filter')} value={filter} onChange={(k) => at.setFilter(k === 'all' ? '' : k)} options={FILTERS.map((k) => [k, k === 'all' ? c('all') : t(k)] as const)} /></>}>
      <Table label={t('title')} list={list} rowKey={(o) => o.id} href={(o) => `${base}/orders/${o.id}`} empty={at.search ? t('empty_search') : t('empty')} columns={[
        { title: c('order'), main: true, cell: (o) => <span className="inline-flex items-center gap-2"><Code>{o.number}</Code>{o.kind === 'return' && <Tag>{c('return_of', { order: o.parentNumber ?? '' })}</Tag>}</span> },
        { title: c('route'), cell: (o) => <Way from={o.from} to={o.to} stops={o.stops} /> },
        { title: c('driver'), cell: (o) => o.driverName ? <span>{o.driverName} <span className="text-small text-ink-soft"><Code>{o.plate}</Code></span></span> : <span className="text-ink-faint">{t('no_driver')}</span> },
        { title: c('status'), cell: (o) => <OrderTag status={o.status} /> },
        { title: c('created'), wide: true, end: true, cell: (o) => <span className="text-ink-soft">{f.when(o.createdAt)}</span> },
      ]} />
    </Page>);
}
