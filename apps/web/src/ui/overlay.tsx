'use client';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ApiError } from '@/lib/api';
import { useAction, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Button, IconButton } from './basic';
import { AreaField, Form } from './form';
import { Icon } from './icon';

const words = both({ en: { close: 'Close', cancel: 'Go back' }, ar: { close: 'إغلاق', cancel: 'رجوع' } });

/** A panel from the end side, a bottom sheet on a phone. For adding and changing one thing without leaving the list. `wide` is for a map. */
export function Panel({ title, open, onClose, children, wide }: { title: ReactNode; open: boolean; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), t = useWords(words);
  useEffect(() => { const d = ref.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} aria-label={typeof title === 'string' ? title : undefined} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-transparent backdrop:bg-ink/30 backdrop:fade">
      {open && <div className="flex h-full items-end justify-end tab:items-stretch tab:p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-card bg-sheet shadow-glass max-tab:rise tab:slide-in tab:max-h-none tab:rounded-card ${wide ? 'tab:w-160' : 'tab:w-lg'}`}>
          <header className="flex items-center justify-between gap-3 px-6 pt-4 pb-2"><h2 className="text-heading font-medium">{title}</h2><IconButton icon="close" label={t('close')} onClick={onClose} /></header>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-2 pb-6">{children}</div>
        </div>
      </div>}
    </dialog>);
}
/** A question before something that cannot be undone. With `reason`, the person must write why. */
export function Confirm({ title, children, open, onClose, action, danger, reason, onConfirm }: { title: string; children?: ReactNode; open: boolean; onClose: () => void; action: string; danger?: boolean; reason?: string; onConfirm: (reason: string) => Promise<unknown> }) {
  const t = useWords(words), [text, setText] = useState(''), run = useAction(async () => { await onConfirm(text.trim()); setText(''); onClose(); });
  return (
    <Panel title={title} open={open} onClose={onClose}>
      <Form error={run.error} onSubmit={() => { void run.go(); }}>
        {children && <div className="text-ink-soft">{children}</div>}
        {reason && <AreaField label={reason} name="reason" value={text} onChange={(e) => setText(e.target.value)} autoFocus />}
        <div className="flex flex-wrap justify-end gap-2 pt-2"><Button look="plain" onClick={onClose}>{t('cancel')}</Button><Button type="submit" look={danger ? 'danger' : 'main'} busy={run.busy} disabled={!!reason && text.trim().length < 5}>{action}</Button></div>
      </Form>
    </Panel>);
}
// ----- toasts: a short word about what just happened -----
type Toast = { id: number; text: string; bad?: boolean };
let toasts: Toast[] = [];
const listeners = new Set<() => void>(), tell = () => listeners.forEach((l) => l());
/** `toast('Place saved')`, or `toast(error)`. */
export function toast(what: string | ApiError) {
  const id = Date.now() + Math.random();
  toasts = [...toasts.slice(-2), { id, text: typeof what === 'string' ? what : what.message, bad: typeof what !== 'string' }]; tell();
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== id); tell(); }, 4500);
}
const none: Toast[] = [];
export function Toasts() {
  const list = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => toasts, () => none);
  return <div role="status" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 grid justify-items-center gap-2 px-4">{list.map((x) => <p key={x.id} className={`rise flex items-center gap-2.5 rounded-pill px-5 py-3 shadow-glass ${x.bad ? 'bg-danger text-on-accent' : 'bg-ink text-on-ink'}`}><Icon name={x.bad ? 'warning' : 'check'} />{x.text}</p>)}</div>;
}
