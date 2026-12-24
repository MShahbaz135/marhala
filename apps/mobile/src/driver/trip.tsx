import { useKeepAwake } from 'expo-keep-awake';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { app, outbox, useLoad, useOutbox, words } from '@/lib/app';
import type { Order } from '@/lib/api';
import { type GpsState, pings, startGps, stopGps, watch } from '@/lib/gps';
import type { NewJob } from '@/lib/outbox';
import { type Place, type Reason, type Step, nextStep, withLocal } from '@/lib/trip';
import { driverWords } from './words';
import { brand } from '@freight/brand';

export const t = words(driverWords);
/** The screen stays on during a trip. A browser may refuse this, and it does not matter there. */
const useAwake = Platform.OS === 'web' ? () => {} : useKeepAwake;
type Here = Place & { accuracy: number | null };
type Trip = { order: Order | null; waiting: Order[]; step: Step; here: Here | null; reasons: Reason[]; maxAttempts: number; gps: GpsState; loaded: boolean; doneOffline: boolean; reload: () => Promise<void>; act: (job: NewJob) => void; /** go to this stop first */ goTo: (stopId: string) => void; toast: string | null; say: (s: string) => void; replace: () => void };
const Context = createContext<Trip>(null!);
export const useTrip = () => use(Context);

/** One place that knows the trip: the server's last answer, plus the work that still waits on this phone. */
export function TripProvider({ children }: { children: ReactNode }) {
  useAwake();
  const maxAttempts = useLoad('/support').data?.maxAttempts ?? 2, { data, reload, error } = useLoad('/driver/trip', undefined, 30_000), reasons = (useLoad('/exception-reasons').data?.items ?? []) as Reason[], box = useOutbox();
  const [here, setHere] = useState<Here | null>(null), [gps, setGps] = useState<GpsState>('on'), [toast, setToast] = useState<string | null>(null), [fakeTurn, setFakeTurn] = useState(0), [chosen, goTo] = useState<string | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = useCallback((s: string) => { setToast(s); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(null), 3500); }, []);
  const server = data?.active ?? null, order = useMemo(() => server && withLocal(server, outbox.local(), reasons, maxAttempts), [server, reasons, box, maxAttempts]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = useMemo<Step>(() => order ? nextStep(order, here, chosen) : { do: 'none' }, [order, here, chosen]);

  // GPS runs exactly as long as there is an active trip.
  const active = server?.id;
  useEffect(() => { let on = true; void (async () => { if (active) { const s = await startGps(active, { title: brand.name[app.locale], body: t('in_transit') }).catch((): GpsState => 'refused'); if (on) setGps(s); } else if (data) await stopGps(); })(); return () => { on = false; }; }, [active, data]);
  useEffect(() => { let stop = () => {}, on = true; void watch((p) => { if (on) setHere(p); }).then((s) => { if (on) stop = s; else s(); }); return () => { on = false; stop(); }; }, [active, fakeTurn]);
  // After the work was sent, the server knows more than this phone (for example a new return trip).
  const count = box.waiting.length, before = useRef(count);
  useEffect(() => { if (count < before.current) void reload(); before.current = count; }, [count, reload]);

  const act = useCallback((job: NewJob) => { if (job.do !== 'scan') goTo(null); outbox.add(job); void outbox.flush(); void pings.flush(); }, []);
  const value = useMemo<Trip>(() => ({ order: order && step.do !== 'none' ? order : null, doneOffline: !!order && step.do === 'none', waiting: data?.waiting ?? [], step, here, reasons, maxAttempts, gps, loaded: !!data || !!error, reload, act, goTo, toast, say, replace: () => setFakeTurn((n) => n + 1) }), [order, data, error, step, here, reasons, maxAttempts, gps, reload, act, toast, say]);
  return <Context value={value}>{children}</Context>;
}
