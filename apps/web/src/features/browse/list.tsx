'use client';
import { useState } from 'react';
import type { Item } from '@/lib/api';
import { useApp, useGet, useList, useName, useWords } from '@/lib/app';
import { common, vehicleTypes } from '@/lib/words';
import { Button, Code, Empty, Facts, Loaded, Money, Notice, Page, Panel, SelectField, Sheet, StopList, Table, Tag, Way } from '@/ui';
import { Accept } from './accept';
import { words } from './words';

const TYPES = ['flatbed', 'curtain', 'box', 'reefer', 'lowbed', 'pickup'] as const;
type Row = Item<'/bookings/open'>;

export function Browse() {
  const { f } = useApp(), t = useWords(words), c = useWords(common), vt = useWords(vehicleTypes), name = useName(), cities = useGet('/cities').data?.items ?? [];
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [type, setType] = useState(''), [open, setOpen] = useState<Row | null>(null), [gone, setGone] = useState('');
  const list = useList('/bookings/open', { fromCityId: from, toCityId: to, vehicleType: type }), filtered = !!(from || to || type);
  const cityOptions = cities.map((x) => [x.id, name(x)] as const), filter = { hideLabel: true, className: 'w-full tab:w-56' };
  return (
    <Page title={t('title')} tools={<>
      <SelectField label={t('from_city')} {...filter} value={from} onChange={(e) => setFrom(e.target.value)} empty={`${t('from_city')}: ${t('any_city')}`} options={cityOptions} />
      <SelectField label={t('to_city')} {...filter} value={to} onChange={(e) => setTo(e.target.value)} empty={`${t('to_city')}: ${t('any_city')}`} options={cityOptions} />
      <SelectField label={t('vehicle_type')} {...filter} value={type} onChange={(e) => setType(e.target.value)} empty={t('any_type')} options={TYPES.map((x) => [x, vt(x)])} />
    </>}>
      {gone && <Notice kind="warn">{gone}</Notice>}
      <Table label={t('title')} list={list} rowKey={(b) => b.id} onOpen={(b) => { setGone(''); setOpen(b); }}
        empty={filtered ? <Sheet><Empty title={t('empty_filter')} action={<Button onClick={() => { setFrom(''); setTo(''); setType(''); }}>{t('clear')}</Button>} /></Sheet> : t('empty')}
        columns={[
          { title: c('route'), main: true, cell: (b) => <span className="inline-flex flex-wrap items-center gap-2"><Way from={b.stops[0]!.name} to={b.stops.at(-1)!.name} stops={b.stops.length} />{b.isUrgent && <Tag kind="warn">{t('urgent')}</Tag>}</span> },
          { title: c('pickup_time'), cell: (b) => f.when(b.pickupAt) },
          { title: c('closes_at'), cell: (b) => f.when(b.closesAt) },
          { title: c('vehicle'), cell: (b) => t('vehicles_n', { n: b.vehicleCount, type: vt(b.vehicleType) }) },
          { title: c('goods'), cell: (b) => <span><bdi>{b.goodsDescription}</bdi><span className="block text-small text-ink-soft">{t('per_vehicle', { kg: f.kg(b.weightKg) })}</span></span> },
          { title: c('your_pay'), end: true, cell: (b) => <span className="text-title font-semibold"><Money halalas={b.price.carrierHalalas} /></span> },
        ]} />
      <Panel title={open ? t('details', { number: open.number }) : ''} open={!!open} onClose={() => setOpen(null)}>
        {open && <Details row={open} onClose={() => setOpen(null)} onGone={setGone} />}
      </Panel>
    </Page>);
}

function Details({ row, onClose, onGone }: { row: Row; onClose: () => void; onGone: (message: string) => void }) {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), vt = useWords(vehicleTypes), name = useName(), booking = useGet('/bookings/{id}', { id: row.id });
  const money = f.money(row.price.carrierHalalas);
  return (
    <Loaded of={booking}>{(b) => (
      <div className="grid gap-6">
        <div><p className="text-small text-ink-soft">{c('your_pay')}</p><p className="text-page font-light whitespace-nowrap tab:text-hero"><bdi>{money}</bdi></p>{b.vehicleCount > 1 && <p className="text-ink-soft">{t('all_vehicles', { n: b.vehicleCount })}</p>}</div>
        <StopList stops={b.stops.map((s) => ({ id: String(s.seq), seq: s.seq, kind: s.kind, name: s.name, status: 'pending', note: <bdi>{s.address}</bdi> }))} />
        <Facts columns items={[[c('pickup_time'), f.when(b.pickupAt)], [c('closes_at'), f.when(b.closesAt)], b.deliverBy ? [t('deliver_by'), f.when(b.deliverBy)] : null, [c('vehicle'), t('vehicles_n', { n: b.vehicleCount, type: vt(b.vehicleType) })], [c('weight'), t('per_vehicle', { kg: f.kg(b.weightKg) })], [c('shipper'), name(b.shipper)], [c('goods'), b.goodsDescription], [c('notes'), b.notes], [c('booking'), <Code key="n">{b.number}</Code>]]} />
        <Accept id={row.id} number={row.number} money={money} onGone={(m) => { onGone(m); onClose(); }} />
      </div>)}
    </Loaded>);
}
