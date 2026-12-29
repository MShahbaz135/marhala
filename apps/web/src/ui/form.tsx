'use client';
import { createContext, useContext, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api';
import { useApp, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Button } from './basic';
import { Icon } from './icon';

const words = both({
  en: { choose: 'Choose', add_file: 'Choose a file', uploading: 'Sending the file', replace: 'Choose another file', optional: 'not required', file_rule: 'JPEG, PNG, WebP or PDF, up to 10 MB', check: 'Check the marked fields.', show: 'Show password' },
  ar: { choose: 'اختر', add_file: 'اختر ملفا', uploading: 'جار إرسال الملف', replace: 'اختر ملفا آخر', optional: 'اختياري', file_rule: 'JPEG أو PNG أو WebP أو PDF حتى 10 ميجابايت', check: 'راجع الحقول المحددة.', show: 'أظهر كلمة المرور' },
});
const Problems = createContext<ApiError | null>(null);

/** A form that shows the server's problem next to the right field. `Field name` must be the field name of the API, such as `stops.0.locationId`. */
export function Form({ error, onSubmit, children, className = 'grid gap-5' }: { error?: ApiError | null; onSubmit: () => void; children: ReactNode; className?: string }) {
  const t = useWords(words);
  return (
    <Problems value={error ?? null}>
      <form noValidate className={className} onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
        {children}
        {error && <p role="alert" className="flex items-start gap-2 text-danger"><Icon name="warning" className="mt-0.5" /><span>{error.problems.length ? t('check') : error.message}</span></p>}
      </form>
    </Problems>);
}
export type FieldProps = { label: string; name?: string; hint?: ReactNode; optional?: boolean; hideLabel?: boolean; className?: string };
/** Label, control, hint and problem, connected for screen readers. */
export function Field({ label, name, hint, optional, hideLabel, className = '', children }: FieldProps & { children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode }) {
  const id = useId(), t = useWords(words), problem = useContext(Problems)?.of(name ?? '');
  const about = [problem && `${id}-p`, hint && `${id}-h`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`grid min-w-0 grid-cols-1 content-start gap-1.5 ${className}`}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'text-small text-ink-soft'}>{label}{optional && <span className="text-ink-faint"> ({t('optional')})</span>}</label>
      {children({ id, 'aria-describedby': about, 'aria-invalid': problem ? true : undefined })}
      {problem && <p id={`${id}-p`} data-problem className="text-small text-danger">{problem}</p>}
      {hint && <p id={`${id}-h`} className="text-small text-ink-faint">{hint}</p>}
    </div>);
}
/** A problem that belongs to a whole part and not to one field, such as `items`. */
export function PartProblem({ name }: { name: string }) { const problem = useContext(Problems)?.of(name); return problem ? <p role="alert" data-problem className="flex items-start gap-2 text-danger"><Icon name="warning" className="mt-0.5" />{problem}</p> : null; }
const box = 'w-full min-w-0 rounded-control bg-control px-4 text-body text-ink outline-offset-0 transition-colors hover:bg-control-press focus:bg-sheet aria-invalid:bg-danger-soft disabled:opacity-60';
type Control<T extends 'input' | 'select' | 'textarea'> = FieldProps & Omit<ComponentProps<T>, 'name'>;
/** `ltr` is for phones, codes, emails and numbers. */
export function TextField({ label, name, hint, optional, hideLabel, className, ltr, unit, ...rest }: Control<'input'> & { ltr?: boolean; unit?: string }) {
  return <Field {...{ label, name, hint, optional, hideLabel, className }}>{(p) => <span className="relative block"><input {...p} dir={ltr ? 'ltr' : undefined} {...rest} className={`${box} h-12 ${unit ? 'pe-16' : ''} ${ltr ? 'rtl:text-end' : ''}`} />{unit && <span className="pointer-events-none absolute inset-y-0 end-4 flex items-center text-ink-faint">{unit}</span>}</span>}</Field>;
}
/** A password with a button that shows what was typed. */
export function PasswordField({ label, name, hint, optional, hideLabel, className, ...rest }: Control<'input'>) {
  const t = useWords(words), [shown, setShown] = useState(false);
  return (
    <Field {...{ label, name, hint, optional, hideLabel, className }}>{(p) => (
      <span className="relative block">
        <input {...p} dir="ltr" {...rest} type={shown ? 'text' : 'password'} className={`${box} h-12 pe-13 rtl:ps-13 rtl:pe-4 rtl:text-end`} />
        <button type="button" aria-label={t('show')} title={t('show')} aria-pressed={shown} onClick={() => setShown(!shown)} className={`absolute end-0.5 top-0.5 grid size-11 place-items-center rounded-control transition-colors hover:text-ink ${shown ? 'text-accent' : 'text-ink-soft'}`}><Icon name="eye" /></button>
      </span>)}</Field>);
}
/** A code from a message: one box for each digit. It is a single input, so pasting and the phone's own suggestion work. Arabic digits are accepted. */
export function CodeField({ label, name, hint, className, value, onChange, digits = 6, ...rest }: Omit<Control<'input'>, 'value' | 'onChange' | 'optional' | 'hideLabel'> & { value: string; onChange: (code: string) => void; digits?: number }) {
  const at = Math.min(value.length, digits - 1);
  return (
    <Field {...{ label, name, hint, className }}>{(p) => (
      <span dir="ltr" className="group relative flex gap-2">
        {Array.from({ length: digits }, (_, n) => <span key={n} aria-hidden className={`grid h-14 min-w-0 flex-1 place-items-center rounded-control bg-control text-heading font-medium transition-colors group-has-aria-invalid:bg-danger-soft ${n === at ? 'group-focus-within:bg-sheet group-focus-within:outline-3 group-focus-within:outline-accent' : ''}`}>{value[n]}</span>)}
        <input {...p} inputMode="numeric" autoComplete="one-time-code" maxLength={digits} {...rest} value={value} onChange={(e) => onChange(e.target.value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/\D/g, '').slice(0, digits))} className="absolute inset-0 size-full cursor-text opacity-0" />
      </span>)}</Field>);
}
export function AreaField({ label, name, hint, optional, hideLabel, className, ...rest }: Control<'textarea'>) {
  return <Field {...{ label, name, hint, optional, hideLabel, className }}>{(p) => <textarea rows={3} {...p} {...rest} className={`${box} py-3`} />}</Field>;
}
/** `options` as `[value, text]`. The empty choice is shown when nothing is chosen yet. */
export function SelectField({ label, name, hint, optional, hideLabel, className, options, empty, ...rest }: Control<'select'> & { options: readonly (readonly [string | number, string])[]; empty?: string }) {
  const t = useWords(words);
  return <Field {...{ label, name, hint, optional, hideLabel, className }}>{(p) => (
    <span className="relative block">
      <select {...p} {...rest} className={`${box} h-12 appearance-none pe-11`}>{(empty !== undefined || rest.value === '' || rest.value === undefined) && <option value="">{empty ?? t('choose')}</option>}{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select>
      <Icon name="down" size={16} className="pointer-events-none absolute inset-y-0 end-4 my-auto text-ink-soft" />
    </span>)}</Field>;
}
/** One choice out of a few words that are all in sight. The chosen one is an ink pill. */
export function Pills<T extends string>({ label, name, hideLabel, value, options, onChange }: { label: string; name: string; hideLabel?: boolean; value: T | ''; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  const id = useId(), problem = useContext(Problems)?.of(name);
  return (
    <fieldset className="min-w-0" aria-describedby={problem ? `${id}-p` : undefined}>
      <legend className={hideLabel ? 'sr-only' : 'mb-1.5 text-small text-ink-soft'}>{label}</legend>
      <div className="flex flex-wrap gap-2">{options.map(([v, text]) => (
        <label key={v} className={`relative grid h-11 cursor-pointer place-items-center rounded-pill px-4 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${v === value ? 'bg-ink text-on-ink' : problem ? 'bg-danger-soft' : 'bg-control hover:bg-control-press'}`}>
          <input type="radio" name={id} value={v} checked={v === value} onChange={() => onChange(v)} className="absolute inset-0 size-full cursor-pointer appearance-none rounded-pill opacity-0" />{text}
        </label>))}</div>
      {problem && <p id={`${id}-p`} data-problem className="mt-1.5 text-small text-danger">{problem}</p>}
    </fieldset>);
}
const TICK = 'peer absolute inset-0 appearance-none rounded-small border-2 border-line-strong bg-sheet checked:border-accent checked:bg-accent';
/** A tick without a visible text, for a table where the row and the column already say it. `label` is for screen readers. */
export function Tick({ label, ...rest }: { label: string } & Omit<ComponentProps<'input'>, 'type'>) {
  return <label className="grid size-11 cursor-pointer place-items-center has-disabled:cursor-not-allowed has-disabled:opacity-50"><span className="relative grid size-5.5 place-items-center"><input type="checkbox" aria-label={label} {...rest} className={TICK} /><Icon name="check" size={16} className="pointer-events-none relative text-on-accent opacity-0 peer-checked:opacity-100" /></span></label>;
}
export function Check({ label, hint, className = '', ...rest }: { label: ReactNode; hint?: ReactNode } & Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-start gap-3 py-2.5 has-disabled:cursor-not-allowed has-disabled:opacity-50 ${className}`}>
      <span className="relative mt-px grid size-5.5 shrink-0 place-items-center"><input type="checkbox" {...rest} className={TICK} /><Icon name="check" size={16} className="pointer-events-none relative text-on-accent opacity-0 peer-checked:opacity-100" /></span>
      <span className="grid"><span>{label}</span>{hint && <span className="text-small text-ink-faint">{hint}</span>}</span>
    </label>);
}
/** On or off, at once. */
export function Switch({ label, checked, onChange, disabled, hideLabel }: { label: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; hideLabel?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={hideLabel ? label : undefined} disabled={disabled} onClick={() => onChange(!checked)} className="flex min-h-11 items-center gap-3 disabled:opacity-50">
      <span className={`relative h-7 w-12 rounded-pill transition-colors ${checked ? 'bg-accent' : 'bg-line-strong'}`}><span className={`absolute top-1 size-5 rounded-pill bg-sheet transition-all duration-350 ${checked ? 'start-6' : 'start-1'}`} /></span>{!hideLabel && <span>{label}</span>}
    </button>);
}
/** A few choices side by side. The chosen one is the ink pill that slides. */
export function Tabs<T extends string>({ label, value, onChange, options, className = '' }: { label: string; value: T; onChange: (v: T) => void; options: readonly (readonly [T, ReactNode, number?])[]; className?: string }) {
  const at = useRef<HTMLDivElement>(null), [thumb, setThumb] = useState<{ x: number; w: number } | null>(null), { dir } = useApp();
  const watch = (el: HTMLDivElement | null) => {
    at.current = el; if (!el) return;
    const place = () => { const b = el.querySelector<HTMLElement>('[aria-pressed=true]'); setThumb((o) => !b ? null : o?.x === b.offsetLeft && o.w === b.offsetWidth ? o : { x: b.offsetLeft, w: b.offsetWidth }); };
    place(); const r = new ResizeObserver(place); r.observe(el); for (const b of el.querySelectorAll('button')) r.observe(b);
    return () => r.disconnect();
  };
  return (
    <div key={dir} role="group" aria-label={label} className={`no-bar relative flex max-w-full overflow-x-auto ${className}`} ref={watch} data-value={value}>
      {thumb && <span aria-hidden className="absolute inset-y-0 left-0 rounded-pill bg-ink transition-all duration-350" style={{ width: thumb.w, transform: `translateX(${thumb.x}px)` }} /> /* design-ok: measured from the left in both directions */}
      {options.map(([v, text, count]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => { onChange(v); requestAnimationFrame(() => at.current && watch(at.current)); }} className={`relative h-11 shrink-0 rounded-pill px-3.5 whitespace-nowrap transition-colors ${v === value ? 'text-on-ink' : 'text-ink hover:text-accent'}`}>{text}{count !== undefined && <>{' '}<span className="ms-0.5 opacity-80">{count}</span></>}</button>)}
    </div>);
}
export function Search({ label, value, onChange, className = '' }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  return <label className={`flex h-12 min-w-0 items-center gap-2.5 rounded-pill bg-sheet ps-4 pe-2 shadow-sheet focus-within:outline-3 focus-within:outline-accent ${className}`}><Icon name="search" className="text-ink-soft" /><input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} className="h-full min-w-0 flex-1 bg-transparent outline-none" /></label>;
}
/** Sends the file at once and gives back its ID. */
export function FileField({ label, name, hint, optional, value, onChange, imagesOnly }: FieldProps & { value: string | null; onChange: (id: string | null) => void; imagesOnly?: boolean }) {
  const t = useWords(words), input = useRef<HTMLInputElement>(null), [state, set] = useState<{ busy: boolean; name: string; error: string }>({ busy: false, name: '', error: '' });
  const pick = async (file?: File) => {
    if (!file) return;
    set({ busy: true, name: file.name, error: '' });
    try { onChange((await api.upload(file)).id); set({ busy: false, name: file.name, error: '' }); } catch (e) { onChange(null); set({ busy: false, name: '', error: (e as ApiError).message }); }
  };
  return <Field {...{ label, name, optional }} hint={state.error ? <span className="text-danger">{state.error}</span> : hint ?? t('file_rule')}>{(p) => (
    <div className="flex flex-wrap items-center gap-3">
      <input ref={input} type="file" tabIndex={-1} aria-hidden className="hidden" accept={imagesOnly ? 'image/jpeg,image/png,image/webp' : 'image/jpeg,image/png,image/webp,application/pdf'} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      <Button {...p} icon={value ? 'check' : 'upload'} busy={state.busy} onClick={() => input.current?.click()}>{state.busy ? t('uploading') : value ? t('replace') : t('add_file')}</Button>
      {state.name && !state.busy && <span className="min-w-0 truncate text-ink-soft"><bdi>{state.name}</bdi></span>}
    </div>)}</Field>;
}
