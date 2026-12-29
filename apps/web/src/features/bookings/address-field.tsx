'use client';
import { useId, useRef, useState } from 'react';
import type { Item } from '@/lib/api';
import { useApp, useCalm, useGet, useName, useWords } from '@/lib/app';
import { Button, Field, type FieldProps, Form, Icon, type IconName, Panel, TextField } from '@/ui';
import { useWork } from '@/ui-parts/for-company';
import { PickMap } from '../places/pick-map';
import { type Address, type City, cityIn, endWithCity, type Point, pointText, readPoint, retype, whereIs } from './address';
import { words } from './words';

export type Used = Item<'/bookings/addresses'>;
type Row = { key: string; icon: IconName; text: string; note?: string; pick: () => void };
/** Any address. It suggests the addresses that were used in earlier bookings and finishes the name of a city. `onMap` opens the map. */
export function AddressField({ value, cities, onChange, onUsed, onMap, ...field }: FieldProps & { value: Address; cities: City[]; onChange: (a: Address) => void; onUsed: (u: Used) => void; onMap: (a: Address) => void }) {
  const t = useWords(words), name = useName(), { locale } = useApp(), work = useWork(), list = useId(), box = useRef<HTMLDivElement>(null), [open, setOpen] = useState(false), [at, setAt] = useState(-1);
  const typed = value.text.trim(), search = useCalm(typed), asks = open && search.length >= 2, found = useGet(asks ? '/bookings/addresses' : null, { ...work, search }).data?.items;
  const used = asks && typed.length >= 2 ? (found ?? []).filter((u) => u.address !== typed) : [], close = () => { setOpen(false); setAt(-1); };
  const rows: Row[] = [
    ...used.map((u) => ({ key: `u${u.address}`, icon: 'waiting' as const, text: u.address, note: t('used_before'), pick: () => { onUsed(u); } })),
    ...(open ? endWithCity(value.text, cities) : []).filter((x) => x.text !== value.text).map((x) => ({ key: `c${x.city.id}`, icon: 'place' as const, text: x.text, note: t('city'), pick: () => { const next = { text: x.text, at: null, set: '' }; onChange(next); onMap(next); } })),
    { key: 'map', icon: 'map', text: t('on_map'), pick: () => onMap(value) },
  ];
  const pick = (r: Row) => { r.pick(); close(); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); setAt((n) => Math.max(-1, Math.min(rows.length - 1, n + (e.key === 'ArrowDown' ? 1 : -1)))); }
    else if (e.key === 'Enter' && open) { e.preventDefault(); const r = rows[at]; if (r) pick(r); else close(); } else if (e.key === 'Escape' && open) { e.stopPropagation(); close(); }
  };
  const state = value.at ? <span className="flex items-start gap-1.5 text-ink-soft"><Icon name="check" size={16} className="mt-0.5 text-success" />{whereIs(value.at, cities, locale === 'ar')}</span>
    : typed && !open ? <button type="button" onClick={() => onMap(value)} className="-my-1 flex min-h-11 items-center gap-1.5 rounded-small font-medium text-accent underline-offset-4 hover:underline"><Icon name="place" size={16} />{t('point_missing')}</button> : undefined;
  return (
    <Field {...field} hint={state}>{(p) => (
      <div ref={box} className="relative" onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) close(); }}>
        {/* The field and its button stand side by side: an English address in the Arabic page would run under a button that lies on the field. */}
        <div className="flex h-12 items-center rounded-control bg-control pe-0.5 transition-colors hover:bg-control-press has-[input:focus]:bg-sheet has-[input:focus]:outline-3 has-[input:focus]:outline-accent has-[input[aria-invalid]]:bg-danger-soft">
        <input {...p} role="combobox" aria-expanded={open} aria-controls={list} aria-autocomplete="list" aria-activedescendant={open && rows[at] ? `${list}-${at}` : undefined} autoComplete="off" dir="auto" maxLength={300} placeholder={t('address_example')} value={value.text}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={(e) => { onChange(retype(value, e.target.value)); setAt(-1); setOpen(true); }} onKeyDown={key}
          className="h-full min-w-0 flex-1 rounded-control bg-transparent px-4 text-start text-ellipsis outline-none" />
        <button type="button" aria-label={`${field.label}: ${t('on_map')}`} title={t('on_map')} onClick={() => { close(); onMap(value); }} className={`grid size-11 shrink-0 place-items-center rounded-control transition-colors hover:text-accent ${value.at ? 'text-accent' : 'text-ink-soft'}`}><Icon name="map" /></button>
        </div>
        {open && <ul id={list} role="listbox" aria-label={field.label} className="fade absolute inset-x-0 top-full z-30 mt-1.5 max-h-80 overflow-y-auto rounded-control bg-sheet p-1.5 shadow-glass outline-1 outline-line">
          {rows.map((r, n) => (
            <li key={r.key} id={`${list}-${n}`} role="option" aria-selected={n === at} onPointerDown={(e) => { e.preventDefault(); pick(r); }} onPointerEnter={() => setAt(n)} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-small px-3 py-2 ${n === at ? 'bg-control' : ''}`}>
              <Icon name={r.icon} className="text-ink-soft" /><span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3"><bdi className="min-w-0 wrap-anywhere">{r.text}</bdi>{r.note && <span className="text-small whitespace-nowrap text-ink-soft">{r.note}</span>}</span>
            </li>))}
        </ul>}
      </div>)}
    </Field>);
}

/** The map for one address. It stands outside the booking form, because it is a small form of its own. */
export function AddressMap({ title, start, cities, onClose, onSave }: { title: string; start: Address | null; cities: City[]; onClose: () => void; onSave: (a: Address) => void }) {
  const t = useWords(words);
  return <Panel wide title={title} open={!!start} onClose={onClose}>{start && <OneAddress start={start} cities={cities} onSave={(a) => { onSave(a); onClose(); }} />}</Panel>;
}
const MIDDLE = { lat: 24.2, lng: 45.1 };
function OneAddress({ start, cities, onSave }: { start: Address; cities: City[]; onSave: (a: Address) => void }) {
  const t = useWords(words), { locale } = useApp(), name = useName(), city = cityIn(start.text, cities);
  const [text, setText] = useState(start.text), [at, setAt] = useState<Point>(start.at ?? (city ? { lat: city.lat, lng: city.lng } : MIDDLE)), [chosen, setChosen] = useState(!!start.at), [typed, setTyped] = useState<string | null>(null);
  const move = (p: Point) => { setAt(p); setChosen(true); }, where = whereIs(at, cities, locale === 'ar');
  const save = () => { if (!chosen) return; const own = text.trim(); onSave(own ? { text: own, at, set: own } : { text: `${where}${locale === 'ar' ? '،' : ','} ${pointText(at).replace(',', '')}`, at, set: '' }); };
  return (
    <Form onSubmit={save} className="grid gap-4">
      <TextField label={t('address')} dir="auto" placeholder={t('address_example')} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
      <PickMap lat={at.lat} lng={at.lng} view={start.at ? 24 : city ? 60 : 1050} onMove={(lat, lng) => move({ lat, lng })} />
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <TextField label={t('point')} hint={t('point_hint')} className="flex-1 basis-72" ltr value={typed ?? (chosen ? pointText(at) : '')} placeholder="24.5700, 46.8600" onBlur={() => setTyped(null)} onChange={(e) => { setTyped(e.target.value); const p = readPoint(e.target.value); if (p) move(p); }} />
      </div>
      <p aria-live="polite" className={`flex items-start gap-2 ${chosen ? '' : 'text-ink-soft'}`}><Icon name={chosen ? 'check' : 'info'} className={chosen ? 'text-success' : ''} />{chosen ? where : city ? t('move_from', { city: name(city) }) : t('move_pin')}</p>
      <Button type="submit" look="main" disabled={!chosen}>{t('use_point')}</Button>
    </Form>);
}
