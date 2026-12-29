'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { can, groupOf, listAt, refresh, useAction, useApp, useGet, useMe, useName, useNow, useWords } from '@/lib/app';
import { common, vehicleTypes } from '@/lib/words';
import { BookingTag, Button, ButtonLink, Code, Confirm, Facts, Form, Loaded, Money, Notice, OrderTag, Page, Panel, Phone, Sheet, Split, StopList, Table, Tag, TextField, toast } from '@/ui';
import { Accept, AcceptFor } from '../browse/accept';
import { words } from './words';

export function BookingPage({ id }: { id: string }) {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), vt = useWords(vehicleTypes), name = useName(), now = useNow(30_000), booking = useGet('/bookings/{id}', { id }, { refreshInterval: 20_000 }), me = useMe().data, [cancel, setCancel] = useState(false), [pricing, setPricing] = useState(false);
  const b = booking.data;
  if (!b || !me) return <Page title={t('title')} back={listAt(`${base}/bookings`)}><Loaded of={booking}>{() => null}</Loaded></Page>;
  const group = groupOf(me), p = b.price, open = b.status === 'open' && Date.parse(b.closesAt) > now, started = b.orders.some((o) => !['created', 'assigned', 'driver_accepted', ...(group === 'staff' ? ['loading'] : [])].includes(o.status));
  const mayCancel = !['cancelled', 'completed'].includes(b.status) && !started && (group === 'shipper' || (group === 'staff' && can(me, 'bookings:delete'))), mayBook = group === 'staff' && can(me, 'bookings:write');
  const product = (i: (typeof b.items)[number]) => name(i);
  return (
    <Page back={listAt(`${base}/bookings`)} title={<span className="flex flex-wrap items-center gap-x-4 gap-y-2"><Code>{b.number}</Code><BookingTag status={b.status} />{b.isUrgent && <Tag kind="warn">{t('urgent')}</Tag>}</span>}
      actions={<>{group === 'carrier' && open && !b.carrier && p.carrierHalalas !== null && <Accept id={b.id} number={b.number} money={f.money(p.carrierHalalas)} onGone={(m) => toast(m)} />}{mayBook && open && !b.carrier && p.carrierHalalas !== null && <AcceptFor id={b.id} />}{(group === 'shipper' || mayBook) && <ButtonLink icon="copy" href={`${base}/bookings/new?copy=${b.id}${mayBook ? `&company=${b.shipper.id}` : ''}`}>{t('copy')}</ButtonLink>}{mayCancel && <Button look="danger" onClick={() => setCancel(true)}>{t('cancel')}</Button>}</>}>
      {b.status === 'needs_price' && <Notice kind="warn" action={group === 'staff' && can(me, 'pricing:write') && <Button small look="ink" onClick={() => setPricing(true)}>{t('set_price')}</Button>}>{t('waiting_price')}</Notice>}
      {b.status === 'open' && !open && <Notice kind="warn">{t('closed')}</Notice>}
      {b.cancelReason && <Notice kind="bad">{t('cancelled_because', { reason: b.cancelReason })}</Notice>}
      <Split side={<>
        <Sheet title={group === 'carrier' ? c('your_pay') : c('price')}>
          {p.totalHalalas === null && p.carrierHalalas === null ? <p className="text-ink-soft">{c('no_price')}</p> : <div className="grid gap-4"><Money big halalas={p.totalHalalas ?? p.carrierHalalas} />{p.totalHalalas !== null && <Facts items={[p.carrierHalalas !== null && [c('carrier_pay'), <Money key="c" halalas={p.carrierHalalas} />], p.marginHalalas !== null && [c('margin'), <Money key="m" halalas={p.marginHalalas} />], [t('before_vat'), <Money key="f" halalas={p.freightHalalas} />], [c('vat'), <Money key="v" halalas={p.vatHalalas} />]]} />}</div>}
        </Sheet>
        <Sheet title={t('details')}><Facts items={[
          group !== 'shipper' && [c('shipper'), name(b.shipper)], group !== 'carrier' && b.carrier ? [c('carrier'), name(b.carrier)] : null, b.acceptedAt ? [t('accepted_at'), f.when(b.acceptedAt)] : [c('closes_at'), f.when(b.closesAt)],
          [c('pickup_time'), f.when(b.pickupAt)], b.deliverBy ? [t('deliver_by'), f.when(b.deliverBy)] : null, [c('vehicles'), t('vehicles_n', { n: b.vehicleCount, type: vt(b.vehicleType) })], [t('weight_each'), f.kg(b.weightKg)], [c('goods'), b.goodsDescription], [c('notes'), b.notes], group !== 'carrier' && [t('seen_by'), t(b.visibility)],
        ]} /></Sheet>
      </>}>
        <Sheet title={c('stops')}><StopList stops={b.stops.map((s) => ({ ...s, id: String(s.seq), status: 'pending', note: <>{s.address}{s.receiverName && <><br />{s.receiverName} <Phone number={s.receiverPhone} /></>}</> }))} /></Sheet>
        <Table label={t('orders')} list={{ items: b.orders }} rowKey={(o) => o.id} href={(o) => `${base}/orders/${o.id}`} empty={t(group === 'carrier' ? 'order_empty_carrier' : 'order_empty')} columns={[
          { title: c('order'), main: true, cell: (o) => <span className="inline-flex items-center gap-2"><Code>{o.number}</Code>{o.kind === 'return' && <Tag>{c('return_of', { order: o.parentNumber ?? '' })}</Tag>}</span> }, { title: c('vehicle'), cell: (o) => o.vehicleNo }, { title: c('status'), cell: (o) => <OrderTag status={o.status} /> }]} />
        {!!b.items.length && <Table label={c('products')} list={{ items: b.items }} rowKey={(i) => `${i.vehicleNo}${i.sku}${i.pickupSeq}${i.deliverySeq}`} empty="–" columns={[
          { title: c('product'), main: true, cell: (i) => <>{product(i)} <span className="text-small text-ink-soft"><Code>{i.sku}</Code></span></> }, ...(b.vehicleCount > 1 ? [{ title: c('vehicle'), cell: (i: (typeof b.items)[number]) => i.vehicleNo }] : []),
          ...(b.stops.length > 2 ? [{ title: t('unload_at'), cell: (i: (typeof b.items)[number]) => b.stops.find((s) => s.seq === i.deliverySeq)?.name }] : []), { title: t('quantity'), end: true, cell: (i) => f.number(i.quantity) }]} />}
      </Split>
      <Confirm danger open={cancel} onClose={() => setCancel(false)} title={t('cancel_title')} action={t('cancel')} reason={t('cancel_why')} onConfirm={async (reason) => { await api.post('/bookings/{id}/cancel', { reason }, { id }); await refresh('/bookings', '/orders', '/dashboard'); toast(t('cancelled')); }}>{t('cancel_text')}</Confirm>
      <SetPrice id={id} open={pricing} onClose={() => setPricing(false)} />
    </Page>);
}
function SetPrice({ id, open, onClose }: { id: string; open: boolean; onClose: () => void }) {
  const t = useWords(words), c = useWords(common), [sar, setSar] = useState(''), save = useAction(async () => { await api.put('/bookings/{id}/price', { carrierHalalasPerVehicle: Math.round(Number(sar) * 100) }, { id }); await refresh('/bookings', '/dashboard'); toast(t('price_saved')); onClose(); });
  return <Panel title={t('set_price')} open={open} onClose={onClose}><Form error={save.error} onSubmit={() => { void save.go(); }}><p className="text-ink-soft">{t('set_price_text')}</p><TextField label={t('per_vehicle')} name="carrierHalalasPerVehicle" ltr inputMode="decimal" unit={c('sar')} autoFocus value={sar} onChange={(e) => setSar(e.target.value)} /><Button type="submit" look="main" busy={save.busy} disabled={!(Number(sar) >= 1)}>{c('save')}</Button></Form></Panel>;
}
