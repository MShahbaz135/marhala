'use client';
import { useSearchParams } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import useSWR, { mutate, SWRConfig, type SWRConfiguration } from 'swr';
import useSWRInfinite from 'swr/infinite';
import { API, api, Answer, ApiError, Item, Params, Path, setLanguage, urlOf } from './api';
import { fill, Format, Locale, makeFormat, Values, Words } from './i18n';

type App = { locale: Locale; dir: 'ltr' | 'rtl'; f: Format; base: string };
const Context = createContext<App | null>(null);
export function AppProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  setLanguage(locale);
  const value = useMemo<App>(() => ({ locale, dir: locale === 'ar' ? 'rtl' : 'ltr', f: makeFormat(locale), base: `/${locale}` }), [locale]);
  return <Context value={value}>{children}</Context>;
}
export const useApp = () => useContext(Context)!;
/** The texts of one feature in the language of the page. */
export function useWords<K extends string>(words: Words<K>) {
  const { locale } = useApp();
  return useMemo(() => (key: K, values?: Values) => fill(words[locale][key], locale, values), [words, locale]);
}
/** Names exist in English and Arabic. Shows the right one. */
export function useName() { const { locale } = useApp(); return (x: { nameEn: string; nameAr: string } | null | undefined) => x ? (locale === 'ar' ? x.nameAr : x.nameEn) || x.nameEn : '–'; }

// ----- reading -----
const kept = (key: string) => (SWRConfig.defaultValue.cache.get(key) as { data?: unknown } | undefined)?.data !== undefined;
/** Loads something and keeps it fresh. `null` as path waits. */
export function useGet<P extends Path>(path: P | null, params?: Params, options?: SWRConfiguration) {
  const key = path && urlOf(path, params), swr = useSWR<Answer<P>, ApiError>(key, () => api.get(path!, params), { shouldRetryOnError: false, keepPreviousData: true, ...options });
  // The previous answer stays on the screen while the next one loads, but never when the next one fails: it belongs to another question.
  return swr.error && (key === null || !kept(key)) ? { ...swr, data: undefined } : swr;
}
/** A list that grows with "Show more". */
export function useList<P extends Path>(path: P | null, params: Params = {}, pageSize = 25) {
  type Page = { items: Item<P>[]; nextCursor: string | null };
  const swr = useSWRInfinite<Page, ApiError>(
    (n: number, before: Page | null) => !path || (before && !before.nextCursor) ? null : urlOf(path, { ...params, limit: pageSize, cursor: n ? before!.nextCursor : undefined }),
    (url: string) => api.get(url as P) as Promise<Page>, { shouldRetryOnError: false, revalidateAll: true, keepPreviousData: true });
  const old = swr.error && !kept(`$inf$${path && urlOf(path, { ...params, limit: pageSize })}`), pages = old ? undefined : swr.data, last = pages?.at(-1);
  return { items: pages?.flatMap((p) => p.items), error: swr.error, more: !!last?.nextCursor, loadingMore: swr.isValidating && !!swr.data && swr.data.length < swr.size, loadMore: () => { void swr.setSize((n) => n + 1); }, reload: () => swr.mutate() };
}
const lists = new Map<string, string>();
/** The address of a list as it was last seen, for the back arrow of a record: page, filter and search stay. */
export const listAt = (path: string) => path + (lists.get(path) ?? '');
/** What a list with page numbers shows now: `filter`, `search` and `page`. They live in the address, so Back and a reload show the same rows. */
export function useListAddress() {
  const address = useSearchParams(), query = address.size ? `?${address}` : '', search = address.get('q') ?? '', filter = address.get('filter') ?? '', page = Math.max(1, Math.floor(Number(address.get('page')) || 1));
  const [q, setQ] = useState(search), typed = useCalm(q), known = useRef(search);
  const go = (change: Partial<Record<'q' | 'filter' | 'page', string>>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(change)) if (v) next.set(k, v); else next.delete(k);
    window.history.replaceState(null, '', next.size ? `?${next}` : window.location.pathname);
  };
  useEffect(() => { if (typed !== known.current) { known.current = typed; go({ q: typed, page: '' }); } }, [typed]);
  useEffect(() => { lists.set(window.location.pathname, query); }, [query]);
  // A press on the menu empties the address, and then the search box too.
  useEffect(() => { if (search !== known.current) { known.current = search; setQ(search); } }, [search]);
  return { page, filter, search, q, setQ, setFilter: (v: string) => go({ filter: v, page: '' }), setPage: (n: number) => go({ page: n > 1 ? String(n) : '' }) };
}
type Numbered = { [P in Path]: Answer<P> extends { items: unknown[]; total: number } ? P : never }[Path];
/** A list with page numbers, for `Table`. The old rows stay until the new page is there. */
export function usePages<P extends Numbered>(path: P, params: Params, page: number, onPage: (n: number) => void, pageSize = 10) {
  const swr = useGet(path, { ...params, page, limit: pageSize }), data = swr.data as { items: Item<P>[]; total: number } | undefined, pages = data && Math.max(1, Math.ceil(data.total / pageSize));
  const gone = !swr.isLoading && !!pages && page > pages; // the last rows of this page are gone, or somebody typed a high number
  useEffect(() => { if (gone) onPage(pages); }, [gone]);
  return { items: gone ? undefined : data?.items, error: swr.error, reload: () => { void swr.mutate(); }, busy: swr.isLoading, pager: data && pages && !gone ? { page, pages, pageSize, total: data.total, onPage } : undefined };
}
/** After a change: load every open list and page again that starts with one of these paths. */
export const refresh = (...starts: string[]) => {
  // mutate with a filter leaves out the `$inf$` keys of endless lists, so the keys are read here
  const keys = [...(SWRConfig.defaultValue.cache as Map<string, unknown>).keys()];
  return Promise.all(keys.filter((key) => starts.some((s) => key.replace('$inf$', '').startsWith(s))).map((key) => mutate(key)));
};
/** Runs one change at a time, and keeps its problem for the form. */
export function useAction<A extends unknown[], R>(run: (...a: A) => Promise<R>) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<ApiError | null>(null), working = useRef(false);
  const go = async (...a: A): Promise<R | undefined> => {
    if (working.current) return undefined;
    working.current = true; setBusy(true); setError(null);
    try { return await run(...a); } catch (e) { setError(e instanceof ApiError ? e : new ApiError(500, 'internal', String((e as Error).message))); return undefined; } finally { working.current = false; setBusy(false); }
  };
  return { go, busy, error, clear: () => setError(null) };
}

// ----- the signed-in person -----
export type Me = Answer<'/auth/me'>;
export type Group = 'staff' | 'shipper' | 'carrier' | 'driver';
export const useMe = () => useGet('/auth/me', undefined, { revalidateOnFocus: false });
export const groupOf = (me: Me): Group => me.role === 'driver' ? 'driver' : me.role.split('_')[0] as Group;
export const isAdmin = (me: Me) => me.role.endsWith('_admin');
export type Right = Me['permissions'][number];
/** Something that only our own team does. */
export const can = (me: Me, ...anyOf: Right[]) => anyOf.some((p) => me.permissions.includes(p));
/** Something that customers do too. They have their own rules, so only staff need one of these rights. */
export const may = (me: Me, ...anyOf: Right[]) => groupOf(me) !== 'staff' || can(me, ...anyOf);
/** Add, change and take away in one part of the platform. */
export function useRights(module: 'fleet' | 'places' | 'products' | 'companies' | 'users') {
  const me = useMe().data;
  return { write: !!me && may(me, `${module}:write`), remove: !!me && may(me, `${module}:delete`) };
}

/** The time now, once a second (or slower), for "12 min ago". */
export function useNow(every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}
/** Waits until the person stops typing. */
export function useCalm<T>(value: T, ms = 250) { const [v, set] = useState(value); useEffect(() => { const t = setTimeout(() => set(value), ms); return () => clearTimeout(t); }, [value, ms]); return v; }
export { API };
