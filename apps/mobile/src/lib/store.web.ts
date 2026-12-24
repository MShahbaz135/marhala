/** The browser version, used only to look at the app while developing. */
export const store = {
  get: <T>(key: string): T | null => { const v = localStorage.getItem(key); return v === null ? null : JSON.parse(v) as T; },
  set: (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value)),
  remove: (key: string) => localStorage.removeItem(key),
};
