'use client';
import { useState } from 'react';
import { api, type Answer } from '@/lib/api';
import { groupOf, refresh, useAction, useApp, useCalm, useGet, useList, useMe, useName, useRights, useWords } from '@/lib/app';
import { common } from '@/lib/words';
import { Button, Code, Empty, Facts, Form, IconButton, Loaded, Page, Panel, Phone, RowActions, Search, SelectField, Sheet, Switch, Table, Tabs, Tag, TextField, toast } from '@/ui';
import { Documents } from '@/ui-parts/documents';
import { Expiry } from '@/ui-parts/expiry';
import { CompanyField, useCompanyInAddress, type Chosen, type Work } from '@/ui-parts/for-company';
import { words } from './words';

type Driver = Answer<'/drivers/{id}'>;
const KINDS = ['driving_licence', 'id_card', 'other'] as const;

/** Staff see the fleets of every carrier. Each change then says for which carrier it is. */
export function useStaff() { const me = useMe().data; return !!me && groupOf(me) === 'staff'; }
export const workOf = (staff: boolean, x: { companyId: string }): Work => staff ? { companyId: x.companyId } : {};
/** For staff: one carrier, or every carrier when it is empty. */
export function CarrierFilter({ chosen, set }: { chosen: Chosen | null; set: (c: Chosen | null) => void }) {
  const t = useWords(words);
  return <span className="flex w-full items-center gap-1 tab:w-80"><CompanyField kind="carrier" hideLabel className="min-w-0 flex-1" value={chosen ?? { id: '', text: t('every_carrier') }} onChange={set} />{chosen && <IconButton look="plain" icon="close" label={t('every_carrier')} onClick={() => set(null)} />}</span>;
}

function ActiveSwitch({ driver, hideLabel }: { driver: Driver; hideLabel?: boolean }) {
  const t = useWords(words), staff = useStaff();
  const change = useAction(async (isActive: boolean) => {
    try { await api.patch('/drivers/{id}', { isActive }, { id: driver.id, ...workOf(staff, driver) }); } catch (e) { toast(e as never); return; }
    await refresh('/drivers', '/documents'); toast(t(isActive ? 'switched_on' : 'switched_off'));
  });
  return <Switch label={hideLabel ? t('switch_of', { name: driver.fullName }) : t('active')} hideLabel={hideLabel} checked={driver.isActive} disabled={change.busy} onChange={(on) => { void change.go(on); }} />;
}

export function Drivers() {
  const { base } = useApp(), t = useWords(words), c = useWords(common), name = useName(), rights = useRights('fleet'), staff = useStaff(), { id: companyId, chosen, set: choose } = useCompanyInAddress('carrier');
  const [q, setQ] = useState(''), [tab, setTab] = useState<'active' | 'off'>('active'), search = useCalm(q), [adding, setAdding] = useState(false);
  const list = useList('/drivers', { search, companyId: staff ? companyId : null, active: tab === 'active' });
  const add = rights.write && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{t('add_driver')}</Button>;
  return (
    <Page title={t('drivers')} actions={add} tools={<><Search label={t('search_driver')} value={q} onChange={setQ} className="w-full tab:w-96" />{staff && <CarrierFilter chosen={chosen} set={choose} />}<Tabs label={t('which')} value={tab} onChange={setTab} options={[['active', t('active')], ['off', t('off')]]} /></>}>
      <Table label={t('drivers')} list={list} rowKey={(d) => d.id} href={(d) => `${base}/drivers/${d.id}`}
        empty={search || tab === 'off' ? t('no_driver_found') : <Empty icon="people" title={t(staff ? 'no_drivers_staff' : 'no_drivers')} action={rights.write && <Button icon="plus" onClick={() => setAdding(true)}>{t('add_driver')}</Button>} />}
        columns={[
          { title: c('name'), main: true, cell: (d) => <bdi>{d.fullName}</bdi> },
          ...(staff && !companyId ? [{ title: c('carrier'), cell: (d: Driver) => <bdi>{name(d.company)}</bdi> }] : []),
          { title: c('phone'), cell: (d) => <Phone number={d.phone} /> },
          { title: t('licence'), wide: true, cell: (d) => <Code>{d.licenseNumber}</Code> },
          { title: t('licence_expires'), cell: (d) => <Expiry date={d.licenseExpiresOn} /> },
          ...(rights.remove ? [{ title: t('active'), end: true, cell: (d: Driver) => <RowActions><ActiveSwitch driver={d} hideLabel /></RowActions> }] : []),
        ]} />
      <Panel title={t('add_driver')} open={adding} onClose={() => setAdding(false)}><DriverForm driver={null} first={chosen} onDone={() => setAdding(false)} /></Panel>
    </Page>);
}

export function DriverPage({ id }: { id: string }) {
  const { base } = useApp(), t = useWords(words), c = useWords(common), name = useName(), rights = useRights('fleet'), staff = useStaff(), driver = useGet('/drivers/{id}', { id }), docs = useGet('/drivers/{id}/documents', { id }), [editing, setEditing] = useState(false);
  const d = driver.data, work = d ? workOf(staff, d) : {}, reload = () => refresh('/drivers', '/documents');
  return (
    <Page title={d ? <bdi>{d.fullName}</bdi> : t('driver')} back={`${base}/drivers`} actions={d && <>{rights.remove && <ActiveSwitch driver={d} />}{rights.write && <Button look="main" icon="edit" onClick={() => setEditing(true)}>{t('edit_driver')}</Button>}</>}>
      <Loaded of={driver}>{(d) => (
        <>
          <Sheet>{!d.isActive && <p className="mb-4"><Tag kind="warn">{t('switched_off')}</Tag></p>}<Facts columns items={[staff && [c('carrier'), <bdi key="c">{name(d.company)}</bdi>], [c('phone'), <Phone key="p" number={d.phone} />], [t('national_id'), <Code key="n">{d.nationalId}</Code>], [t('licence'), <Code key="l">{d.licenseNumber}</Code>], [t('licence_expires'), <Expiry key="e" date={d.licenseExpiresOn} />]]} /></Sheet>
          <Documents items={docs.data?.items} kinds={KINDS}
            onAdd={rights.write ? async (doc) => { await api.post('/drivers/{id}/documents', doc, { id, ...work }); await reload(); } : undefined}
            onRemove={rights.remove ? async (docId) => { await api.del('/fleet-documents/{id}', { id: docId, ...work }); await reload(); } : undefined} />
          <Panel title={t('edit_driver')} open={editing} onClose={() => setEditing(false)}><DriverForm driver={d} onDone={() => setEditing(false)} /></Panel>
        </>)}
      </Loaded>
    </Page>);
}

function DriverForm({ driver, first = null, onDone }: { driver: Driver | null; first?: Chosen | null; onDone: () => void }) {
  const t = useWords(words), c = useWords(common), { locale } = useApp(), staff = useStaff(), [company, setCompany] = useState(first);
  const [v, set] = useState({ fullName: driver?.fullName ?? '', phone: '', nationalId: '', licenseNumber: driver?.licenseNumber ?? '', licenseExpiresOn: driver?.licenseExpiresOn ?? '', password: '', locale: locale as 'en' | 'ar' });
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => {
    if (driver) {
      // Only what changed: an old, expired date must not stop a change of the name.
      const changed = Object.fromEntries((['fullName', 'licenseNumber', 'licenseExpiresOn'] as const).filter((k) => v[k] !== driver[k]).map((k) => [k, v[k]]));
      await api.patch('/drivers/{id}', changed, { id: driver.id, ...workOf(staff, driver) });
    } else await api.post('/drivers', v, { companyId: company?.id });
    await refresh('/drivers', '/documents', '/dashboard'); toast(t('driver_saved')); onDone();
  });
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      {staff && !driver && <CompanyField kind="carrier" value={company} onChange={setCompany} />}
      <TextField label={c('name')} {...field('fullName')} />
      {!driver && <><TextField label={c('phone')} {...field('phone')} ltr type="tel" /><TextField label={t('national_id')} {...field('nationalId')} ltr inputMode="numeric" /></>}
      <TextField label={t('licence')} {...field('licenseNumber')} ltr />
      <TextField label={t('licence_expires')} {...field('licenseExpiresOn')} ltr type="date" />
      {!driver && <><TextField label={t('password')} {...field('password')} hint={t('password_hint')} ltr type="password" autoComplete="new-password" />
        <SelectField label={t('language')} {...field('locale')} options={[['en', 'English'], ['ar', 'العربية']]} /></>}
      <Button type="submit" look="main" busy={save.busy}>{t('save_driver')}</Button>
    </Form>);
}
