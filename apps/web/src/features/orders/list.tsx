'use client';
import { useState } from 'react';
import { useApp, useCalm, useList, useWords } from '@/lib/app';
import { common } from '@/lib/words';
import { Code, OrderTag, Page, Search, Table, Tabs, Way, Tag } from '@/ui';
import { words } from './words';

const FILTER = { all: {}, on_road: { active: true }, needs_driver: { status: 'created' }, finished: { status: 'delivered' }, problems: { status: 'not_delivered' }, returns: { kind: 'return' } } as const;
/** The example for every list page: words, `useList`, `Page` with tools, `Table`. */
export function Orders() {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), [filter, setFilter] = useState<keyof typeof FILTER>('all'), [q, setQ] = useState(''), search = useCalm(q);
  const list = useList('/orders', { ...FILTER[filter], search });
  return (
    <Page title={t('title')} tools={<><Search label={t('search')} value={q} onChange={setQ} className="w-full tab:w-96" /><Tabs label={t('filter')} value={filter} onChange={setFilter} options={[['all', c('all')], ['on_road', t('on_road')], ['needs_driver', t('needs_driver')], ['finished', t('finished')], ['problems', t('problems')], ['returns', t('returns')]]} /></>}>
      <Table label={t('title')} list={list} rowKey={(o) => o.id} href={(o) => `${base}/orders/${o.id}`} empty={search ? t('empty_search') : t('empty')} columns={[
        { title: c('order'), main: true, cell: (o) => <span className="inline-flex items-center gap-2"><Code>{o.number}</Code>{o.kind === 'return' && <Tag>{c('return_of', { order: o.parentNumber ?? '' })}</Tag>}</span> },
        { title: c('route'), cell: (o) => <Way from={o.from} to={o.to} stops={o.stops} /> },
        { title: c('driver'), cell: (o) => o.driverName ? <span>{o.driverName} <span className="text-small text-ink-soft"><Code>{o.plate}</Code></span></span> : <span className="text-ink-faint">{t('no_driver')}</span> },
        { title: c('status'), cell: (o) => <OrderTag status={o.status} /> },
        { title: c('created'), wide: true, end: true, cell: (o) => <span className="text-ink-soft">{f.when(o.createdAt)}</span> },
      ]} />
    </Page>);
}
