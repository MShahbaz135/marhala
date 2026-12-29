'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Answer, api, Problem } from '@/lib/api';
import { refresh, useAction, useApp, useGet, useWords } from '@/lib/app';
import { toLocalInput } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Button, Money, Notice, Page, Sheet, Table, toast } from '@/ui';
import { readCsv } from '@/ui-parts/csv-file';
import { ForCompany, useWork, WorkingFor } from '@/ui-parts/for-company';
import { words } from './words';

const HEADER = 'ref,pickup,delivery,receiverName,receiverPhone,vehicleType,vehicles,goods,weightKg,pickupAt,closesAt,sku,quantity';
const cell = (v: string | number) => /[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v);
/** First everything is checked and shown. Only then can it be saved, all of it or nothing. */
export function BookingImport() { const { base } = useApp(), t = useWords(words); return <ForCompany kind="shipper" title={t('import_title')} back={`${base}/bookings`} needs={['bookings:write']}><ImportFile /></ForCompany>; }
function ImportFile() {
  const work = useWork(), { base } = useApp(), t = useWords(words), c = useWords(common), router = useRouter(), input = useRef<HTMLInputElement>(null), [csv, setCsv] = useState(''), [ready, setReady] = useState<Answer<'/bookings/import', 'post'> | null>(null);
  const check = useAction(async (text: string) => { setCsv(text); setReady(null); setReady(await api.post('/bookings/import', { csv: text, check: true }, work)); });
  const save = useAction(async () => { const r = await api.post('/bookings/import', { csv, check: false }, work); await refresh('/bookings', '/orders', '/dashboard'); toast(t('saved_all', { n: r.bookings.length })); router.push(`${base}/bookings`); });
  const places = useGet('/locations', { ...work, limit: 3 }).data?.items, products = useGet('/products', { ...work, limit: 2 }).data?.items, problems = (check.error ?? save.error)?.problems;
  const example = () => {
    const day = (n: number, hour: string) => `${toLocalInput(new Date(Date.now() + n * 86_400_000)).slice(0, 10)} ${hour}`, at = (n: number) => places?.[n]?.name ?? ['Riyadh warehouse', 'Jeddah branch', 'Dammam branch'][n]!, sku = (n: number) => products?.[n]?.sku ?? '';
    const rows = [['A1', at(0), at(1), 'Huda Omar', '0555123456', 'box', 1, 'Pumps', 5000, day(3, '08:00'), day(2, '18:00'), sku(0), 10], ['A1', at(0), at(2) === at(0) ? at(1) : at(2), 'Sami Ali', '0555654321', '', '', '', '', '', '', sku(1), 4], ['B1', at(1), at(0), 'Huda Omar', '0555123456', 'flatbed', 2, 'Steel', 14000, day(4, '07:30'), day(3, '18:00'), '', '']];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF', HEADER, ...rows.map((r) => `\r\n${r.map(cell).join()}`)], { type: 'text/csv' })); a.download = 'bookings-example.csv'; a.click();
  };
  return (
    <Page title={t('import_title')} back={`${base}/bookings`} narrow>
      <WorkingFor kind="shipper" />
      <Sheet><div className="grid gap-5"><p className="text-ink-soft">{t('import_hint')}</p><div className="flex flex-wrap gap-2">
        <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; const text = await readCsv(file); if (text === null) toast(c('not_csv')); else void check.go(text); }} />
        <Button look={ready ? 'soft' : 'main'} icon="upload" busy={check.busy} onClick={() => input.current?.click()}>{t(csv ? 'another' : 'choose_file')}</Button><Button icon="download" onClick={example}>{t('example')}</Button>
      </div></div></Sheet>
      {problems && (problems.length ? <><Notice kind="bad">{t('problems', { n: new Set(problems.map((p) => p.row)).size })}</Notice><Table<Problem & { n: number }> label={t('import_title')} list={{ items: problems.map((p, n) => ({ ...p, n })) }} rowKey={(p) => p.n} empty="–" columns={[{ title: t('row'), main: true, width: '6rem', cell: (p) => p.row || '–' }, { title: t('field'), cell: (p) => <bdi>{p.field}</bdi> }, { title: t('problem'), cell: (p) => p.problem }]} /></> : <Notice kind="bad">{(check.error ?? save.error)!.message}</Notice>)}
      {ready && !problems && <><Notice kind="good" action={<Button look="main" small busy={save.busy} onClick={() => { void save.go(); }}>{t('save_all', { n: ready.bookings.length })}</Button>}>{t('check_ok', { n: ready.bookings.length })}</Notice>
        <Table label={t('import_title')} list={{ items: ready.bookings }} rowKey={(b) => b.ref} empty="–" columns={[{ title: t('ref'), main: true, cell: (b) => <bdi>{b.ref}</bdi> }, { title: c('stops'), cell: (b) => b.stops }, { title: c('vehicles'), cell: (b) => b.vehicles }, { title: c('total'), end: true, cell: (b) => b.totalHalalas === null ? c('no_price') : <Money halalas={b.totalHalalas} /> }]} /></>}
    </Page>);
}
