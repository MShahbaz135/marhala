import { randomUUID } from 'expo-crypto';
import * as Localization from 'expo-localization';
import * as Network from 'expo-network';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, DevSettings, I18nManager, Platform } from 'react-native';
import { Answer, api, ApiError, auth, onSignedOut, Params, Path, setLanguage, urlOf } from './api';
import { forget } from './files';
import { pings, stopGps } from './gps';
import { fill, Format, Locale, makeFormat, Values, Words } from './i18n';
import { Job, Outbox } from './outbox';
import { store } from './store';

const locale: Locale = store.get<Locale>('locale') ?? (Localization.getLocales()[0]?.languageCode === 'ar' ? 'ar' : 'en');
setLanguage(locale);
/** Right to left is a setting of the whole app and needs a restart, so it is set before anything is drawn. */
export const needsRestart = Platform.OS !== 'web' && I18nManager.isRTL !== (locale === 'ar');
if (Platform.OS === 'web') { document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr'; document.documentElement.lang = locale; } else { I18nManager.allowRTL(true); I18nManager.forceRTL(locale === 'ar'); }
export function changeLanguage(l: Locale) { store.set('locale', l); if (Platform.OS === 'web') { location.reload(); return; } I18nManager.forceRTL(l === 'ar'); restart(); }
export function restart() { if (__DEV__) DevSettings.reload(); else void import('expo').then((e) => (e as unknown as { reloadAppAsync: () => Promise<void> }).reloadAppAsync()); }
export const app = { locale, rtl: locale === 'ar', f: makeFormat(locale) as Format };
export const words = <K extends string>(w: Words<K>) => (key: K, values?: Values) => fill(w[locale][key], locale, values);
export const nameOf = (x: { nameEn: string; nameAr: string } | null | undefined) => x ? (locale === 'ar' ? x.nameAr : x.nameEn) || x.nameEn : '–';

// ----- everything the driver does goes through here -----
type J<D extends Job['do']> = Extract<Job, { do: D }>;
export const outbox = new Outbox(store, {
  upload: async (uri) => { const id = await api.upload(uri); forget(uri); return id; },
  scans: async (orderId, jobs) => (await api.post('/driver/orders/{id}/scans', { scans: jobs.map((j) => ({ clientKey: j.key, code: j.code, stage: j.stage, reasonCode: j.reasonCode, note: j.note, photoId: j.photo?.id, method: j.method, ...j.place, scannedAt: j.at })) }, { id: orderId })).results,
  complete: (j: J<'complete'>) => api.post('/driver/stops/{id}/complete', { photoIds: j.photos.map((p) => p.id!), signatureId: j.signature?.id, receivedBy: j.receivedBy, ...j.place, completedAt: j.at }, { id: j.stopId }),
  fail: (j: J<'fail'>) => api.post('/driver/stops/{id}/fail', { clientKey: j.key, reasonCode: j.reasonCode, note: j.note, photoId: j.photo?.id, ...j.place, occurredAt: j.at }, { id: j.stopId }),
}, randomUUID);
export const useOutbox = () => useSyncExternalStore(outbox.subscribe, () => outbox.view, () => outbox.view);

// ----- the signed-in person -----
export type Me = Answer<'/auth/me'>;
type Session = { me: Me | null; ready: boolean; online: boolean; reload: () => Promise<void>; signOut: () => Promise<void> };
const Context = createContext<Session>(null!);
export const useSession = () => use(Context);
export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(() => store.get<Me>('me')), [ready, setReady] = useState(!auth.signedIn() || !!store.get('me')), [online, setOnline] = useState(true);
  const leave = useCallback(async () => { await stopGps(); outbox.clear(); for (const k of ['me', 'trip', 'pings', 'last-ping', 'cache']) store.remove(k); cache.clear(); setMe(null); }, []);
  const reload = useCallback(async () => {
    if (!auth.signedIn()) { setMe(null); setReady(true); return; }
    try { const x = await api.get('/auth/me'); store.set('me', x); setMe(x); } catch (e) { if ((e as ApiError).status === 401) await leave(); } finally { setReady(true); }
  }, [leave]);
  useEffect(() => {
    onSignedOut(() => { void leave(); }); void reload(); // eslint-disable-line react-hooks/set-state-in-effect
    const send = () => { void outbox.flush(); void pings.flush(); };
    void Network.getNetworkStateAsync().then((s) => setOnline(s.isInternetReachable !== false && s.isConnected !== false), () => {});
    const net = Network.addNetworkStateListener((s) => { const on = s.isInternetReachable !== false && s.isConnected !== false; setOnline(on); if (on) send(); });
    const front = AppState.addEventListener('change', (s) => { if (s === 'active') send(); }), timer = setInterval(send, 20_000);
    return () => { net.remove(); front.remove(); clearInterval(timer); };
  }, [reload, leave]);
  const value = useMemo<Session>(() => ({ me, ready, online, reload, signOut: async () => { await auth.logout(); await leave(); } }), [me, ready, online, reload, leave]);
  return <Context value={value}>{children}</Context>;
}

// ----- reading: the last answer is kept on the phone and shown at once, also without a connection -----
const cache = new Map<string, unknown>(Object.entries(store.get<Record<string, unknown>>('cache') ?? {}));
const KEEP = ['/driver/trip', '/exception-reasons', '/support'];
export function useLoad<P extends Path>(path: P | null, params?: Params, every?: number) {
  const url = path && urlOf(path, params), [, draw] = useState(0), [error, setError] = useState<ApiError | null>(null), [busy, setBusy] = useState(false), alive = useRef(true);
  const reload = useCallback(async () => {
    if (!url) return; setBusy(true);
    try { cache.set(url, await api.get(url as P)); if (KEEP.some((k) => url.startsWith(k))) store.set('cache', Object.fromEntries([...cache].filter(([k]) => KEEP.some((x) => k.startsWith(x))))); if (alive.current) { setError(null); draw((n) => n + 1); } } catch (e) { if (alive.current) setError(e as ApiError); } finally { if (alive.current) setBusy(false); }
  }, [url]);
  useEffect(() => { alive.current = true; void reload(); const t = every ? setInterval(reload, every) : undefined, front = AppState.addEventListener('change', (s) => { if (s === 'active') void reload(); }); return () => { alive.current = false; clearInterval(t); front.remove(); }; }, [reload, every]); // eslint-disable-line react-hooks/set-state-in-effect
  return { data: (url ? cache.get(url) : undefined) as Answer<P> | undefined, error, busy, reload };
}
export function useAction<A extends unknown[], R>(run: (...a: A) => Promise<R>) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), working = useRef(false);
  return { busy, error, setError, go: async (...a: A): Promise<R | undefined> => { if (working.current) return undefined; working.current = true; setBusy(true); setError(null); try { return await run(...a); } catch (e) { const x = e as ApiError; setError(Array.isArray(x.details) ? (x.details as { problem: string }[]).map((d) => d.problem).join('\n') : x.message); return undefined; } finally { working.current = false; setBusy(false); } } };
}
