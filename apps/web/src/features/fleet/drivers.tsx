'use client';
import { useState } from 'react';
import { api, type Answer } from '@/lib/api';
import { groupOf, refresh, useAction, useApp, useCalm, useGet, useList, useMe, useWords } from '@/lib/app';
import { common } from '@/lib/words';
import { Button, Code, Empty, Facts, Form, Loaded, Page, Panel, Phone, RowActions, Search, SelectField, Sheet, Switch, Table, Tabs, Tag, TextField, toast } from '@/ui';
import { Documents } from '@/ui-parts/documents';
import { Expiry } from '@/ui-parts/expiry';
import { words } from './words';

type Driver = Answer<'/drivers/{id}'>;
const KINDS = ['driving_licence', 'id_card', 'other'] as const;

/** Only the carrier may change its fleet. Staff read it. */
export function useCarrier() { const me = useMe().data; return !!me && groupOf(me) === 'carrier'; }

function ActiveSwitch({ driver, hideLabel }: { driver: Driver; hideLabel?: boolean }) {
  const t = useWords(words);
  const change = useAction(async (isActive: boolean) => {
    try { await api.patch('/drivers/{id}', { isActive }, { id: driver.id }); } catch (e) { toast(e as never); return; }
    await refresh('/drivers', '/documents'); toast(t(isActive ? 'switched_on' : 'switched_off'));
  });
  return <Switch label={hideLabel ? t('switch_of', { name: driver.fullName }) : t('active')} hideLabel={hideLabel} checked={driver.isActive} disabled={change.busy} onChange={(on) => { void change.go(on); }} />;
}

export function Drivers() {
  const { base } = useApp(), t = useWords(words), c = useWords(common), carrier = useCarrier();
  const [q, setQ] = useState(''), [tab, setTab] = useState<'active' | 'off'>('active'), search = useCalm(q), [adding, setAdding] = useState(false);
  const list = useList('/drivers', { search, active: tab === 'active' });
  const add = carrier && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{t('add_driver')}</Button>;
  return (
    <Page title={t('drivers')} actions={add} tools={<><Search label={t('search_driver')} value={q} onChange={setQ} className="w-full tab:w-96" /><Tabs label={t('which')} value={tab} onChange={setTab} options={[['active', t('active')], ['off', t('off')]]} /></>}>
      <Table label={t('drivers')} list={list} rowKey={(d) => d.id} href={(d) => `${base}/drivers/${d.id}`}
        empty={search || tab === 'off' ? t('no_driver_found') : <Empty icon="people" title={t('no_drivers')} action={carrier && <Button icon="plus" onClick={() => setAdding(true)}>{t('add_driver')}</Button>} />}
        columns={[
          { title: c('name'), main: true, cell: (d) => <bdi>{d.fullName}</bdi> },
          { title: c('phone'), cell: (d) => <Phone number={d.phone} /> },
          { title: t('licence'), wide: true, cell: (d) => <Code>{d.licenseNumber}</Code> },
          { title: t('licence_expires'), cell: (d) => <Expiry date={d.licenseExpiresOn} /> },
          ...(carrier ? [{ title: t('active'), end: true, cell: (d: Driver) => <RowActions><ActiveSwitch driver={d} hideLabel /></RowActions> }] : []),
        ]} />
      <Panel title={t('add_driver')} open={adding} onClose={() => setAdding(false)}><DriverForm driver={null} onDone={() => setAdding(false)} /></Panel>
    </Page>);
}

export function DriverPage({ id }: { id: string }) {
  const { base } = useApp(), t = useWords(words), c = useWords(common), carrier = useCarrier(), driver = useGet('/drivers/{id}', { id }), docs = useGet('/drivers/{id}/documents', { id }), [editing, setEditing] = useState(false);
  const d = driver.data, reload = () => refresh('/drivers', '/documents');
  return (
    <Page title={d ? <bdi>{d.fullName}</bdi> : t('driver')} back={`${base}/drivers`} actions={carrier && d && <><ActiveSwitch driver={d} /><Button look="main" icon="edit" onClick={() => setEditing(true)}>{t('edit_driver')}</Button></>}>
      <Loaded of={driver}>{(d) => (
        <>
          <Sheet>{!d.isActive && <p className="mb-4"><Tag kind="warn">{t('switched_off')}</Tag></p>}<Facts columns items={[[c('phone'), <Phone key="p" number={d.phone} />], [t('national_id'), <Code key="n">{d.nationalId}</Code>], [t('licence'), <Code key="l">{d.licenseNumber}</Code>], [t('licence_expires'), <Expiry key="e" date={d.licenseExpiresOn} />]]} /></Sheet>
          <Documents items={docs.data?.items} kinds={KINDS}
            onAdd={carrier ? async (doc) => { await api.post('/drivers/{id}/documents', doc, { id }); await reload(); } : undefined}
            onRemove={carrier ? async (docId) => { await api.del('/fleet-documents/{id}', { id: docId }); await reload(); } : undefined} />
          <Panel title={t('edit_driver')} open={editing} onClose={() => setEditing(false)}><DriverForm driver={d} onDone={() => setEditing(false)} /></Panel>
        </>)}
      </Loaded>
    </Page>);
}

function DriverForm({ driver, onDone }: { driver: Driver | null; onDone: () => void }) {
  const t = useWords(words), c = useWords(common), { locale } = useApp();
  const [v, set] = useState({ fullName: driver?.fullName ?? '', phone: '', nationalId: '', licenseNumber: driver?.licenseNumber ?? '', licenseExpiresOn: driver?.licenseExpiresOn ?? '', password: '', locale: locale as 'en' | 'ar' });
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => {
    if (driver) {
      // Only what changed: an old, expired date must not stop a change of the name.
      const changed = Object.fromEntries((['fullName', 'licenseNumber', 'licenseExpiresOn'] as const).filter((k) => v[k] !== driver[k]).map((k) => [k, v[k]]));
      await api.patch('/drivers/{id}', changed, { id: driver.id });
    } else await api.post('/drivers', v);
    await refresh('/drivers', '/documents', '/dashboard'); toast(t('driver_saved')); onDone();
  });
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      <TextField label={c('name')} {...field('fullName')} />
      {!driver && <><TextField label={c('phone')} {...field('phone')} ltr type="tel" /><TextField label={t('national_id')} {...field('nationalId')} ltr inputMode="numeric" /></>}
      <TextField label={t('licence')} {...field('licenseNumber')} ltr />
      <TextField label={t('licence_expires')} {...field('licenseExpiresOn')} ltr type="date" />
      {!driver && <><TextField label={t('password')} {...field('password')} hint={t('password_hint')} ltr type="password" autoComplete="new-password" />
        <SelectField label={t('language')} {...field('locale')} options={[['en', 'English'], ['ar', 'العربية']]} /></>}
      <Button type="submit" look="main" busy={save.busy}>{t('save_driver')}</Button>
    </Form>);
}
