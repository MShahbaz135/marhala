'use client';
import { useId, useRef, useState, type ReactNode } from 'react';
import { useCalm, useGet, useWords } from '@/lib/app';
import type { Answer, Params, Path } from '@/lib/api';
import { both } from '@/lib/i18n';
import { Field, type FieldProps } from './form';
import { Icon } from './icon';

const words = both({ en: { none: 'Nothing found', clear: 'Clear' }, ar: { none: 'لا توجد نتائج', clear: 'مسح' } });
type Rows<P extends Path> = Answer<P> extends { items: (infer I)[] } ? I : never;
/** Choose one record from a long list by typing. `path` must accept `search`. The keyboard works as in every list box. */
export function Combo<P extends Path>({ path, params, value, onChange, text, detail, foot, ...field }: FieldProps & { path: P; params?: Params; value: { id: string; text: string } | null; onChange: (row: Rows<P> | null) => void; text: (r: Rows<P>) => string; detail?: (r: Rows<P>) => ReactNode; foot?: ReactNode }) {
  const t = useWords(words), list = useId(), [open, setOpen] = useState(false), [typed, setTyped] = useState(''), [at, setAt] = useState(0), box = useRef<HTMLDivElement>(null), search = useCalm(typed);
  const rows = (useGet(open ? path : null, { ...params, search, limit: 30 }).data as { items: (Rows<P> & { id: string })[] } | undefined)?.items ?? null;
  const pick = (r: Rows<P> | null) => { onChange(r); setOpen(false); setTyped(''); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); setAt((n) => Math.max(0, Math.min((rows?.length ?? 1) - 1, n + (e.key === 'ArrowDown' ? 1 : -1)))); }
    else if (e.key === 'Enter' && open) { e.preventDefault(); const r = rows?.[at]; if (r) pick(r); } else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); }
  };
  return (
    <Field {...field}>{(p) => (
      <div ref={box} className="relative" onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) { setOpen(false); setTyped(''); } }}>
        <input {...p} role="combobox" aria-expanded={open} aria-controls={list} aria-autocomplete="list" aria-activedescendant={open && rows?.[at] ? `${list}-${at}` : undefined} autoComplete="off" value={open ? typed : value?.text ?? ''} placeholder={value?.text}
          onFocus={() => { setOpen(true); setAt(0); }} onClick={() => setOpen(true)} onChange={(e) => { setTyped(e.target.value); setAt(0); setOpen(true); }} onKeyDown={key}
          className="h-12 w-full min-w-0 rounded-control bg-control ps-4 pe-11 outline-offset-0 transition-colors hover:bg-control-press focus:bg-sheet aria-invalid:bg-danger-soft" />
        <Icon name="down" size={16} className="pointer-events-none absolute inset-y-0 end-4 my-auto text-ink-soft" />
        {open && <div className="fade absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-control bg-sheet shadow-glass outline-1 outline-line">
          <ul id={list} role="listbox" aria-label={field.label} className="max-h-72 overflow-y-auto p-1.5">
            {rows?.map((r, n) => <li key={r.id} id={`${list}-${n}`} role="option" aria-selected={r.id === value?.id} onPointerDown={(e) => { e.preventDefault(); pick(r); }} onPointerEnter={() => setAt(n)} className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-small px-3 py-1.5 ${n === at ? 'bg-control' : ''}`}><span>{text(r)}</span>{detail && <span className="text-small text-ink-soft">{detail(r)}</span>}</li>)}
            {rows && !rows.length && <li className="px-3 py-3 text-ink-soft">{t('none')}</li>}
          </ul>
          {foot && <div className="border-t border-line px-4 py-3">{foot}</div>}
        </div>}
      </div>)}
    </Field>);
}
