import { store } from './store';
import type { Place } from './trip';
/** Test mode: the phone says that it stands at a stop. Only in a development build, so a real driver can never use it. */
export const fake = { allowed: __DEV__, get: () => __DEV__ ? store.get<Place>('fake') : null, set: (p: Place | null) => { if (!__DEV__) return; if (p) store.set('fake', { lat: p.lat, lng: p.lng }); else store.remove('fake'); } };
