'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { API, api, ApiError, token } from '@/lib/api';
import { Trip, withNewPosition } from './geometry';

type Message = { orderId: string; number: string; position?: NonNullable<Trip['position']>; events: unknown[]; changed?: boolean };
/** Loads every trip once, then listens. A new position is shown at once; after a step or a fence event the trip is loaded again. */
export function useLive() {
  const [trips, setTrips] = useState<Trip[] | null>(null), [connected, setConnected] = useState(true), [error, setError] = useState<ApiError | null>(null);
  const known = useRef(new Set<string>());
  const put = useCallback((change: (list: Trip[]) => Trip[]) => setTrips((list) => { const next = change(list ?? []); known.current = new Set(next.map((t) => t.orderId)); return next; }), []);
  const load = useCallback(async () => { try { const { items } = await api.get('/tracking/live'); put(() => items); setError(null); } catch (e) { setError(e as ApiError); } }, [put]);
  const loadOne = useCallback(async (orderId: string) => {
    const { items } = await api.get('/tracking/live', { orderId }).catch(() => ({ items: null }));
    if (items) put((list) => !items[0] ? list.filter((t) => t.orderId !== orderId) : list.some((t) => t.orderId === orderId) ? list.map((t) => t.orderId === orderId ? items[0]! : t) : [...list, items[0]]);
  }, [put]);
  useEffect(() => {
    const socket = io(`${API}/live`, { auth: (done) => { token().then((t) => done({ token: t }), () => done({})); }, transports: ['websocket'], reconnectionDelayMax: 5000 });
    let first = true;
    socket.on('connect', () => { setConnected(true); if (!first) void load(); first = false; }); // nothing is missed after a lost connection
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => { setConnected(false); if (!socket.active) setTimeout(() => socket.connect(), 3000); });
    socket.on('trip', (m: Message) => {
      if (m.position && known.current.has(m.orderId)) put((list) => list.map((t) => t.orderId === m.orderId && (!t.position || m.position!.recordedAt > t.position.recordedAt) ? withNewPosition(t, m.position!) : t));
      if (m.changed || m.events.length || !known.current.has(m.orderId)) void loadOne(m.orderId);
    });
    void load(); // eslint-disable-line react-hooks/set-state-in-effect -- the first load
    const slow = setInterval(load, 60_000);
    return () => { clearInterval(slow); socket.close(); };
  }, [load, loadOne, put]);
  return { trips, connected, error, reload: load };
}
