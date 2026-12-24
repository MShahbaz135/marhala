'use client';
import { useState } from 'react';
import { saveFile, urlOf, type Answer } from '@/lib/api';
import { can, groupOf, useAction, useApp, useGet, useList, useMe, useName, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common, orderStates } from '@/lib/words';
import { Button, Code, Empty, Loaded, Money, Notice, OrderTag, Page, SelectField, Sheet, Table, TextField, toast, Way } from '@/ui';
import { today } from '@/ui-parts/expiry';

const words = both({
  en: { title: 'Reports', wrong_days: 'Choose two days. The first day must not be after the last day.', from: 'From day', to: 'To day', all_states: 'All states', state: 'Order state', all_companies: 'All companies', company: 'Company', download: 'Download for Excel', summary: 'Summary', orders_total: 'Orders', delivered: 'Packages delivered', returned: 'Packages returned', missing: 'Packages missing', drivers: 'Drivers on trips', by_status: 'Orders by state', routes: 'Busiest routes', no_routes: 'No trips in this period.', list: 'Orders in this period', empty: 'No orders in this period.', made: 'Made', done: 'Delivered of all', no_permission: 'You may not see reports. Ask a staff admin.' },
  ar: { title: 'التقارير', wrong_days: 'اختر يومين. يجب ألا يكون اليوم الأول بعد اليوم الأخير.', from: 'من يوم', to: 'إلى يوم', all_states: 'كل الحالات', state: 'حالة الطلب', all_companies: 'كل الشركات', company: 'الشركة', download: 'تنزيل لبرنامج Excel', summary: 'الملخص', orders_total: 'الطلبات', delivered: 'الطرود المسلمة', returned: 'الطرود المرجعة', missing: 'الطرود المفقودة', drivers: 'السائقون في الرحلات', by_status: 'الطلبات حسب الحالة', routes: 'أكثر المسارات', no_routes: 'لا توجد رحلات في هذه الفترة.', list: 'طلبات هذه الفترة', empty: 'لا توجد طلبات في هذه الفترة.', made: 'أنشئ', done: 'المسلم من الكل', no_permission: 'ليست لديك صلاحية عرض التقارير. اطلبها من مدير الفريق.' },
});
type Summary = Answer<'/reports/summary'>;

export function Reports() {
  const me = useMe().data, t = useWords(words);
  if (!me) return null;
  if (groupOf(me) === 'staff' && !can(me, 'reports')) return <Page title={t('title')}><Sheet><Empty icon="chart" title={t('no_permission')} /></Sheet></Page>;
  return <Report staff={groupOf(me) === 'staff'} />;
}

function Report({ staff }: { staff: boolean }) {
  const { f } = useApp(), t = useWords(words), c = useWords(common), states = useWords(orderStates), name = useName();
  const [from, setFrom] = useState(() => today(-29)), [to, setTo] = useState(() => today()), [status, setStatus] = useState(''), [companyId, setCompany] = useState('');
  const companies = useGet(staff ? '/companies' : null, { limit: 100, status: 'approved' }).data?.items ?? [];
  const wrong = !from || !to || from > to;
  const summary = useGet(wrong ? null : '/reports/summary', { from, to, companyId }), list = useList(wrong ? null : '/reports/orders', { from, to, status, companyId });
  const download = useAction(async () => { try { await saveFile(urlOf('/reports/orders.csv', { from, to, status, companyId }), `orders-${from}-${to}.csv`); } catch (e) { toast(e as never); } });
  const box = 'w-full tab:w-52';
  return (
    <Page title={t('title')} actions={<Button look="main" icon="download" busy={download.busy} disabled={wrong} onClick={() => { void download.go(); }}>{t('download')}</Button>}
      tools={<>
        <TextField label={t('from')} type="date" ltr className={box} value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        <TextField label={t('to')} type="date" ltr className={box} value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        <SelectField label={t('state')} className={box} value={status} onChange={(e) => setStatus(e.target.value)} empty={t('all_states')} options={(Object.keys(orderStates.en) as (keyof (typeof orderStates)['en'])[]).map((s) => [s, states(s)])} />
        {staff && <SelectField label={t('company')} className={box} value={companyId} onChange={(e) => setCompany(e.target.value)} empty={t('all_companies')} options={companies.map((x) => [x.id, name(x)])} />}
      </>}>
      {wrong ? <Notice kind="bad">{t('wrong_days')}</Notice> : <>
      <Loaded of={summary}>{(s) => <Totals s={s} />}</Loaded>
      <h2 className="text-title font-medium">{t('list')}</h2>
      <Table label={t('list')} list={list} rowKey={(o) => o.id} empty={t('empty')} columns={[
        { title: c('order'), main: true, cell: (o) => <span><Code>{o.number}</Code><span className="block text-small font-normal text-ink-soft"><Code>{o.booking}</Code></span></span> },
        { title: c('route'), cell: (o) => <Way from={o.from} to={o.to} stops={o.stops} /> },
        { title: c('status'), cell: (o) => <OrderTag status={o.status} /> },
        { title: c('driver'), wide: true, cell: (o) => o.driver ? <span><bdi>{o.driver}</bdi> <span className="block text-small text-ink-soft"><Code>{o.plate}</Code></span></span> : '–' },
        { title: t('made'), cell: (o) => f.date(o.createdAt) },
        { title: t('done'), wide: true, end: true, cell: (o) => `${f.number(o.delivered)} / ${f.number(o.packages)}` },
        { title: c('price'), end: true, cell: (o) => <Money halalas={o.price.totalHalalas ?? o.price.carrierHalalas} /> },
      ]} /></>}
    </Page>);
}

function Totals({ s }: { s: Summary }) {
  const { f } = useApp(), t = useWords(words), c = useWords(common), states = useWords(orderStates), name = useName();
  const money = ([['your_pay', s.money.freightHalalas === null ? s.money.carrierHalalas : null], ['carrier_pay', s.money.freightHalalas === null ? null : s.money.carrierHalalas], ['margin', s.money.marginHalalas], ['freight', s.money.freightHalalas], ['vat', s.money.vatHalalas], ['total', s.money.totalHalalas]] as const).filter(([, v]) => v !== null);
  const most = Math.max(1, ...Object.values(s.orders.byStatus as Record<string, number>));
  const number = (label: string, value: string) => <div key={label} className="min-w-0"><dt className="text-small text-ink-soft">{label}</dt><dd className="text-page font-light wrap-anywhere"><bdi>{value}</bdi></dd></div>;
  return (
    <>
      <Sheet title={t('summary')}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 desk:grid-cols-5">{[number(t('orders_total'), f.number(s.orders.total)), number(t('delivered'), f.number(s.packages.delivered)), number(t('returned'), f.number(s.packages.returned)), number(t('missing'), f.number(s.packages.missing)), number(t('drivers'), f.number(s.drivers))]}</dl>
        <dl className="mt-5 grid gap-x-6 gap-y-5 border-t border-line pt-5 tab:grid-cols-3">{money.map(([k, v]) => number(c(k), f.money(v)))}</dl>
      </Sheet>
      <div className="grid items-start gap-5 desk:grid-cols-2">
        <Sheet title={t('by_status')}><ul className="grid gap-3">{Object.entries(s.orders.byStatus as Record<string, number>).filter(([, n]) => n).map(([status, n]) => (
          <li key={status} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1"><span>{states(status as 'created')}</span><b className="font-medium">{f.number(n)}</b><span aria-hidden className="col-span-2 h-2 overflow-hidden rounded-pill bg-control"><span className="block h-full rounded-pill bg-accent" style={{ width: `${(n / most) * 100}%` }} /></span></li>))}</ul>
          {!s.orders.total && <p className="text-ink-soft">{t('empty')}</p>}</Sheet>
        <Sheet title={t('routes')}><ol className="grid">{s.topRoutes.map((r, n) => (
          <li key={n} className="flex items-center justify-between gap-3 border-t border-line py-3 first:border-t-0 first:pt-0"><Way from={name(r.from)} to={name(r.to)} /><b className="font-medium">{f.number(r.orders)}</b></li>))}</ol>
          {!s.topRoutes.length && <p className="text-ink-soft">{t('no_routes')}</p>}</Sheet>
      </div>
    </>);
}
