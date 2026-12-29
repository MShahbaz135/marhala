'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { nearestCity, splitAddress, wholeAddress } from '@freight/map-data';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Answer, api, Input, Item } from '@/lib/api';
import { refresh, useAction, useApp, useCalm, useGet, useMe, useName, useWords } from '@/lib/app';
import { fromLocalInput, toLocalInput } from '@/lib/i18n';
import { common, vehicleTypes } from '@/lib/words';
import { AreaField, Button, Check, Code, Combo, Form, Icon, IconButton, Loaded, Page, PartProblem, Pills, SelectField, Sheet, Switch, Tabs, TextField, TextLink, toast } from '@/ui';
import { ForCompany, useWork, useWorkLink, WorkingFor } from '@/ui-parts/for-company';
import { calm } from '../tracking/geometry';
import { type Address, cityIn, noAddress } from './address';
import { AddressField, AddressMap } from './address-field';
import { RouteMap } from './route-map';
import { words } from './words';

type Kind = 'pickup' | 'delivery';
type Stop = { key: string; kind: Kind; address: Address; receiverName: string; receiverPhone: string };
type Line = { key: string; product: { id: string; text: string } | null; quantity: string; vehicleNo: number; pickup: string; delivery: string };
type Draft = { stops: Stop[]; lines: Line[]; vehicleType: string; count: string; weight: string; goods: string; notes: string; urgent: boolean; pickupAt: string; closesAt: string; /** the person typed the closing time, so a new pickup time leaves it alone */ ownClose: boolean; deliverBy: string; visibility: 'all' | 'approved' | 'groups' | 'chosen'; groupIds: string[]; carrierIds: string[]; same: boolean };
const key = () => crypto.randomUUID();
const stop = (kind: Kind): Stop => ({ key: key(), kind, address: noAddress, receiverName: '', receiverPhone: '' });
const HOUR = 3_600_000, DAY = 24 * HOUR;
/** Carriers may accept until six in the evening before the pickup, or until the pickup when that evening is over. */
function closesFor(pickup: string): string {
  const at = Date.parse(`${pickup}:00+03:00`), evening = Math.floor((at + 3 * HOUR) / DAY) * DAY - 9 * HOUR;
  return Number.isNaN(at) ? '' : toLocalInput(new Date(evening > Date.now() + HOUR ? evening : at));
}
/** Tomorrow at eight, and carriers may accept until this evening. People change it, but it is never empty or in the past. */
function start(): Draft {
  const pickupAt = toLocalInput(new Date(Math.floor((Date.now() + 3 * HOUR + 2 * DAY) / DAY) * DAY + 5 * HOUR));
  return { stops: [stop('pickup'), stop('delivery')], lines: [], vehicleType: '', count: '1', weight: '', goods: '', notes: '', urgent: false, pickupAt, closesAt: closesFor(pickupAt), ownClose: false, deliverBy: '', visibility: 'all', groupIds: [], carrierIds: [], same: true };
}

export function BookingForm() { const { base } = useApp(), t = useWords(words); return <ForCompany kind="shipper" title={t('new')} back={`${base}/bookings`} needs={['bookings:write']}><NewBooking /></ForCompany>; }
function NewBooking() {
  const copy = useSearchParams().get('copy'), { base } = useApp(), t = useWords(words), old = useGet(copy ? '/bookings/{id}' : null, { id: copy });
  if (copy && !old.data) return <Page title={t('new')} back={`${base}/bookings`}><Loaded of={old}>{() => null}</Loaded></Page>;
  return <Editor from={old.data} />;
}
function copyOf(b: Answer<'/bookings/{id}'>, name: (x: { nameEn: string; nameAr: string }) => string): Draft {
  const stops = b.stops.map((s): Stop => ({ key: key(), kind: s.kind, address: { text: wholeAddress(s), at: { lat: s.lat, lng: s.lng }, set: wholeAddress(s) }, receiverName: s.kind === 'delivery' ? s.receiverName ?? '' : '', receiverPhone: s.kind === 'delivery' ? s.receiverPhone ?? '' : '' }));
  const sig = (v: number) => JSON.stringify(b.items.filter((i) => i.vehicleNo === v).map((i) => [i.productId, i.quantity, i.pickupSeq, i.deliverySeq])), same = Array.from({ length: b.vehicleCount }, (_, n) => sig(n + 1)).every((x) => x === sig(1));
  return { ...start(), stops, same, vehicleType: b.vehicleType, count: String(b.vehicleCount), weight: String(b.weightKg), goods: b.goodsDescription, notes: b.notes ?? '', urgent: b.isUrgent, visibility: b.visibility === 'approved' ? 'approved' : 'all',
    lines: b.items.filter((i) => !same || i.vehicleNo === 1).map((i) => ({ key: key(), product: i.productId ? { id: i.productId, text: name(i) } : null, quantity: String(i.quantity), vehicleNo: i.vehicleNo, pickup: stops[i.pickupSeq - 1]!.key, delivery: stops[i.deliverySeq - 1]!.key })) };
}

function Editor({ from }: { from?: Answer<'/bookings/{id}'> }) {
  const { base, f } = useApp(), work = useWork(), link = useWorkLink(), t = useWords(words), c = useWords(common), vt = useWords(vehicleTypes), name = useName(), router = useRouter();
  const [d, set] = useState<Draft>(() => from ? copyOf(from, name) : start()), put = (p: Partial<Draft>) => set((o) => ({ ...o, ...p }));
  const stops = d.stops, pickups = stops.filter((s) => s.kind === 'pickup'), deliveries = stops.filter((s) => s.kind === 'delivery'), wanted = Number(d.count), countOk = Number.isInteger(wanted) && wanted >= 1 && wanted <= 50, count = countOk ? wanted : 1;
  const setStop = (k: string, p: Partial<Stop>) => put({ stops: stops.map((s) => s.key === k ? { ...s, ...p } : s) });
  const setLine = (k: string, p: Partial<Line>) => put({ lines: d.lines.map((l) => l.key === k ? { ...l, ...p } : l) });
  // The first stop is always the pickup and the last one the delivery. Only the stops between them come, go and move.
  const move = (n: number, by: number) => { const next = [...stops]; [next[n], next[n + by]] = [next[n + by]!, next[n]!]; put({ stops: next }); };
  const add = () => put({ stops: [...stops.slice(0, -1), stop('delivery'), stops.at(-1)!] });
  /** Products that were loaded or delivered at this stop ask for a stop again. */
  const free = (k: string) => d.lines.map((l) => ({ ...l, pickup: l.pickup === k ? '' : l.pickup, delivery: l.delivery === k ? '' : l.delivery }));
  const cities = useGet('/cities').data?.items ?? [], [onMap, setOnMap] = useState<{ key: string; address: Address } | null>(null), [active, setActive] = useState(''), me = useMe().data, titleOf = (n: number) => n === 0 ? c('pickup') : n === stops.length - 1 ? c('delivery') : t('stop_n', { n: n + 1 });
  const short = (s: Stop) => { const text = s.address.text.trim(); return text && splitAddress(text, { nameEn: '', nameAr: '' }).name; };
  const label = (k: string) => { const n = stops.findIndex((s) => s.key === k); return `${n + 1}. ${(stops[n] && short(stops[n])) || t('place')}`; };
  const seqOf = (l: Line, kind: Kind) => { const list = kind === 'pickup' ? pickups : deliveries, k = list.length === 1 ? list[0]!.key : l[kind]; return stops.findIndex((s) => s.key === k) + 1; };

  // ----- the price, while the person is still filling in -----
  const onRoad = stops.map(({ key, kind, address: a }) => ({ key, kind, at: a.at, city: a.at ? nearestCity(cities, a.at) : cityIn(a.text, cities) })), inCity = onRoad.map(({ kind, city }) => ({ kind, cityId: city?.id ?? 0 }));
  /** A press on the map is for the address where the person was last, or for the first one that has no point. */
  const open = stops.filter((s) => !s.address.at), target = open.find((s) => s.key === active) ?? open[0];
  const route = countOk && inCity.every((s) => s.cityId) ? { stops: inCity, vehicleCount: count } : null, asked = useCalm(route && JSON.stringify(route), 300);
  const [quote, setQuote] = useState<Answer<'/quotes', 'post'> | null>(null);
  useEffect(() => { let alive = true; if (!asked) return; api.post('/quotes', JSON.parse(asked)).then((q) => { if (alive) setQuote(q); }, () => { if (alive) setQuote(null); }); return () => { alive = false; }; }, [asked]);
  const price = route ? quote : null, perVehicle = d.lines.filter((l) => l.product).reduce((n, l) => n + (Number(l.quantity) || 0), 0), packages = d.lines.length ? (d.same ? perVehicle * count : perVehicle) : deliveries.length * count;

  const save = useAction(async () => {
    const lines = d.lines.filter((l) => l.product), cars = d.same ? Array.from({ length: count }, (_, n) => n + 1) : null;
    const body: Input<'/bookings', 'post'> = {
      stops: stops.map((s) => ({ kind: s.kind, address: s.address.text.trim() || undefined, ...s.address.at, ...(s.receiverName && { receiverName: s.receiverName }), ...(s.receiverPhone && { receiverPhone: s.receiverPhone }) })),
      vehicleType: d.vehicleType as 'box', vehicleCount: wanted, goodsDescription: d.goods, weightKg: Number(d.weight), ...(d.notes.trim() && { notes: d.notes }), isUrgent: d.urgent,
      pickupAt: d.pickupAt ? fromLocalInput(d.pickupAt) : '', closesAt: d.closesAt ? fromLocalInput(d.closesAt) : '', ...(d.deliverBy && { deliverBy: fromLocalInput(d.deliverBy) }), visibility: d.visibility, groupIds: d.groupIds, carrierIds: d.carrierIds,
      items: (cars ?? [0]).flatMap((v) => lines.map((l) => ({ vehicleNo: v || l.vehicleNo, productId: l.product!.id, quantity: Number(l.quantity), pickup: seqOf(l, 'pickup'), delivery: seqOf(l, 'delivery') }))),
    };
    const b = await api.post('/bookings', body, work);
    await refresh('/bookings', '/dashboard', '/orders'); toast(t(b.status === 'open' ? 'booked' : 'booked_wait', { n: b.number })); router.push(`${base}/bookings/${b.id}`);
  });
  // The Book button is always in sight, so the first field with a problem may be far away.
  useEffect(() => { if (save.error) document.querySelector('[data-problem], form [role=alert]')?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); }, [save.error]);
  const useful = (s: Stop, receiver: string | null, phone: string | null) => s.kind === 'delivery' && !s.receiverName && !s.receiverPhone ? { receiverName: receiver ?? '', receiverPhone: phone ?? '' } : {};
  const types = Object.keys(vehicleTypes.en).map((k) => [k, vt(k as 'box')] as const);
  return (
    <Page title={t('new')} back={`${base}/bookings`}>
      <WorkingFor kind="shipper" />
      <Form error={save.error} onSubmit={() => { void save.go(); }} className="grid grid-cols-1 gap-5 [&_input]:scroll-mb-40 [&_select]:scroll-mb-40 [&_textarea]:scroll-mb-40">
        {/* The suggestions hang out of this sheet, over the map and the bar with the price. */}
        <Sheet className="relative z-10 overflow-visible! has-[[role=listbox]]:z-30">
          <h2 className="sr-only">{t('route')}</h2>
          <ol className="flex flex-wrap items-start gap-4">
            {stops.map((s, n) => { const between = n > 0 && n < stops.length - 1; return (
              <li key={s.key} onFocusCapture={() => setActive(s.key)} className={`grid min-w-0 flex-1 basis-full gap-2 tab:basis-64 ${between ? 'fade' : ''}`}>
                <div className="flex items-start gap-1">
                  <AddressField className="min-w-0 flex-1" label={titleOf(n)} name={`stops.${n}.address`} value={s.address} cities={cities} onChange={(address) => setStop(s.key, { address })} onMap={(address) => setOnMap({ key: s.key, address })}
                    onUsed={(u) => setStop(s.key, { address: { text: u.address, at: { lat: u.lat, lng: u.lng }, set: u.address }, ...useful(s, u.receiverName, u.receiverPhone) })} />
                  {between && <span className="mt-7"><IconButton look="plain" icon="trash" label={t('remove_stop', { n: n + 1 })} onClick={() => put({ stops: stops.filter((x) => x !== s), lines: free(s.key) })} /></span>}
                </div>
                {between && <div className="flex flex-wrap items-center justify-between gap-1">
                  <Tabs label={t('stop_kind', { n: n + 1 })} value={s.kind} onChange={(kind) => put({ stops: stops.map((x) => x === s ? { ...s, kind } : x), lines: free(s.key) })} options={[['delivery', t('drop_here')], ['pickup', t('load_here')]]} />
                  {stops.length > 3 && <span className="flex"><IconButton look="plain" icon="back" label={t('up')} disabled={n === 1} onClick={() => move(n, -1)} /><IconButton look="plain" icon="next" label={t('down')} disabled={n === stops.length - 2} onClick={() => move(n, 1)} /></span>}
                </div>}
                <PartProblem name={`stops.${n}`} />
              </li>); })}
            <li className="tab:mt-6.5 max-tab:w-full"><Button icon="plus" full disabled={stops.length >= 20} onClick={add}>{t('add_stop')}</Button></li>
          </ol>
        </Sheet>
        <RouteMap stops={onRoad} cities={cities} target={target ? titleOf(stops.indexOf(target)) : null} onPick={(at) => { if (target) setOnMap({ key: target.key, address: { ...target.address, at, set: '' } }); }} />
        <div className="grid grid-cols-1 items-start gap-5 desk:grid-cols-2">
          <div className="grid min-w-0 grid-cols-1 gap-5">
            <Sheet title={t('receivers')}><div className="grid gap-5">{deliveries.map((s) => { const n = stops.indexOf(s); return (
              <div key={s.key} role="group" aria-label={label(s.key)} className="grid gap-3 tab:grid-cols-2">
                {deliveries.length > 1 && <p className="flex min-w-0 items-center gap-2.5 font-medium tab:col-span-2"><span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-pill bg-ink text-tiny font-semibold text-on-ink">{n + 1}</span><bdi className="truncate">{short(s) || titleOf(n)}</bdi></p>}
                <TextField label={t('receiver')} name={`stops.${n}.receiverName`} value={s.receiverName} onChange={(e) => setStop(s.key, { receiverName: e.target.value })} /><TextField label={t('receiver_phone')} name={`stops.${n}.receiverPhone`} ltr type="tel" value={s.receiverPhone} onChange={(e) => setStop(s.key, { receiverPhone: e.target.value })} />
              </div>); })}</div></Sheet>
            <Sheet title={t('load')}><div className="grid gap-4">
              <PartProblem name="items" />
              <TextField label={t('goods_what')} name="goodsDescription" placeholder={t('goods_example')} value={d.goods} onChange={(e) => put({ goods: e.target.value })} />
              {count > 1 && !!d.lines.length && <Switch label={t('each_vehicle')} checked={d.same} onChange={(same) => put({ same })} />}
              {d.lines.map((l, n) => (
                <div key={l.key} className="grid items-end gap-3 border-t border-line pt-4 tab:grid-cols-[minmax(0,1fr)_6rem_auto]">
                  <Combo path="/products" params={work} label={t('product')} name={`items.${n}.productId`} value={l.product} text={(p: Item<'/products'>) => name(p)} detail={(p) => <Code>{p.sku}</Code>} onChange={(p) => setLine(l.key, { product: p && { id: p.id, text: name(p) } })} foot={<TextLink href={link('products')} target="_blank">{t('add_new_product')}</TextLink>} />
                  <TextField label={t('quantity')} name={`items.${n}.quantity`} ltr type="number" min={1} max={500} value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} />
                  <IconButton look="plain" icon="trash" label={t('remove_line')} onClick={() => put({ lines: d.lines.filter((x) => x !== l) })} />
                  {(pickups.length > 1 || deliveries.length > 1 || (count > 1 && !d.same)) && <div className="grid gap-3 tab:col-span-3 tab:grid-cols-3">
                    {pickups.length > 1 && <SelectField label={t('load_at')} name={`items.${n}.pickup`} value={l.pickup} onChange={(e) => setLine(l.key, { pickup: e.target.value })} options={pickups.map((s) => [s.key, label(s.key)] as const)} />}
                    {deliveries.length > 1 && <SelectField label={t('unload_at')} name={`items.${n}.delivery`} value={l.delivery} onChange={(e) => setLine(l.key, { delivery: e.target.value })} options={deliveries.map((s) => [s.key, label(s.key)] as const)} />}
                    {count > 1 && !d.same && <SelectField label={t('for_vehicle')} name={`items.${n}.vehicleNo`} value={l.vehicleNo} onChange={(e) => setLine(l.key, { vehicleNo: Number(e.target.value) })} options={Array.from({ length: count }, (_, v) => [v + 1, String(v + 1)] as const)} />}
                  </div>}
                </div>))}
              <div className="flex flex-wrap items-center gap-3"><Button small icon="plus" onClick={() => put({ lines: [...d.lines, { key: key(), product: null, quantity: '1', vehicleNo: 1, pickup: '', delivery: '' }] })}>{t('add_product')}</Button><p className="min-w-0 flex-1 basis-64 text-small text-ink-faint">{t('products_hint')}</p></div>
              <AreaField label={t('notes_for')} name="notes" optional value={d.notes} onChange={(e) => put({ notes: e.target.value })} />
            </div></Sheet>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-5">
            <Sheet title={t('vehicle')}><div className="grid gap-4">
              <Pills label={t('type')} name="vehicleType" options={types} value={d.vehicleType} onChange={(vehicleType) => put({ vehicleType })} />
              <div className="grid gap-4 tab:grid-cols-2">
                <TextField label={t('count')} name="vehicleCount" ltr type="number" min={1} max={50} value={d.count} onChange={(e) => put({ count: e.target.value })} />
                <TextField label={t('weight_each')} name="weightKg" ltr inputMode="numeric" unit={c('kg')} value={d.weight} onChange={(e) => put({ weight: e.target.value.replace(/\D/g, '') })} />
              </div>
            </div></Sheet>
            {/* Any date can be chosen. The server says it when the times do not fit together. */}
            <Sheet title={t('times')} actions={<span className="text-small text-ink-faint">{t('saudi')}</span>}><div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14.5rem),1fr))] gap-4">
              <TextField label={t('pickup_at')} name="pickupAt" type="datetime-local" value={d.pickupAt} onChange={(e) => put({ pickupAt: e.target.value, ...(!d.ownClose && { closesAt: closesFor(e.target.value) }) })} />
              <TextField label={t('deliver_by')} name="deliverBy" optional type="datetime-local" value={d.deliverBy} onChange={(e) => put({ deliverBy: e.target.value })} />
              <TextField label={t('closes')} name="closesAt" type="datetime-local" value={d.closesAt} onChange={(e) => put({ closesAt: e.target.value, ownClose: !!e.target.value })} />
            </div></Sheet>
            <Sheet title={t('who')}><div className="grid gap-4">
              <Pills label={t('who')} hideLabel name="visibility" value={d.visibility} options={(['all', 'approved', 'groups', 'chosen'] as const).map((v) => [v, t(v)] as const)} onChange={(visibility) => put({ visibility })} />
              {d.visibility === 'groups' && <Members path="groups" chosen={d.groupIds} onChange={(groupIds) => put({ groupIds })} empty={t('no_groups')} />}
              {d.visibility === 'chosen' && <Members path="carriers" chosen={d.carrierIds} onChange={(carrierIds) => put({ carrierIds })} empty={t('no_mine')} />}
              <Check label={t('is_urgent')} checked={d.urgent} onChange={(e) => put({ urgent: e.target.checked })} />
            </div></Sheet>
          </div>
        </div>
        <div className={`sticky z-20 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-card bg-ink p-3.5 text-on-ink shadow-glass tab:ps-6 ${me?.actingAsUser ? 'bottom-28' : 'bottom-4'}`}>
          <div className="min-w-0 flex-1 basis-60 max-tab:px-1.5">
            <p className="truncate text-lead font-medium tab:text-title"><bdi>{short(stops[0]!) || c('pickup')}</bdi> – <bdi>{short(stops.at(-1)!) || c('delivery')}</bdi></p>
            <div aria-live="polite" className="text-small">
              {countOk && <p>{t('summary', { stops: stops.length, vehicles: count, packages })}</p>}
              <p>{!price ? t(countOk ? 'price_wait' : 'price_count') : price.available ? t('price_parts', { freight: f.money(price.freightHalalas), vat: f.money(price.vatHalalas) }) : t('price_none')}</p>
            </div>
          </div>
          <div className="flex-1 basis-60 tab:max-w-96"><Button type="submit" look="main" full busy={save.busy}>{price?.available ? t('book', { price: f.money(price.totalHalalas) }) : t('book_no_price')}</Button></div>
        </div>
      </Form>
      <AddressMap title={onMap ? titleOf(stops.findIndex((s) => s.key === onMap.key)) : ''} start={onMap?.address ?? null} cities={cities} onClose={() => setOnMap(null)} onSave={(address) => setStop(onMap!.key, { address })} />
    </Page>);
}
function Members({ path, chosen, onChange, empty }: { path: 'groups' | 'carriers'; chosen: string[]; onChange: (ids: string[]) => void; empty: ReactNode }) {
  const work = useWork(), name = useName(), groups = useGet(path === 'groups' ? '/carrier-groups' : null, work).data?.items, mine = useGet(path === 'carriers' ? '/approved-carriers' : null, work).data?.items;
  const list = useMemo(() => groups?.map((g) => ({ id: g.id, text: g.name })) ?? mine?.map((x) => ({ id: x.id, text: name(x) })), [groups, mine, name]);
  if (list && !list.length) return <p className="flex gap-2 text-ink-soft"><Icon name="info" />{empty}</p>;
  return <div className="grid tab:grid-cols-2">{list?.map((x) => <Check key={x.id} label={x.text} checked={chosen.includes(x.id)} onChange={(e) => onChange(e.target.checked ? [...chosen, x.id] : chosen.filter((y) => y !== x.id))} />)}</div>;
}
