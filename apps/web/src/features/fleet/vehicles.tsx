'use client';
import { useState } from 'react';
import { api, type Answer } from '@/lib/api';
import { refresh, useAction, useApp, useCalm, useGet, useList, useName, useRights, useWords } from '@/lib/app';
import { common, vehicleTypes } from '@/lib/words';
import { Button, Code, Empty, Facts, Form, Loaded, Page, Panel, RowActions, Search, SelectField, Sheet, Switch, Table, Tabs, Tag, TextField, toast } from '@/ui';
import { Documents } from '@/ui-parts/documents';
import { Expiry } from '@/ui-parts/expiry';
import { CompanyField, useCompanyInAddress, type Chosen } from '@/ui-parts/for-company';
import { toNumber } from '@/ui-parts/number';
import { CarrierFilter, useStaff, workOf } from './drivers';
import { words } from './words';

type Vehicle = Answer<'/vehicles/{id}'>;
const TYPES = ['flatbed', 'curtain', 'box', 'reefer', 'lowbed', 'pickup'] as const;
const KINDS = ['registration', 'insurance', 'periodic_inspection', 'other'] as const;

function ActiveSwitch({ vehicle, hideLabel }: { vehicle: Vehicle; hideLabel?: boolean }) {
  const t = useWords(words), staff = useStaff();
  const change = useAction(async (isActive: boolean) => {
    try { await api.patch('/vehicles/{id}', { isActive }, { id: vehicle.id, ...workOf(staff, vehicle) }); } catch (e) { toast(e as never); return; }
    await refresh('/vehicles', '/documents'); toast(t(isActive ? 'switched_on' : 'switched_off'));
  });
  return <Switch label={hideLabel ? t('switch_of', { name: vehicle.plate }) : t('active')} hideLabel={hideLabel} checked={vehicle.isActive} disabled={change.busy} onChange={(on) => { void change.go(on); }} />;
}

export function Vehicles() {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), vt = useWords(vehicleTypes), name = useName(), rights = useRights('fleet'), staff = useStaff(), { id: companyId, chosen, set: choose } = useCompanyInAddress('carrier');
  const [q, setQ] = useState(''), [tab, setTab] = useState<'active' | 'off'>('active'), search = useCalm(q), [adding, setAdding] = useState(false);
  const list = useList('/vehicles', { search, companyId: staff ? companyId : null, active: tab === 'active' });
  return (
    <Page title={t('vehicles')} actions={rights.write && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{t('add_vehicle')}</Button>} tools={<><Search label={t('search_vehicle')} value={q} onChange={setQ} className="w-full tab:w-80" />{staff && <CarrierFilter chosen={chosen} set={choose} />}<Tabs label={t('which')} value={tab} onChange={setTab} options={[['active', t('active')], ['off', t('off')]]} /></>}>
      <Table label={t('vehicles')} list={list} rowKey={(v) => v.id} href={(v) => `${base}/vehicles/${v.id}`}
        empty={search || tab === 'off' ? t('no_vehicle_found') : <Empty icon="truck" title={t(staff ? 'no_vehicles_staff' : 'no_vehicles')} action={rights.write && <Button icon="plus" onClick={() => setAdding(true)}>{t('add_vehicle')}</Button>} />}
        columns={[
          { title: c('plate'), main: true, cell: (v) => <Code>{v.plate}</Code> },
          ...(staff && !companyId ? [{ title: c('carrier'), cell: (v: Vehicle) => <bdi>{name(v.company)}</bdi> }] : []),
          { title: c('kind'), cell: (v) => vt(v.type) },
          { title: t('capacity'), end: true, cell: (v) => f.kg(v.capacityKg) },
          { title: t('registration_expires'), cell: (v) => <Expiry date={v.registrationExpiresOn} /> },
          ...(rights.remove ? [{ title: t('active'), end: true, cell: (v: Vehicle) => <RowActions><ActiveSwitch vehicle={v} hideLabel /></RowActions> }] : []),
        ]} />
      <Panel title={t('add_vehicle')} open={adding} onClose={() => setAdding(false)}><VehicleForm vehicle={null} first={chosen} onDone={() => setAdding(false)} /></Panel>
    </Page>);
}

export function VehiclePage({ id }: { id: string }) {
  const { base, f } = useApp(), t = useWords(words), c = useWords(common), vt = useWords(vehicleTypes), name = useName(), rights = useRights('fleet'), staff = useStaff(), vehicle = useGet('/vehicles/{id}', { id }), docs = useGet('/vehicles/{id}/documents', { id }), [editing, setEditing] = useState(false);
  const v = vehicle.data, work = v ? workOf(staff, v) : {}, reload = () => refresh('/vehicles', '/documents');
  return (
    <Page title={v ? <Code>{v.plate}</Code> : t('vehicle')} back={`${base}/vehicles`} actions={v && <>{rights.remove && <ActiveSwitch vehicle={v} />}{rights.write && <Button look="main" icon="edit" onClick={() => setEditing(true)}>{t('edit_vehicle')}</Button>}</>}>
      <Loaded of={vehicle}>{(v) => (
        <>
          <Sheet>{!v.isActive && <p className="mb-4"><Tag kind="warn">{t('switched_off')}</Tag></p>}<Facts columns items={[staff && [c('carrier'), <bdi key="c">{name(v.company)}</bdi>], [c('kind'), vt(v.type)], [t('capacity'), f.kg(v.capacityKg)], [t('registration_expires'), <Expiry key="e" date={v.registrationExpiresOn} />]]} /></Sheet>
          <Documents items={docs.data?.items} kinds={KINDS}
            onAdd={rights.write ? async (doc) => { await api.post('/vehicles/{id}/documents', doc, { id, ...work }); await reload(); } : undefined}
            onRemove={rights.remove ? async (docId) => { await api.del('/fleet-documents/{id}', { id: docId, ...work }); await reload(); } : undefined} />
          <Panel title={t('edit_vehicle')} open={editing} onClose={() => setEditing(false)}><VehicleForm vehicle={v} onDone={() => setEditing(false)} /></Panel>
        </>)}
      </Loaded>
    </Page>);
}

function VehicleForm({ vehicle, first = null, onDone }: { vehicle: Vehicle | null; first?: Chosen | null; onDone: () => void }) {
  const t = useWords(words), c = useWords(common), vt = useWords(vehicleTypes), staff = useStaff(), [company, setCompany] = useState(first);
  const [v, set] = useState({ plate: vehicle?.plate ?? '', type: vehicle?.type ?? '' as Vehicle['type'], capacityKg: String(vehicle?.capacityKg ?? ''), registrationExpiresOn: vehicle?.registrationExpiresOn ?? '' });
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => {
    const body = { ...v, capacityKg: toNumber(v.capacityKg) };
    if (vehicle) {
      const changed = Object.fromEntries((['plate', 'type', 'capacityKg', 'registrationExpiresOn'] as const).filter((k) => body[k] !== vehicle[k]).map((k) => [k, body[k]]));
      await api.patch('/vehicles/{id}', changed, { id: vehicle.id, ...workOf(staff, vehicle) });
    } else await api.post('/vehicles', body, { companyId: company?.id });
    await refresh('/vehicles', '/documents', '/dashboard'); toast(t('vehicle_saved')); onDone();
  });
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      {staff && !vehicle && <CompanyField kind="carrier" value={company} onChange={setCompany} />}
      <TextField label={c('plate')} {...field('plate')} ltr />
      <SelectField label={c('kind')} {...field('type')} options={TYPES.map((x) => [x, vt(x)])} />
      <TextField label={t('capacity')} {...field('capacityKg')} ltr inputMode="numeric" />
      <TextField label={t('registration_expires')} {...field('registrationExpiresOn')} ltr type="date" />
      <Button type="submit" look="main" busy={save.busy}>{t('save_vehicle')}</Button>
    </Form>);
}
