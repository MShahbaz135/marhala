import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { api } from './api';
import { fake } from './fake';
import { PingBox } from './pings';
import { store } from './store';

const TASK = 'trip-gps';
export const pings = new PingBox(store, (orderId, list) => api.post('/driver/locations', { orderId, pings: list }));

/** The phone calls this also when the app is closed or the screen is off. Without an active trip nothing is kept. */
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  const orderId = store.get<string>('trip');
  if (error || !orderId || !data?.locations.length || fake.get()) return;
  pings.add(orderId, data.locations.map((l) => ({ ...l.coords, timestamp: l.timestamp })));
  await pings.flush();
});
export type GpsState = 'on' | 'only_open' | 'refused' | 'off';
/** Starts with the trip and stops with it. The driver sees a notice of the phone all the time it runs. */
export async function startGps(orderId: string, text: { title: string; body: string }): Promise<GpsState> {
  store.set('trip', orderId);
  if (!(await Location.hasServicesEnabledAsync())) return 'off';
  if (!(await Location.requestForegroundPermissionsAsync()).granted) return 'refused';
  const always = await Location.requestBackgroundPermissionsAsync().then((p) => p.granted, () => false);
  if (!always) return 'only_open'; // the open app sends points itself, see useHere
  if (!(await Location.hasStartedLocationUpdatesAsync(TASK))) await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.High, timeInterval: 15_000, distanceInterval: 0, deferredUpdatesInterval: 30_000, pausesUpdatesAutomatically: false, activityType: Location.ActivityType.AutomotiveNavigation, showsBackgroundLocationIndicator: true,
    foregroundService: { notificationTitle: text.title, notificationBody: text.body, killServiceOnDestroy: false },
  });
  return 'on';
}
export async function stopGps() { store.remove('trip'); if (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(TASK); }

/** Follows the phone while the app is open. */
export async function watch(onPlace: (p: { lat: number; lng: number; accuracy: number | null }) => void): Promise<() => void> {
  const saved = fake.get();
  if (saved) { onPlace({ ...saved, accuracy: 5 }); const send = () => { const orderId = store.get<string>('trip'); if (orderId) { pings.add(orderId, [{ latitude: saved.lat, longitude: saved.lng, speed: 0, heading: null, accuracy: 5, timestamp: Date.now() }]); void pings.flush(); } }; send(); const t = setInterval(send, 30_000); return () => clearInterval(t); }
  if (!(await Location.requestForegroundPermissionsAsync().catch(() => ({ granted: false }))).granted) return () => {};
  const sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 10 }, (l) => {
    onPlace({ lat: l.coords.latitude, lng: l.coords.longitude, accuracy: l.coords.accuracy });
    const orderId = store.get<string>('trip'); if (orderId) { pings.add(orderId, [{ ...l.coords, timestamp: l.timestamp }]); void pings.flush(); }
  });
  return () => sub.remove();
}
