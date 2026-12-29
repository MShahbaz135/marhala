'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { can, refresh, useAction, useApp, useGet, useMe, useName, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Button, Facts, Form, Loaded, Money, Page, Panel, SelectField, Sheet, Table, Tabs, TextField, toast, Way } from '@/ui';
import { fromScaled, toHalalas, toNumber, toScaled, toSar } from '@/ui-parts/number';

const words = both({
  en: { title: 'Prices', rates: 'City rates', rules: 'Margin and VAT', any_city: 'All cities', amount: 'Carrier pay per vehicle', changed: 'Changed', set: 'Set a rate', save_rate: 'Save rate', rate_saved: 'Rate saved', none: 'No rates for this city.', pick: 'Choose a city', sar: 'SAR', percent: '%', margin: 'Platform margin', vat: 'VAT', stop: 'Pay per extra stop', save: 'Save prices', saved: 'Prices saved', new_only: 'Used for new bookings only. Open bookings keep their price.', example: 'Example', example_text: 'One vehicle, a city rate of SAR 1,000 and one extra stop.', rate: 'City rate', extra: 'One extra stop', freight: 'Freight for the shipper', total: 'Total with VAT', more: 'Show more' },
  ar: { title: 'الأسعار', rates: 'أسعار المدن', rules: 'الهامش والضريبة', any_city: 'كل المدن', amount: 'أجرة الناقل لكل مركبة', changed: 'آخر تغيير', set: 'تحديد سعر', save_rate: 'حفظ السعر', rate_saved: 'تم حفظ السعر', none: 'لا توجد أسعار لهذه المدينة.', pick: 'اختر مدينة', sar: 'ر.س', percent: '٪', margin: 'هامش المنصة', vat: 'ضريبة القيمة المضافة', stop: 'أجرة كل توقف إضافي', save: 'حفظ الأسعار', saved: 'تم حفظ الأسعار', new_only: 'تطبق على الحجوزات الجديدة فقط. الحجوزات المفتوحة تحتفظ بسعرها.', example: 'مثال', example_text: 'مركبة واحدة، وسعر مدن ‎1,000 ر.س وتوقف إضافي واحد.', rate: 'سعر المدن', extra: 'توقف إضافي واحد', freight: 'أجرة الشحن على الشاحن', total: 'الإجمالي مع الضريبة', more: 'عرض المزيد' },
});
type Rules = { marginBps: number; vatBps: number; extraStopHalalas: number };
type Pair = { fromCityId: string; toCityId: string; amount: string };

export function Pricing() {
  const t = useWords(words), [tab, setTab] = useState('rates'), [pair, setPair] = useState<Pair | null>(null), me = useMe().data;
  const maySet = !!me && can(me, 'pricing:write');
  return (
    <Page title={t('title')} actions={maySet && tab === 'rates' && <Button look="main" icon="plus" onClick={() => setPair({ fromCityId: '', toCityId: '', amount: '' })}>{t('set')}</Button>}
      tools={<Tabs label={t('title')} value={tab} onChange={setTab} options={[['rates', t('rates')], ['rules', t('rules')]]} />}>
      {tab === 'rates' ? <Rates onPick={maySet ? setPair : undefined} /> : <RulesTab may={maySet} />}
      <Panel title={t('set')} open={!!pair} onClose={() => setPair(null)}>{pair && <RateForm start={pair} onDone={() => setPair(null)} />}</Panel>
    </Page>);
}

function Rates({ onPick }: { onPick?: (pair: Pair) => void }) {
  const { f } = useApp(), t = useWords(words), c = useWords(common), name = useName();
  const rates = useGet('/delivery-rates'), cities = useGet('/cities').data?.items ?? [], [city, setCity] = useState(''), [shown, setShown] = useState(50);
  const cityName = (id: number) => { const x = cities.find((y) => y.id === id); return x ? name(x) : '…'; };
  const all = rates.data?.items.filter((r) => !city || String(r.fromCityId) === city || String(r.toCityId) === city);
  type Rate = NonNullable<typeof all>[number];
  return (
    <>
      <SelectField label={c('city')} className="w-full tab:w-72" value={city} onChange={(e) => { setCity(e.target.value); setShown(50); }} empty={t('any_city')} options={cities.map((x) => [x.id, name(x)])} />
      <Table label={t('rates')} rowKey={(r: Rate) => `${r.fromCityId}-${r.toCityId}`} empty={t('none')}
        list={{ items: all?.slice(0, shown), error: rates.error, more: (all?.length ?? 0) > shown, loadingMore: false, loadMore: () => setShown((n) => n + 50), reload: () => rates.mutate() }}
        onOpen={onPick && ((r: Rate) => onPick({ fromCityId: String(r.fromCityId), toCityId: String(r.toCityId), amount: toSar(r.amountHalalas) }))}
        columns={[
          { title: c('route'), main: true, cell: (r: Rate) => <Way from={cityName(r.fromCityId)} to={cityName(r.toCityId)} /> },
          { title: t('changed'), cell: (r: Rate) => f.date(r.changedAt) },
          { title: t('amount'), end: true, cell: (r: Rate) => <Money halalas={r.amountHalalas} /> },
        ]} />
    </>);
}

function RateForm({ start, onDone }: { start: Pair; onDone: () => void }) {
  const t = useWords(words), c = useWords(common), name = useName(), cities = useGet('/cities').data?.items ?? [];
  const [v, set] = useState(start), field = (key: keyof Pair) => ({ value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => {
    await api.put('/delivery-rates', { fromCityId: Number(v.fromCityId), toCityId: Number(v.toCityId), amountHalalas: toHalalas(v.amount) });
    await refresh('/delivery-rates'); toast(t('rate_saved')); onDone();
  });
  const options = cities.map((x) => [x.id, name(x)] as [number, string]);
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      <SelectField label={c('from')} name="fromCityId" {...field('fromCityId')} empty={t('pick')} options={options} />
      <SelectField label={c('to')} name="toCityId" {...field('toCityId')} empty={t('pick')} options={options} />
      <TextField label={t('amount')} name="amountHalalas" {...field('amount')} unit={t('sar')} ltr inputMode="decimal" />
      <Button type="submit" look="main" busy={save.busy} disabled={!v.fromCityId || !v.toCityId || !v.amount}>{t('save_rate')}</Button>
    </Form>);
}

function RulesTab({ may }: { may: boolean }) {
  const rules = useGet('/price-settings');
  return <Loaded of={rules}>{(x) => <RulesForm rules={x} may={may} />}</Loaded>;
}

function RulesForm({ rules, may }: { rules: Rules; may: boolean }) {
  const t = useWords(words), [v, set] = useState({ margin: fromScaled(rules.marginBps, 100), vat: fromScaled(rules.vatBps, 100), stop: toSar(rules.extraStopHalalas) });
  const field = (key: keyof typeof v) => ({ value: v[key], readOnly: !may, onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const body = (): Rules => ({ marginBps: toScaled(v.margin, 100), vatBps: toScaled(v.vat, 100), extraStopHalalas: toHalalas(v.stop) });
  const save = useAction(async () => { await api.put('/price-settings', body()); await refresh('/price-settings'); toast(t('saved')); });
  // The same sum as the API: whole halalas, each line rounded half up.
  const b = body(), ok = [v.margin, v.vat, v.stop].every((s) => Number.isFinite(toNumber(s))), percent = (h: number, bps: number) => Math.floor((h * bps + 5000) / 10_000);
  const rate = 100_000, carrier = rate + b.extraStopHalalas, margin = percent(carrier, b.marginBps), vat = percent(carrier + margin, b.vatBps);
  const line = (label: string, halalas: number): [string, React.ReactNode] => [label, ok ? <Money halalas={halalas} /> : '–'];
  return (
    <div className="grid items-start gap-5 desk:grid-cols-2">
      <Sheet title={t('rules')}>
        <Form error={save.error} onSubmit={() => { if (may) void save.go(); }}>
          <TextField label={t('margin')} name="marginBps" {...field('margin')} unit={t('percent')} ltr inputMode="decimal" />
          <TextField label={t('vat')} name="vatBps" {...field('vat')} unit={t('percent')} ltr inputMode="decimal" />
          <TextField label={t('stop')} name="extraStopHalalas" {...field('stop')} unit={t('sar')} ltr inputMode="decimal" />
          <p className="text-small text-ink-soft">{t('new_only')}</p>
          {may && <Button type="submit" look="main" busy={save.busy}>{t('save')}</Button>}
        </Form>
      </Sheet>
      <Sheet title={t('example')}>
        <p className="mb-4 text-ink-soft">{t('example_text')}</p>
        <Facts items={[line(t('rate'), rate), line(t('extra'), b.extraStopHalalas), line(t('margin'), margin), line(t('freight'), carrier + margin), line(t('vat'), vat), line(t('total'), carrier + margin + vat)]} />
      </Sheet>
    </div>);
}
