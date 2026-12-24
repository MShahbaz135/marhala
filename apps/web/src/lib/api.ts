import type { paths } from '@freight/api-types';

export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export type Problem = { field?: string; row?: number; problem: string };
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) { super(message); }
  /** The problem of one form field, such as `stops.0.locationId`. */
  of(field: string) { return this.problems.find((p) => p.field === field)?.problem; }
  get problems(): Problem[] { return Array.isArray(this.details) ? this.details as Problem[] : []; }
}

// ----- types that come from docs/openapi.json, so the web app cannot drift away from the API -----
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Json<R> = R extends { content: { 'application/json': infer J } } ? J : unknown;
type Op<P extends keyof paths, M extends Method> = NonNullable<paths[P][M]>;
type Ok<O> = O extends { responses: infer R } ? R extends { 200: infer A } ? Json<A> : R extends { 201: infer B } ? Json<B> : unknown : unknown;
type Strip<P> = P extends `/v1${infer R}` ? R : never;
export type Path = Strip<keyof paths & string>;
type Full<P extends Path> = `/v1${P}` & keyof paths;
export type Answer<P extends Path, M extends Method = 'get'> = Ok<Op<Full<P>, M>>;
export type Input<P extends Path, M extends Method> = Op<Full<P>, M> extends { requestBody: { content: { 'application/json': infer B } } } ? B : undefined;
export type Item<P extends Path> = Answer<P> extends { items: (infer I)[] } ? I : never;
export type Params = Record<string, string | number | boolean | null | undefined>;

/** Lives only in memory. The long-lived token is a protected cookie that this code can never read. */
let access: { token: string; until: number } | null = null;
/** Set while staff use "Login As". It is never saved, so a reload always returns to the staff account. */
let acting: string | null = null;
/** Only the fact is noted, never the token, so that the staff person can be told after a reload. */
const remember = (on: boolean) => { try { if (on) sessionStorage.setItem('acting', '1'); else sessionStorage.removeItem('acting'); } catch { /* private window */ } };
let language = 'en';
export const setLanguage = (l: string) => { language = l; };

async function raw<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  let res: Response;
  const form = body instanceof FormData;
  try {
    res = await fetch(`${API}/v1${path}`, { method, credentials: 'include', headers: { ...(!form && { 'Content-Type': 'application/json' }), 'Accept-Language': language, ...(token && { Authorization: `Bearer ${token}` }) }, body: form ? body : body ? JSON.stringify(body) : undefined });
  } catch { throw new ApiError(0, 'no_connection', language === 'ar' ? 'الخادم لا يستجيب. تحقق من الاتصال ثم حاول مرة أخرى.' : 'The server does not answer. Check the connection, then try again.'); }
  if (res.ok && !res.headers.get('content-type')?.includes('json')) return await res.blob() as T;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json.code ?? 'internal', json.message ?? '', json.details);
  return json as T;
}
type Tokens = { accessToken: string; expiresInSeconds: number };
const keep = (t: Tokens) => { access = { token: t.accessToken, until: Date.now() + (t.expiresInSeconds - 60) * 1000 }; return t.accessToken; };

/** One refresh at a time over all tabs, because each refresh cookie works only once. */
async function refresh(): Promise<string> {
  if (acting) { const t = await raw<Tokens & { refreshToken: string }>('POST', '/auth/refresh', { refreshToken: acting }); acting = t.refreshToken; return keep(t); }
  const run = async () => access && access.until > Date.now() ? access.token : keep(await raw<Tokens>('POST', '/auth/refresh', {}));
  return navigator.locks ? navigator.locks.request('freight-refresh', run) : run();
}
export async function token(): Promise<string> { return access && access.until > Date.now() ? access.token : refresh(); }

async function signed<T>(method: string, path: string, body?: unknown): Promise<T> {
  try { return await raw<T>(method, path, body, await token()); } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || !access) throw e;
    access = null; // blocked or signed out somewhere else: one more try decides
    return raw<T>(method, path, body, await token());
  }
}
/** `/orders/{id}` with `{ id, limit: 5 }` becomes `/orders/abc?limit=5`. */
export function urlOf(path: string, params: Params = {}): string {
  const rest = { ...params };
  const url = path.replace(/\{(\w+)\}/g, (_, k: string) => { const v = rest[k]; delete rest[k]; return encodeURIComponent(String(v)); });
  const query = new URLSearchParams(Object.entries(rest).flatMap(([k, v]) => v === undefined || v === null || v === '' ? [] : [[k, String(v)]])).toString();
  return query ? `${url}?${query}` : url;
}
export const api = {
  get: <P extends Path>(path: P, params?: Params) => signed<Answer<P>>('GET', urlOf(path, params)),
  post: <P extends Path>(path: P, body?: Input<P, 'post'>, params?: Params) => signed<Answer<P, 'post'>>('POST', urlOf(path, params), body),
  put: <P extends Path>(path: P, body?: Input<P, 'put'>, params?: Params) => signed<Answer<P, 'put'>>('PUT', urlOf(path, params), body),
  patch: <P extends Path>(path: P, body?: Input<P, 'patch'>, params?: Params) => signed<Answer<P, 'patch'>>('PATCH', urlOf(path, params), body),
  del: <P extends Path>(path: P, params?: Params) => signed<Answer<P, 'delete'>>('DELETE', urlOf(path, params)),
  upload: (file: File) => { const f = new FormData(); f.append('file', file); return signed<{ id: string; mimeType: string }>('POST', '/files', f); },
  blob: (path: string) => signed<Blob>('GET', path),
};
/** Opens a private PDF or photo in a new tab. The tab opens at once, because browsers block tabs that open later. */
export async function openFile(path: string) {
  const tab = window.open('', '_blank');
  try { const url = URL.createObjectURL(await api.blob(path)); if (tab) tab.location.href = url; else location.href = url; setTimeout(() => URL.revokeObjectURL(url), 60_000); } catch (e) { tab?.close(); throw e; }
}
export async function saveFile(path: string, name: string) {
  const url = URL.createObjectURL(await api.blob(path)), a = document.createElement('a');
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const auth = {
  login: (login: string, password: string) => raw<{ challengeId: string }>('POST', '/auth/login', { login, password }),
  verify: async (challengeId: string, code: string) => { keep(await raw<Tokens>('POST', '/auth/verify-code', { challengeId, code, client: 'web' })); },
  signUp: (body: Input<'/auth/sign-up', 'post'>) => raw('POST', '/auth/sign-up', body),
  forgot: (login: string) => raw<{ challengeId: string }>('POST', '/auth/forgot-password', { login }),
  reset: (challengeId: string, code: string, password: string) => raw('POST', '/auth/reset-password', { challengeId, code, password }),
  loginAs: async (id: string, reason: string) => { const t = await signed<Tokens & { refreshToken: string }>('POST', `/auth/login-as/${id}`, { reason }); acting = t.refreshToken; keep(t); remember(true); },
  stopActing: async () => { await signed('POST', '/auth/logout').catch(() => {}); acting = null; access = null; remember(false); },
  /** True once, when a reload has ended "Sign in as". */
  cameBack: () => { try { const was = sessionStorage.getItem('acting') === '1' && !acting; if (was) remember(false); return was; } catch { return false; } },
  logout: async () => { try { await signed('POST', '/auth/logout'); } finally { access = null; } },
  cities: () => raw<{ items: { id: number; nameEn: string; nameAr: string; lat: number; lng: number }[] }>('GET', '/cities').catch(() => ({ items: [] })),
  /** Only a developer computer has this route. Everywhere else the answer is empty. */
  localCode: async (login: string) => { try { return (await raw<{ items: { body: string }[] }>('GET', `/dev/messages?limit=1&recipient=${encodeURIComponent(login)}`)).items[0]?.body.match(/\d{6}/)?.[0] ?? null; } catch { return null; } },
};
