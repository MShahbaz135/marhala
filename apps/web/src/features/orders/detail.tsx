'use client';
import { useMemo, useState } from 'react';
import { api, Answer, openFile } from '@/lib/api';
import { can, groupOf, listAt, Me, refresh, useAction, useApp, useGet, useMe, useName, useWords } from '@/lib/app';
import { common, packageStates, vehicleTypes } from '@/lib/words';
import { Button, ButtonLink, Choice, Code, Empty, EventTag, Facts, Form, Loaded, Money, Notice, OrderTag, Page, Panel, Phone, Photo, Sheet, Split, StopList, Table, Tag, TextField, TextLink, toast, Way } from '@/ui';
import { words } from './words';

type Order = Answer<'/orders/{id}'>;
export function OrderPage({ id }: { id: string }) {
  const order = useGet('/orders/{id}', { id }, { refreshInterval: 20_000 }), me = useMe(), { base } = useApp(), t = useWords(words);
  if (!order.data || !me.data) return <Page title={t('title')} back={listAt(`${base}/orders`)}><Loaded of={order}>{() => null}</Loaded></Page>;
  return <Detail o={order.data} me={me.data} />;
}
function Detail({ o, me }: { o: Order; me: Me }) {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), name = useName(), vt = useWords(vehicleTypes), group = groupOf(me), [assign, setAssign] = useState(false), [pricing, setPricing] = useState(false);
  const reasons = useGet('/exception-reasons').data?.items, reason = (code: string | null) => name(reasons?.find((r) => r.code === code));
  const active = ['driver_accepted', 'loading', 'in_transit'].includes(o.status), canAssign = (group === 'carrier' || (group === 'staff' && !!o.carrier && can(me, 'orders:write'))) && ['created', 'assigned', 'driver_accepted'].includes(o.status) && o.kind === 'delivery', delivered = o.packages.filter((p) => p.deliveryStatus === 'delivered').length;
  const paper = (file: string) => { openFile(`/orders/${o.id}/${file}.pdf`).catch(toast); };
  return (
    <Page back={listAt(`${base}/orders`)} title={<span className="flex flex-wrap items-center gap-x-4 gap-y-1"><Code>{o.number}</Code>{o.parentOrder && <span className="text-lead font-normal text-ink-soft">{c('return_of', { order: o.parentOrder.number })}</span>}{active ? <EventTag big type={o.event.type} /> : <OrderTag big status={o.status} />}</span>}
      actions={<>{active && <ButtonLink icon="map" href={`${base}/tracking?order=${o.id}`}>{t('map')}</ButtonLink>}{canAssign && <Button look="main" icon="truck" onClick={() => setAssign(true)}>{t(o.driver ? 'reassign' : 'assign')}</Button>}</>}>
      {o.returnOrder && <Notice kind="warn" action={<TextLink href={`${base}/orders/${o.returnOrder.id}`}>{t('open_order')}</TextLink>}>{t('has_return', { order: o.returnOrder.number })}</Notice>}
      {o.parentOrder && <Notice action={<TextLink href={`${base}/orders/${o.parentOrder.id}`}>{t('open_order')}</TextLink>}>{t('is_return', { order: o.parentOrder.number })}</Notice>}
      <Split side={<>
        <Sheet title={t('trip')}><Facts items={[
          [c('booking'), <TextLink key="b" href={`${base}/bookings/${o.bookingId}`}><Code>{o.bookingNumber}</Code></TextLink>], group !== 'shipper' && [c('shipper'), name(o.shipper)], group !== 'carrier' && [c('carrier'), name(o.carrier)],
          [c('driver'), o.driver && <>{o.driver.fullName}<br /><Phone number={o.driver.phone} /></>], [c('vehicle'), o.vehicle && <><Code>{o.vehicle.plate}</Code>, {vt(o.vehicle.type as 'box')}</>], [c('goods'), o.goodsDescription], [c('weight'), f.kg(o.weightKg)], [c('pickup_time'), f.when(o.pickupAt)], o.deliverBy ? [t('deliver_by'), f.when(o.deliverBy)] : null, [c('notes'), o.notes],
        ]} /></Sheet>
        <Sheet title={t('papers')}><div className="grid gap-2">{group !== 'carrier' && <Button icon="print" onClick={() => paper('labels')}>{t('labels')}</Button>}<Button icon="file" onClick={() => paper('transport')}>{t('transport')}</Button>{o.acceptedAt && <Button icon="chart" onClick={() => paper('report')}>{t('report')}</Button>}</div></Sheet>
        {o.kind === 'return' && (o.returnPrice.totalHalalas ?? o.returnPrice.carrierHalalas) !== null && <Sheet title={t('return_price')}><Money big halalas={o.returnPrice.totalHalalas ?? o.returnPrice.carrierHalalas} /></Sheet>}
        {o.kind === 'return' && group === 'staff' && o.returnPrice.carrierHalalas === null && can(me, 'pricing:write') && <Sheet title={t('return_price')}><p className="mb-4 text-ink-soft">{t('return_free')}</p><Button onClick={() => setPricing(true)}>{t('set_price')}</Button></Sheet>}
      </>}>
        <Sheet title={c('stops')}><StopList event={o.event.type} current={o.event.stopId} stops={o.stops.map((s) => {
          const mine = o.packages.filter((p) => s.kind === 'pickup' ? p.pickupStopId === s.id : p.deliveryStopId === s.id && ['pending', 'loaded'].includes(p.pickupStatus)), tries = o.attempts.filter((a) => a.stopId === s.id);
          return { ...s, note: <>{s.address}{(s.receiverName || s.receiverPhone) && <><br />{s.receiverName} <Phone number={s.receiverPhone} /></>}{s.receivedBy && <><br />{t('received_by', { name: s.receivedBy })}</>}{tries.map((a) => <span key={a.attemptNo} className="mt-1 block text-warning">{t('attempt', { n: a.attemptNo, reason: reason(a.reasonCode) })}{a.note && `. ${a.note}`} <span className="text-ink-soft">{f.when(a.occurredAt)}</span></span>)}</>,
            side: <><b className="block font-medium">{s.completedAt ? f.when(s.completedAt) : s.arrivedAt ? t('arrived', { t: f.when(s.arrivedAt) }) : ''}</b><span className="text-ink-soft">{s.status === 'pending' ? t(s.kind === 'pickup' ? 'loads' : 'unloads', { n: mine.length }) : t(s.kind === 'pickup' ? 'loaded_n' : 'delivered_n', { a: mine.filter((p) => s.kind === 'pickup' ? p.pickupStatus === 'loaded' : p.deliveryStatus === 'delivered').length, b: mine.length })}</span></> };
        })} /></Sheet>
        <Table label={c('packages')} list={{ items: o.packages }} rowKey={(p) => p.id} empty="–" columns={[
          { title: t('code'), main: true, cell: (p) => <><Code>{p.printedCode ?? p.code}</Code></> },
          { title: t('item'), cell: (p) => <>{name(p)} <span className="text-small text-ink-soft"><Code>{p.sku}</Code></span></> },
          ...(o.stops.length > 2 ? [{ title: c('delivery'), cell: (p: Order['packages'][number]) => o.stops.find((s) => s.id === p.deliveryStopId)!.name }] : []),
          { title: delivered ? t('delivered_count', { a: delivered, b: o.packages.length }) : t('result'), cell: (p) => <PackageTag p={p} reason={reason} /> },
        ]} />
        {!!o.proofs.length && <Sheet title={t('photos')}><div className="flex flex-wrap gap-3">{o.proofs.map((p) => <Photo key={p.fileId} id={p.fileId} label={t('photo_at', { kind: t(p.kind), place: o.stops.find((s) => s.id === p.stopId)!.name })} />)}</div></Sheet>}
        <Timeline id={o.id} stamp={`${o.status}${o.event.type}${o.event.stopId}`} />
      </Split>
      <Assign o={o} carrier={group === 'staff' ? o.carrier?.id : undefined} open={assign} onClose={() => setAssign(false)} />
      <ReturnPrice id={o.id} open={pricing} onClose={() => setPricing(false)} />
    </Page>);
}
function PackageTag({ p, reason }: { p: Order['packages'][number]; reason: (c: string | null) => string }) {
  const s = useWords(packageStates), state = p.pickupStatus !== 'loaded' ? p.pickupStatus : p.deliveryStatus === 'pending' ? 'loaded' : p.deliveryStatus, why = p.deliveryReason ?? p.pickupReason;
  return <span className="inline-flex flex-wrap items-center gap-2"><Tag kind={state === 'delivered' ? 'good' : state === 'loaded' ? 'accent' : state === 'pending' ? 'calm' : 'bad'}>{s(state)}</Tag>{why && <span className="text-small text-ink-soft">{reason(why)}</span>}</span>;
}
function Timeline({ id, stamp }: { id: string; stamp: string }) {
  const { f } = useApp(), t = useWords(words), list = useGet('/orders/{id}/timeline', { id, stamp }).data?.items; // the stamp loads it again after each step
  return (
    <Sheet title={t('what_happened')}><ol className="grid gap-3">{[...list ?? []].reverse().map((e, n) => (
      <li key={n} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3"><span className="text-ink-soft">{f.when(e.occurredAt)}</span><span className={e.source === 'gps' ? 'text-ink-soft' : 'font-medium'}>{t(`ev_${e.type}` as 'ev_created', { ...(e.data as Record<string, string>), place: e.place ?? '' })}</span></li>))}</ol></Sheet>);
}

/** The carrier chooses a free driver and a truck that fits. Both lists show only what is possible. Staff do it for `carrier`. */
function Assign({ o, carrier, open, onClose }: { o: Order; carrier?: string; open: boolean; onClose: () => void }) {
  const { base, f } = useApp(), t = useWords(words), vt = useWords(vehicleTypes), work = { companyId: carrier }, more = carrier ? `?company=${carrier}` : '', drivers = useGet(open ? '/drivers/available' : null, work), vehicles = useGet(open ? '/vehicles' : null, { ...work, active: true, limit: 100 });
  const [driverId, setDriver] = useState(''), [vehicleId, setVehicle] = useState(''), fit = useMemo(() => vehicles.data?.items.filter((v) => v.type === o.vehicleType && v.capacityKg >= o.weightKg), [vehicles.data, o]);
  const save = useAction(async () => { await api.post('/orders/{id}/assign', { driverId, vehicleId }, { id: o.id, ...work }); await refresh('/orders', '/drivers', '/vehicles', '/dashboard'); toast(t('assigned')); onClose(); });
  return (
    <Panel title={t('assign_title')} open={open} onClose={onClose}>
      <Form error={save.error} onSubmit={() => { void save.go(); }} className="grid gap-6">
        <p className="-mt-1 text-ink-soft"><Way from={o.stops[0]!.name} to={o.stops.at(-1)!.name} stops={o.stops.length} />, {f.when(o.pickupAt)}</p>
        <fieldset className="grid gap-2"><legend className="mb-2 text-title font-medium">{t('choose_driver')}</legend>
          {drivers.data?.items.map((d) => <Choice key={d.id} name="driver" value={d.id} checked={driverId === d.id} onChange={setDriver} title={d.fullName}>{d.assignedCount ? t('waiting_trips', { n: d.assignedCount }) : t('free')}</Choice>)}
          {drivers.data && !drivers.data.items.length && <Empty title={t('no_drivers')} action={<ButtonLink href={`${base}/drivers${more}`}>{t('add_driver')}</ButtonLink>} />}
        </fieldset>
        <fieldset className="grid gap-2"><legend className="mb-2 text-title font-medium">{t('choose_vehicle')}</legend>
          {fit?.map((v) => <Choice key={v.id} name="vehicle" value={v.id} checked={vehicleId === v.id} onChange={setVehicle} title={<Code>{v.plate}</Code>}>{vt(v.type)}, {f.kg(v.capacityKg)}</Choice>)}
          {fit && !fit.length && <Empty title={t('no_vehicles', { type: vt(o.vehicleType as 'box'), kg: f.kg(o.weightKg) })} action={<ButtonLink href={`${base}/vehicles${more}`}>{t('add_vehicle')}</ButtonLink>} />}
        </fieldset>
        <Button type="submit" look="main" busy={save.busy} disabled={!driverId || !vehicleId}>{t('send')}</Button>
      </Form>
    </Panel>);
}
function ReturnPrice({ id, open, onClose }: { id: string; open: boolean; onClose: () => void }) {
  const t = useWords(words), c = useWords(common), [sar, setSar] = useState(''), save = useAction(async () => { await api.put('/orders/{id}/return-price', { carrierHalalas: Math.round(Number(sar) * 100) }, { id }); await refresh('/orders'); toast(t('price_saved')); onClose(); });
  return <Panel title={t('return_price')} open={open} onClose={onClose}><Form error={save.error} onSubmit={() => { void save.go(); }}><TextField label={t('carrier_pay_label')} name="carrierHalalas" ltr inputMode="decimal" unit={c('sar')} value={sar} onChange={(e) => setSar(e.target.value)} autoFocus /><Button type="submit" look="main" busy={save.busy} disabled={!(Number(sar) >= 1)}>{c('save')}</Button></Form></Panel>;
}
