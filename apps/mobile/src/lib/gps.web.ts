/** The browser version for looking at the app while developing. No background work here. */
import { api } from './api';
import { fake } from './fake';
import { PingBox } from './pings';
import { store } from './store';
export const pings = new PingBox(store, (orderId, list) => api.post('/driver/locations', { orderId, pings: list }));
export type GpsState = 'on' | 'only_open' | 'refused' | 'off';
export async function startGps(orderId: string, _text: { title: string; body: string }): Promise<GpsState> { store.set('trip', orderId); return 'on'; }
export async function stopGps() { store.remove('trip'); }
export async function watch(onPlace: (p: { lat: number; lng: number; accuracy: number | null }) => void): Promise<() => void> {
  const saved = fake.get();
  if (saved) { onPlace({ ...saved, accuracy: 5 }); const orderId = store.get<string>('trip'); if (orderId) { pings.add(orderId, [{ latitude: saved.lat, longitude: saved.lng, speed: 0, heading: null, accuracy: 5, timestamp: Date.now() }]); void pings.flush(); } return () => {}; }
  const id = navigator.geolocation?.watchPosition((p) => onPlace({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), () => {});
  return () => { if (id !== undefined) navigator.geolocation.clearWatch(id); };
}
