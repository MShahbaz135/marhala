'use client';
import { useState } from 'react';
import { api, type Item } from '@/lib/api';
import { refresh, useAction, useCalm, useGet, useList, useName, useRights, useWords } from '@/lib/app';
import { common } from '@/lib/words';
import { Button, Confirm, Empty, Form, Page, Panel, Phone, Search, SelectField, Table, TextField, toast } from '@/ui';
import { CsvImport } from '@/ui-parts/csv-import';
import { ForCompany, useWork, WorkingFor } from '@/ui-parts/for-company';
import { toNumber } from '@/ui-parts/number';
import { PickMap } from './pick-map';
import { words } from './words';

type Place = Item<'/locations'>;
const HEADER = ['name', 'address', 'city', 'lat', 'lng', 'contactName', 'contactPhone'];
const EXAMPLE = ['Second warehouse', 'Second Industrial City', 'Riyadh', '24.5700', '46.8600', 'Sami', '0555000111'];

export function Places() { const t = useWords(words); return <ForCompany kind="shipper" title={t('title')}><PlaceList /></ForCompany>; }
function PlaceList() {
  const work = useWork(), rights = useRights('places'), t = useWords(words), c = useWords(common), name = useName(), cities = useGet('/cities').data?.items ?? [];
  const [q, setQ] = useState(''), [cityId, setCity] = useState(''), search = useCalm(q), [open, setOpen] = useState<Place | 'new' | 'import' | null>(null), [removing, setRemoving] = useState<Place | null>(null);
  const list = useList('/locations', { ...work, search, cityId });
  const add = rights.write && <Button look="main" icon="plus" onClick={() => setOpen('new')}>{t('add')}</Button>;
  return (
    <Page title={t('title')} actions={rights.write && <><Button icon="upload" onClick={() => setOpen('import')}>{t('import')}</Button>{add}</>}
      tools={<><Search label={t('search')} value={q} onChange={setQ} className="w-full tab:w-80" /><SelectField label={c('city')} hideLabel className="w-full tab:w-60" value={cityId} onChange={(e) => setCity(e.target.value)} empty={t('all_cities')} options={cities.map((x) => [x.id, name(x)])} /></>}>
      <WorkingFor kind="shipper" />
      <Table label={t('title')} list={list} rowKey={(p) => p.id} onOpen={rights.write || rights.remove ? setOpen : undefined} empty={search || cityId ? t('empty_search') : <Empty icon="place" title={t('empty')} action={rights.write && <Button icon="plus" onClick={() => setOpen('new')}>{t('add')}</Button>} />} columns={[
        { title: c('name'), main: true, cell: (p) => <bdi>{p.name}</bdi> },
        { title: c('city'), cell: (p) => name(cities.find((x) => x.id === p.cityId)) },
        { title: c('address'), wide: true, cell: (p) => <bdi className="text-ink-soft">{p.address}</bdi> },
        { title: t('contact'), cell: (p) => p.contactName || p.contactPhone ? <span>{p.contactName} <Phone number={p.contactPhone} /></span> : '–' },
      ]} />
      <Panel title={open === 'import' ? t('import') : open === 'new' ? t('add') : t('edit')} open={!!open} onClose={() => setOpen(null)}>
        {open === 'import' ? <CsvImport path="/locations/import" header={HEADER} example={EXAMPLE} file="places-example.csv" onDone={() => refresh('/locations')} />
          : open && <PlaceForm place={open === 'new' ? null : open} onSaved={() => setOpen(null)} onRemove={setRemoving} />}
      </Panel>
      <Confirm title={t('remove_title')} open={!!removing} onClose={() => setRemoving(null)} action={c('remove')} danger onConfirm={async () => { await api.del('/locations/{id}', { id: removing!.id, ...work }); await refresh('/locations'); setOpen(null); toast(t('removed')); }}>{t('remove_text')}</Confirm>
    </Page>);
}

function PlaceForm({ place, onSaved, onRemove }: { place: Place | null; onSaved: () => void; onRemove: (p: Place) => void }) {
  const work = useWork(), rights = useRights('places'), t = useWords(words), c = useWords(common), name = useName(), cities = useGet('/cities').data?.items ?? [];
  const [v, set] = useState(() => ({
    name: place?.name ?? '', address: place?.address ?? '', cityId: String(place?.cityId ?? ''), contactName: place?.contactName ?? '', contactPhone: place?.contactPhone ?? '',
    lat: String(place?.lat ?? ''), lng: String(place?.lng ?? ''), innerRadiusM: String(place?.innerRadiusM ?? ''), outerRadiusM: String(place?.outerRadiusM ?? ''),
  }));
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const chooseCity = (id: string) => { const city = cities.find((x) => String(x.id) === id); set((o) => ({ ...o, cityId: id, ...(city && { lat: String(city.lat), lng: String(city.lng) }) })); };
  const save = useAction(async () => {
    const radius = (s: string) => s.trim() ? toNumber(s) : undefined;
    const body = { name: v.name, address: v.address, cityId: Number(v.cityId), lat: toNumber(v.lat), lng: toNumber(v.lng), innerRadiusM: radius(v.innerRadiusM), outerRadiusM: radius(v.outerRadiusM), contactName: v.contactName.trim() || null, contactPhone: v.contactPhone.trim() || null };
    if (place) await api.patch('/locations/{id}', body, { id: place.id, ...work }); else await api.post('/locations', body, work);
    await refresh('/locations'); toast(t('saved')); onSaved();
  });
  const lat = toNumber(v.lat), lng = toNumber(v.lng), usable = v.lat !== '' && v.lng !== '' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) < 80;
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      <TextField label={c('name')} {...field('name')} />
      <SelectField label={c('city')} name="cityId" value={v.cityId} onChange={(e) => chooseCity(e.target.value)} options={cities.map((x) => [x.id, name(x)])} />
      <TextField label={c('address')} {...field('address')} />
      {usable && <PickMap lat={lat} lng={lng} inner={toNumber(v.innerRadiusM || '1000')} outer={toNumber(v.outerRadiusM || '2000')} onMove={(a, b) => set((o) => ({ ...o, lat: a.toFixed(6), lng: b.toFixed(6) }))} />}
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t('lat')} {...field('lat')} ltr inputMode="decimal" />
        <TextField label={t('lng')} {...field('lng')} ltr inputMode="decimal" />
        <TextField label={t('inner')} {...field('innerRadiusM')} ltr inputMode="numeric" unit={t('metres')} placeholder="1000" />
        <TextField label={t('outer')} {...field('outerRadiusM')} ltr inputMode="numeric" unit={t('metres')} placeholder="2000" />
      </div>
      {!place && <p className="-mt-3 text-small text-ink-faint">{t('radius_hint')}</p>}
      <TextField label={t('contact')} {...field('contactName')} optional />
      <TextField label={t('contact_phone')} {...field('contactPhone')} optional ltr type="tel" />
      {rights.write && <Button type="submit" look="main" busy={save.busy}>{t('save')}</Button>}
      {place && rights.remove && <Button look="danger" icon="trash" onClick={() => onRemove(place)}>{t('remove')}</Button>}
    </Form>);
}
