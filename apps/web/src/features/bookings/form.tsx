'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Answer, api, Input, Item } from '@/lib/api';
import { refresh, useAction, useApp, useCalm, useGet, useName, useWords } from '@/lib/app';
import { fromLocalInput, toLocalInput } from '@/lib/i18n';
import { common, vehicleTypes } from '@/lib/words';
import { AreaField, Button, Check, Choice, Code, Combo, Facts, Form, Icon, IconButton, Loaded, Money, Page, SelectField, Sheet, Split, Switch, TextField, TextLink, toast } from '@/ui';
import { ForCompany, useWork, useWorkLink, WorkingFor } from '@/ui-parts/for-company';
import { words } from './words';

type Kind = 'pickup' | 'delivery';
type Stop = { key: string; kind: Kind; place: { id: string; text: string; cityId: number; contact: string | null } | null; receiverName: string; receiverPhone: string };
type Line = { key: string; product: { id: string; text: string } | null; quantity: string; vehicleNo: number; pickup: string; delivery: string };
type Draft = { stops: Stop[]; lines: Line[]; vehicleType: string; count: string; weight: string; goods: string; notes: string; urgent: boolean; pickupAt: string; closesAt: string; deliverBy: string; visibility: 'all' | 'approved' | 'groups' | 'chosen'; groupIds: string[]; carrierIds: string[]; same: boolean };
const key = () => crypto.randomUUID();
const stop = (kind: Kind): Stop => ({ key: key(), kind, place: null, receiverName: '', receiverPhone: '' });
/** Tomorrow at eight, and carriers may accept until this evening. People change it, but it is never empty or in the past. */
function start(): Draft {
  const day = 86_400_000, morning = new Date(Math.floor((Date.now() + 3 * 3_600_000 + 2 * day) / day) * day + 5 * 3_600_000);
  return { stops: [stop('pickup'), stop('delivery')], lines: [], vehicleType: '', count: '1', weight: '', goods: '', notes: '', urgent: false, pickupAt: toLocalInput(morning), closesAt: toLocalInput(new Date(+morning - 14 * 3_600_000)), deliverBy: '', visibility: 'all', groupIds: [], carrierIds: [], same: true };
}

export function BookingForm() { const { base } = useApp(), t = useWords(words); return <ForCompany kind="shipper" title={t('new')} back={`${base}/bookings`} needs={['bookings:write']}><NewBooking /></ForCompany>; }
function NewBooking() {
  const copy = useSearchParams().get('copy'), { base } = useApp(), t = useWords(words), old = useGet(copy ? '/bookings/{id}' : null, { id: copy });
  if (copy && !old.data) return <Page title={t('new')} back={`${base}/bookings`}><Loaded of={old}>{() => null}</Loaded></Page>;
  return <Editor from={old.data} />;
}
function copyOf(b: Answer<'/bookings/{id}'>, name: (x: { nameEn: string; nameAr: string }) => string): Draft {
  const stops = b.stops.map((s): Stop => ({ key: key(), kind: s.kind, place: s.locationId ? { id: s.locationId, text: s.name, cityId: s.cityId, contact: s.receiverName } : null, receiverName: s.kind === 'delivery' ? s.receiverName ?? '' : '', receiverPhone: s.kind === 'delivery' ? s.receiverPhone ?? '' : '' }));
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
  const move = (n: number, by: number) => { const next = [...stops]; [next[n], next[n + by]] = [next[n + by]!, next[n]!]; put({ stops: next }); };
  const add = (kind: Kind) => { const next = [...stops], at = kind === 'pickup' ? next.findLastIndex((s) => s.kind === 'pickup') + 1 : next.length; next.splice(at, 0, stop(kind)); put({ stops: next }); };
  const label = (k: string) => { const n = stops.findIndex((s) => s.key === k); return `${n + 1}. ${stops[n]?.place?.text ?? t('place')}`; };
  const seqOf = (l: Line, kind: Kind) => { const list = kind === 'pickup' ? pickups : deliveries, k = list.length === 1 ? list[0]!.key : l[kind]; return stops.findIndex((s) => s.key === k) + 1; };

  // ----- the price, while the person is still filling in -----
  const route = countOk && stops.every((s) => s.place) ? { stops: stops.map((s) => ({ kind: s.kind, cityId: s.place!.cityId })), vehicleCount: count } : null, asked = useCalm(route && JSON.stringify(route), 300);
  const [quote, setQuote] = useState<Answer<'/quotes', 'post'> | null>(null);
  useEffect(() => { let alive = true; if (!asked) return; api.post('/quotes', JSON.parse(asked)).then((q) => { if (alive) setQuote(q); }, () => { if (alive) setQuote(null); }); return () => { alive = false; }; }, [asked]);
  const price = route ? quote : null, perVehicle = d.lines.filter((l) => l.product).reduce((n, l) => n + (Number(l.quantity) || 0), 0), packages = d.lines.length ? (d.same ? perVehicle * count : perVehicle) : deliveries.length * count;

  const save = useAction(async () => {
    const lines = d.lines.filter((l) => l.product), cars = d.same ? Array.from({ length: count }, (_, n) => n + 1) : null;
    const body: Input<'/bookings', 'post'> = {
      stops: stops.map((s) => ({ kind: s.kind, locationId: s.place?.id ?? '', ...(s.receiverName && { receiverName: s.receiverName }), ...(s.receiverPhone && { receiverPhone: s.receiverPhone }) })),
      vehicleType: d.vehicleType as 'box', vehicleCount: wanted, goodsDescription: d.goods, weightKg: Number(d.weight), ...(d.notes.trim() && { notes: d.notes }), isUrgent: d.urgent,
      pickupAt: d.pickupAt ? fromLocalInput(d.pickupAt) : '', closesAt: d.closesAt ? fromLocalInput(d.closesAt) : '', ...(d.deliverBy && { deliverBy: fromLocalInput(d.deliverBy) }), visibility: d.visibility, groupIds: d.groupIds, carrierIds: d.carrierIds,
      items: (cars ?? [0]).flatMap((v) => lines.map((l) => ({ vehicleNo: v || l.vehicleNo, productId: l.product!.id, quantity: Number(l.quantity), pickup: seqOf(l, 'pickup'), delivery: seqOf(l, 'delivery') }))),
    };
    const b = await api.post('/bookings', body, work);
    await refresh('/bookings', '/dashboard', '/orders'); toast(t(b.status === 'open' ? 'booked' : 'booked_wait', { n: b.number })); router.push(`${base}/bookings/${b.id}`);
  });
  const types = Object.keys(vehicleTypes.en).map((k) => [k, vt(k as 'box')] as const);
  return (
    <Page title={t('new')} back={`${base}/bookings`}>
      <WorkingFor kind="shipper" />
      <Form error={save.error} onSubmit={() => { void save.go(); }} className="grid gap-5">
        <Split side={<div className="grid gap-5 desk:sticky desk:top-5">
          <Sheet title={t('price_title')}>
            <div aria-live="polite" className="grid gap-4">
              {!price ? <p className="text-ink-soft">{t(countOk ? 'price_wait' : 'price_count')}</p> : !price.available ? <p>{t('price_none')}</p> : <><Money big halalas={price.totalHalalas} /><Facts items={[[t('before_vat'), <Money key="f" halalas={price.freightHalalas} />], [c('vat'), <Money key="v" halalas={price.vatHalalas} />]]} /></>}
              {countOk && <p className="text-small text-ink-soft">{t('summary', { stops: stops.length, vehicles: count, packages })}</p>}
            </div>
            <Button type="submit" look="main" full busy={save.busy} className="mt-5">{price?.available ? t('book', { price: f.money(price.totalHalalas) }) : t('book_no_price')}</Button>
          </Sheet></div>}>
          <Sheet title={t('route')}>
            <ol className="grid gap-5">{stops.map((s, n) => (
              <li key={s.key} className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
                {n < stops.length - 1 && <span aria-hidden className="absolute start-4 top-9 -bottom-10 -ms-px border-s-2 border-dotted border-route-later" />}
                <span aria-hidden className={`relative mt-7 grid size-8 place-items-center self-start border-2 text-tiny font-semibold ${s.kind === 'pickup' ? 'rounded-small' : 'rounded-pill'} ${s.place ? 'border-ink bg-ink text-on-ink' : 'border-line-strong bg-sheet'}`}>{n + 1}</span>
                <div className="grid gap-3 tab:grid-cols-2">
                  <div className="flex items-end gap-1 tab:col-span-2">
                    <Combo className="flex-1" path="/locations" params={work} label={c(s.kind)} name={`stops.${n}.locationId`} value={s.place} text={(l) => l.name} detail={(l) => l.address} onChange={(l) => setStop(s.key, { place: l && { id: l.id, text: l.name, cityId: l.cityId, contact: l.contactName } })} foot={<TextLink href={link('places')} target="_blank">{t('add_place')}</TextLink>} />
                    <span className="flex max-tab:hidden">{stops.length > 2 && <><IconButton look="plain" icon="up" label={t('up')} disabled={!n || !canSwap(stops, n - 1)} onClick={() => move(n, -1)} /><IconButton look="plain" icon="down" label={t('down')} disabled={n === stops.length - 1 || !canSwap(stops, n)} onClick={() => move(n, 1)} /></>}</span>
                    {(s.kind === 'pickup' ? pickups : deliveries).length > 1 && <IconButton look="plain" icon="trash" label={t('remove_stop', { n: n + 1 })} onClick={() => put({ stops: stops.filter((x) => x !== s) })} />}
                  </div>
                  {s.kind === 'delivery' && <><TextField label={t('receiver')} name={`stops.${n}.receiverName`} placeholder={s.place?.contact ?? undefined} value={s.receiverName} onChange={(e) => setStop(s.key, { receiverName: e.target.value })} /><TextField label={t('receiver_phone')} name={`stops.${n}.receiverPhone`} ltr type="tel" value={s.receiverPhone} onChange={(e) => setStop(s.key, { receiverPhone: e.target.value })} /></>}
                </div>
              </li>))}</ol>
            <div className="mt-5 flex flex-wrap items-center gap-2 ps-11"><Button small icon="plus" onClick={() => add('pickup')}>{t('add_pickup')}</Button><Button small icon="plus" onClick={() => add('delivery')}>{t('add_delivery')}</Button><p className="basis-full pt-1 text-small text-ink-faint">{t('contact')}</p></div>
          </Sheet>
          <Sheet title={t('vehicle')}><div className="grid gap-4 tab:grid-cols-3">
            <SelectField label={t('type')} name="vehicleType" options={types} value={d.vehicleType} onChange={(e) => put({ vehicleType: e.target.value })} />
            <TextField label={t('count')} name="vehicleCount" ltr type="number" min={1} max={50} value={d.count} onChange={(e) => put({ count: e.target.value })} />
            <TextField label={t('weight_each')} name="weightKg" ltr inputMode="numeric" unit={c('kg')} value={d.weight} onChange={(e) => put({ weight: e.target.value.replace(/\D/g, '') })} />
          </div></Sheet>
          <Sheet title={t('load')}><div className="grid gap-4">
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
          </div></Sheet>
          <Sheet title={t('times')} actions={<span className="text-small text-ink-faint">{t('saudi')}</span>}><div className="grid gap-4 tab:grid-cols-3">
            <TextField label={t('pickup_at')} name="pickupAt" type="datetime-local" value={d.pickupAt} onChange={(e) => put({ pickupAt: e.target.value })} /><TextField label={t('closes')} name="closesAt" type="datetime-local" max={d.pickupAt} value={d.closesAt} onChange={(e) => put({ closesAt: e.target.value })} /><TextField label={t('deliver_by')} name="deliverBy" optional type="datetime-local" min={d.pickupAt} value={d.deliverBy} onChange={(e) => put({ deliverBy: e.target.value })} />
          </div></Sheet>
          <Sheet title={t('who')}><div className="grid gap-4">
            <fieldset className="grid gap-2 tab:grid-cols-2"><legend className="sr-only">{t('who')}</legend>{(['all', 'approved', 'groups', 'chosen'] as const).map((v) => <Choice key={v} name="visibility" value={v} checked={d.visibility === v} onChange={() => put({ visibility: v })} title={t(v)} />)}</fieldset>
            {d.visibility === 'groups' && <Members path="groups" chosen={d.groupIds} onChange={(groupIds) => put({ groupIds })} empty={t('no_groups')} />}
            {d.visibility === 'chosen' && <Members path="carriers" chosen={d.carrierIds} onChange={(carrierIds) => put({ carrierIds })} empty={t('no_mine')} />}
            <AreaField label={t('notes_for')} name="notes" optional value={d.notes} onChange={(e) => put({ notes: e.target.value })} />
            <Check label={t('is_urgent')} checked={d.urgent} onChange={(e) => put({ urgent: e.target.checked })} />
          </div></Sheet>
        </Split>
      </Form>
    </Page>);
}
/** The first stop stays a pickup and the last one a delivery. */
function canSwap(stops: Stop[], n: number) { const next = [...stops]; [next[n], next[n + 1]] = [next[n + 1]!, next[n]!]; return next[0]!.kind === 'pickup' && next.at(-1)!.kind === 'delivery'; }
function Members({ path, chosen, onChange, empty }: { path: 'groups' | 'carriers'; chosen: string[]; onChange: (ids: string[]) => void; empty: ReactNode }) {
  const work = useWork(), name = useName(), groups = useGet(path === 'groups' ? '/carrier-groups' : null, work).data?.items, mine = useGet(path === 'carriers' ? '/approved-carriers' : null, work).data?.items;
  const list = useMemo(() => groups?.map((g) => ({ id: g.id, text: g.name })) ?? mine?.map((x) => ({ id: x.id, text: name(x) })), [groups, mine, name]);
  if (list && !list.length) return <p className="flex gap-2 text-ink-soft"><Icon name="info" />{empty}</p>;
  return <div className="grid tab:grid-cols-2">{list?.map((x) => <Check key={x.id} label={x.text} checked={chosen.includes(x.id)} onChange={(e) => onChange(e.target.checked ? [...chosen, x.id] : chosen.filter((y) => y !== x.id))} />)}</div>;
}
