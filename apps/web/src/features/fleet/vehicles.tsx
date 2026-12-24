'use client';
import { useState } from 'react';
import { api, type Answer } from '@/lib/api';
import { refresh, useAction, useApp, useCalm, useGet, useList, useWords } from '@/lib/app';
import { common, vehicleTypes } from '@/lib/words';
import { Button, Code, Empty, Facts, Form, Loaded, Page, Panel, RowActions, Search, SelectField, Sheet, Switch, Table, Tabs, Tag, TextField, toast } from '@/ui';
import { Documents } from '@/ui-parts/documents';
import { Expiry } from '@/ui-parts/expiry';
import { toNumber } from '@/ui-parts/number';
import { useCarrier } from './drivers';
import { words } from './words';

type Vehicle = Answer<'/vehicles/{id}'>;
const TYPES = ['flatbed', 'curtain', 'box', 'reefer', 'lowbed', 'pickup'] as const;
const KINDS = ['registration', 'insurance', 'periodic_inspection', 'other'] as const;

function ActiveSwitch({ vehicle, hideLabel }: { vehicle: Vehicle; hideLabel?: boolean }) {
  const t = useWords(words);
  const change = useAction(async (isActive: boolean) => {
    try { await api.patch('/vehicles/{id}', { isActive }, { id: vehicle.id }); } catch (e) { toast(e as never); return; }
    await refresh('/vehicles', '/documents'); toast(t(isActive ? 'switched_on' : 'switched_off'));
  });
  return <Switch label={hideLabel ? t('switch_of', { name: vehicle.plate }) : t('active')} hideLabel={hideLabel} checked={vehicle.isActive} disabled={change.busy} onChange={(on) => { void change.go(on); }} />;
}

export function Vehicles() {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), vt = useWords(vehicleTypes), carrier = useCarrier();
  const [q, setQ] = useState(''), [tab, setTab] = useState<'active' | 'off'>('active'), search = useCalm(q), [adding, setAdding] = useState(false);
  const list = useList('/vehicles', { search, active: tab === 'active' });
  return (
    <Page title={t('vehicles')} actions={carrier && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{t('add_vehicle')}</Button>} tools={<><Search label={t('search_vehicle')} value={q} onChange={setQ} className="w-full tab:w-80" /><Tabs label={t('which')} value={tab} onChange={setTab} options={[['active', t('active')], ['off', t('off')]]} /></>}>
      <Table label={t('vehicles')} list={list} rowKey={(v) => v.id} href={(v) => `${base}/vehicles/${v.id}`}
        empty={search || tab === 'off' ? t('no_vehicle_found') : <Empty icon="truck" title={t('no_vehicles')} action={carrier && <Button icon="plus" onClick={() => setAdding(true)}>{t('add_vehicle')}</Button>} />}
        columns={[
          { title: c('plate'), main: true, cell: (v) => <Code>{v.plate}</Code> },
          { title: c('kind'), cell: (v) => vt(v.type) },
          { title: t('capacity'), end: true, cell: (v) => f.kg(v.capacityKg) },
          { title: t('registration_expires'), cell: (v) => <Expiry date={v.registrationExpiresOn} /> },
          ...(carrier ? [{ title: t('active'), end: true, cell: (v: Vehicle) => <RowActions><ActiveSwitch vehicle={v} hideLabel /></RowActions> }] : []),
        ]} />
      <Panel title={t('add_vehicle')} open={adding} onClose={() => setAdding(false)}><VehicleForm vehicle={null} onDone={() => setAdding(false)} /></Panel>
    </Page>);
}

export function VehiclePage({ id }: { id: string }) {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), vt = useWords(vehicleTypes), carrier = useCarrier(), vehicle = useGet('/vehicles/{id}', { id }), docs = useGet('/vehicles/{id}/documents', { id }), [editing, setEditing] = useState(false);
  const v = vehicle.data, reload = () => refresh('/vehicles', '/documents');
  return (
    <Page title={v ? <Code>{v.plate}</Code> : t('vehicle')} back={`${base}/vehicles`} actions={carrier && v && <><ActiveSwitch vehicle={v} /><Button look="main" icon="edit" onClick={() => setEditing(true)}>{t('edit_vehicle')}</Button></>}>
      <Loaded of={vehicle}>{(v) => (
        <>
          <Sheet>{!v.isActive && <p className="mb-4"><Tag kind="warn">{t('switched_off')}</Tag></p>}<Facts columns items={[[c('kind'), vt(v.type)], [t('capacity'), f.kg(v.capacityKg)], [t('registration_expires'), <Expiry key="e" date={v.registrationExpiresOn} />]]} /></Sheet>
          <Documents items={docs.data?.items} kinds={KINDS}
            onAdd={carrier ? async (doc) => { await api.post('/vehicles/{id}/documents', doc, { id }); await reload(); } : undefined}
            onRemove={carrier ? async (docId) => { await api.del('/fleet-documents/{id}', { id: docId }); await reload(); } : undefined} />
          <Panel title={t('edit_vehicle')} open={editing} onClose={() => setEditing(false)}><VehicleForm vehicle={v} onDone={() => setEditing(false)} /></Panel>
        </>)}
      </Loaded>
    </Page>);
}

function VehicleForm({ vehicle, onDone }: { vehicle: Vehicle | null; onDone: () => void }) {
  const t = useWords(words), c = useWords(common), vt = useWords(vehicleTypes);
  const [v, set] = useState({ plate: vehicle?.plate ?? '', type: vehicle?.type ?? '' as Vehicle['type'], capacityKg: String(vehicle?.capacityKg ?? ''), registrationExpiresOn: vehicle?.registrationExpiresOn ?? '' });
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => {
    const body = { ...v, capacityKg: toNumber(v.capacityKg) };
    if (vehicle) {
      const changed = Object.fromEntries((['plate', 'type', 'capacityKg', 'registrationExpiresOn'] as const).filter((k) => body[k] !== vehicle[k]).map((k) => [k, body[k]]));
      await api.patch('/vehicles/{id}', changed, { id: vehicle.id });
    } else await api.post('/vehicles', body);
    await refresh('/vehicles', '/documents', '/dashboard'); toast(t('vehicle_saved')); onDone();
  });
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      <TextField label={c('plate')} {...field('plate')} ltr />
      <SelectField label={c('kind')} {...field('type')} options={TYPES.map((x) => [x, vt(x)])} />
      <TextField label={t('capacity')} {...field('capacityKg')} ltr inputMode="numeric" />
      <TextField label={t('registration_expires')} {...field('registrationExpiresOn')} ltr type="date" />
      <Button type="submit" look="main" busy={save.busy}>{t('save_vehicle')}</Button>
    </Form>);
}
