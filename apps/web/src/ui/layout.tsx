'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ApiError } from '@/lib/api';
import { useApp, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Button, IconButton, Skeleton } from './basic';
import { Icon, IconName } from './icon';
import { pagesShown } from './pages';

const words = both({ en: { more: 'Show more', again: 'Try again', back: 'Back', loading: 'Loading', pages: 'Pages', before: 'Previous page', after: 'Next page', page_n: 'Page {n}', page_of: 'Page {n} of {all}', rows: '{from} to {to} of {all}' }, ar: { more: 'عرض المزيد', again: 'حاول مرة أخرى', back: 'رجوع', loading: 'جار التحميل', pages: 'الصفحات', before: 'الصفحة السابقة', after: 'الصفحة التالية', page_n: 'الصفحة {n}', page_of: 'الصفحة {n} من {all}', rows: '{from} إلى {to} من {all}' } });

/** Every page: one title, its actions at the end, and an optional way back. */
export function Page({ title, back, actions, tools, children, narrow }: { title: ReactNode; back?: string; actions?: ReactNode; tools?: ReactNode; children: ReactNode; narrow?: boolean }) {
  const t = useWords(words);
  return (
    <main className={`mx-auto grid w-full grid-cols-1 gap-5 px-4 pt-3 pb-24 tab:px-6 ${narrow ? 'max-w-3xl' : 'max-w-6xl'}`}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {back && <Link href={back} aria-label={t('back')} title={t('back')} className="-ms-1 grid size-11 place-items-center rounded-pill transition-colors hover:bg-sheet"><Icon name="back" /></Link>}
        <h1 className="min-w-0 flex-1 basis-60 text-page font-medium">{title}</h1>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {tools && <div className="flex min-w-0 flex-wrap items-end gap-3">{tools}</div>}
      {children}
    </main>);
}
/** White paper on the ground. `flush` is for rows that go to the edge. */
export function Sheet({ title, actions, children, flush, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={`min-w-0 overflow-hidden rounded-card bg-sheet shadow-sheet ${className}`}>
      {(title || actions) && <header className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-5 pt-4 tab:px-6"><h2 className="text-title font-medium">{title}</h2>{actions}</header>}
      <div className={flush ? 'pt-1' : `p-5 tab:p-6 ${title ? 'pt-3! tab:pt-3!' : ''}`}>{children}</div>
    </section>);
}
export type Column<R> = { title: string; cell: (r: R) => ReactNode; /** numbers and money stand at the end */ end?: boolean; /** hidden on a phone when it is not needed there */ wide?: boolean; /** hidden on a tablet, where a row has less room than on a phone */ roomy?: boolean; /** the main text of the row, without a label on a phone */ main?: boolean; width?: string };
type Pages = { page: number; pages: number; pageSize: number; total: number; onPage: (n: number) => void };
type List<R> = { items: R[] | undefined; error?: ApiError; more?: boolean; loadingMore?: boolean; loadMore?: () => void; reload?: () => void; /** instead of "Show more", from `usePages` */ pager?: Pages; busy?: boolean };
/** Rows on one sheet, with thin lines. On a phone each row becomes a small block. `href` or `onOpen` makes the whole row work, and the main cell is the real link. */
export function Table<R>({ list, columns, rowKey, href, onOpen, empty, label }: { list: List<R>; columns: Column<R>[]; rowKey: (r: R) => string | number; href?: (r: R) => string; onOpen?: (r: R) => void; empty: ReactNode; label: string }) {
  const t = useWords(words), opens = !!(href || onOpen);
  if (list.error && !list.items) return <Sheet><Problem error={list.error} retry={list.reload} /></Sheet>;
  if (list.items && !list.items.length) return <Sheet>{typeof empty === 'string' ? <Empty title={empty} /> : empty}</Sheet>;
  return (
    <Sheet flush>
      <div className="overflow-x-auto max-tab:overflow-visible"><table aria-label={label} aria-busy={!list.items || list.busy} className={`w-full border-collapse transition-opacity max-tab:block ${list.items && list.busy ? 'opacity-50' : ''}`}>
        <thead className="max-tab:sr-only"><tr className="text-start text-small text-ink-soft">{columns.map((c) => <th key={c.title} scope="col" style={{ width: c.width }} className={`px-3 pt-3 pb-2 font-normal first:ps-6 last:pe-6 ${c.roomy ? 'tab:max-desk:hidden' : ''} ${c.end ? 'text-end' : 'text-start'}`}>{c.title}</th>)}</tr></thead>
        <tbody className="max-tab:block">
          {!list.items && Array.from({ length: 5 }, (_, n) => <tr key={n} className="border-t border-line max-tab:block">{columns.map((c) => <td key={c.title} className={`px-3 py-4 first:ps-6 last:pe-6 ${c.wide ? 'max-tab:hidden' : 'max-tab:block'} ${c.roomy ? 'tab:max-desk:hidden' : ''}`}><Skeleton className="h-5 w-24" /></td>)}</tr>)}
          {list.items?.map((r) => (
            <tr key={rowKey(r)} className={`relative border-t border-line transition-colors first:border-t-0 tab:first:border-t max-tab:grid max-tab:gap-1 max-tab:px-5 max-tab:py-4 ${opens ? 'hover:bg-ground-soft' : ''}`}>
              {columns.map((c, n) => (
                <td key={c.title} className={`${c.roomy ? 'tab:max-desk:hidden' : ''} tab:px-3 tab:py-3.5 tab:first:ps-6 tab:last:pe-6 ${c.end ? 'tab:text-end' : ''} ${c.wide ? 'max-tab:hidden' : 'max-tab:flex max-tab:items-baseline max-tab:justify-between max-tab:gap-4'} ${c.main ? 'max-tab:text-strong' : ''}`}>
                  {!c.main && <span aria-hidden className="text-small text-ink-soft tab:hidden">{c.title}</span>}
                  {opens && (c.main || (n === 0 && !columns.some((x) => x.main))) ? href
                    ? <Link href={href(r)} className="font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-small focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-accent">{c.cell(r)}</Link>
                    : <button type="button" onClick={() => onOpen!(r)} className="text-start font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-accent">{c.cell(r)}</button> : <span className={opens ? '' : 'min-w-0'}>{c.cell(r)}</span>}
                </td>))}
            </tr>))}
        </tbody>
      </table></div>
      {list.more && <div className="border-t border-line p-3 text-center"><Button look="plain" busy={list.loadingMore} onClick={list.loadMore}>{t('more')}</Button></div>}
      {list.pager && <Pager {...list.pager} />}
    </Sheet>);
}
/** Which rows these are, and the other pages. On a phone the two arrows and "Page 2 of 5" are enough. */
function Pager({ page, pages, pageSize, total, onPage }: Pages) {
  const t = useWords(words), { f } = useApp(), go = (n: number) => { onPage(n); window.scrollTo({ top: 0 }); };
  return (
    <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-5 py-2.5 tab:px-6">
      <p aria-live="polite" className="text-small text-ink-soft">{t('rows', { from: f.number((page - 1) * pageSize + 1), to: f.number(Math.min(page * pageSize, total)), all: f.number(total) })}</p>
      {pages > 1 && <nav aria-label={t('pages')} className="flex items-center gap-1">
        <IconButton look="plain" icon="back" label={t('before')} disabled={page === 1} onClick={() => go(page - 1)} />
        <span className="px-1 text-small tab:hidden">{t('page_of', { n: f.number(page), all: f.number(pages) })}</span>
        <span className="hidden items-center gap-1 tab:flex">{pagesShown(page, pages).map((n, i) => n === null ? <span key={`gap${i}`} aria-hidden className="w-6 text-center text-ink-soft">…</span>
          : <button key={n} type="button" aria-label={t('page_n', { n: f.number(n) })} aria-current={n === page ? 'page' : undefined} onClick={() => go(n)} className={`h-11 min-w-11 rounded-pill px-2 font-medium transition-colors ${n === page ? 'bg-ink text-on-ink' : 'hover:bg-control'}`}>{f.number(n)}</button>)}</span>
        <IconButton look="plain" icon="next" label={t('after')} disabled={page === pages} onClick={() => go(page + 1)} />
      </nav>}
    </div>);
}
/** Buttons inside a row that opens something must stand above the row's own link. */
export const RowActions = ({ children }: { children: ReactNode }) => <span className="relative z-1 inline-flex flex-wrap justify-end gap-2">{children}</span>;

export function Empty({ title, children, action, icon }: { title: ReactNode; children?: ReactNode; action?: ReactNode; icon?: IconName }) {
  return <div className="grid justify-items-center gap-3 px-4 py-10 text-center">{icon && <span className="grid size-14 place-items-center rounded-pill bg-control text-ink-soft"><Icon name={icon} size={24} /></span>}<p className="max-w-md text-lead">{title}</p>{children && <div className="max-w-md text-ink-soft">{children}</div>}{action}</div>;
}
export function Problem({ error, retry }: { error: ApiError; retry?: () => void }) {
  const t = useWords(words);
  return <Empty icon="warning" title={error.message || 'Error'} action={retry && <Button onClick={retry}>{t('again')}</Button>} />;
}
/** Shows the page only when its data is there. */
export function Loaded<T>({ of, children }: { of: { data?: T; error?: ApiError; mutate?: () => unknown }; children: (data: T) => ReactNode }) {
  const t = useWords(words);
  if (of.data !== undefined) return <>{children(of.data)}</>;
  if (of.error) return <Sheet><Problem error={of.error} retry={() => { void of.mutate?.(); }} /></Sheet>;
  return <Sheet><div role="status" aria-label={t('loading')} className="grid gap-4"><Skeleton className="h-7 w-56" /><Skeleton className="h-5 w-80" /><Skeleton className="h-5 w-64" /></div></Sheet>;
}
/** Names and values. `[name, value]`; a value that is null is left out. */
export function Facts({ items, columns }: { items: ([string, ReactNode] | null | false | undefined)[]; columns?: boolean }) {
  return <dl className={`grid gap-x-8 gap-y-4 ${columns ? 'tab:grid-cols-2 desk:grid-cols-3' : ''}`}>{items.filter((x): x is [string, ReactNode] => !!x && x[1] !== null && x[1] !== undefined && x[1] !== '').map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-small text-ink-soft">{k}</dt><dd className="font-medium wrap-anywhere">{v}</dd></div>)}</dl>;
}
/** Two columns on a wide screen: the main part and a smaller one beside it. */
export const Split = ({ children, side }: { children: ReactNode; side: ReactNode }) => <div className="grid grid-cols-1 items-start gap-5 desk:grid-cols-[minmax(0,1fr)_22rem]"><div className="grid min-w-0 grid-cols-1 gap-5">{children}</div><div className="grid min-w-0 grid-cols-1 gap-5">{side}</div></div>;
