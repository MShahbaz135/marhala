import Storage from 'expo-sqlite/kv-store';
/** Small values that survive when the app is closed or the phone switches off. Written at once, so nothing is lost. */
export const store = {
  get: <T>(key: string): T | null => { const v = Storage.getItemSync(key); return v === null ? null : JSON.parse(v) as T; },
  set: (key: string, value: unknown) => Storage.setItemSync(key, JSON.stringify(value)),
  remove: (key: string) => { Storage.removeItemSync(key); },
};
