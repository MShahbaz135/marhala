import type { paths } from '@freight/api-types';
import Constants from 'expo-constants';
import { secret } from './secret';

/** In development the API runs on the same computer as Expo, so its address is known. A release needs EXPO_PUBLIC_API_URL. */
const host = Constants.expoConfig?.hostUri?.split(':')[0];
export const API = process.env.EXPO_PUBLIC_API_URL ?? `http://${host ?? 'localhost'}:4000`;
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) { super(message); }
  /** No connection or a broken server: worth trying again later. Everything else is a real "no". */
  get temporary() { return this.status === 0 || this.status >= 500 || this.status === 429; }
}
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Json<R> = R extends { content: { 'application/json': infer J } } ? J : unknown;
type Op<P extends keyof paths, M extends Method> = NonNullable<paths[P][M]>;
type Ok<O> = O extends { responses: infer R } ? R extends { 200: infer A } ? Json<A> : R extends { 201: infer B } ? Json<B> : R extends { 202: infer C } ? Json<C> : unknown : unknown;
type Strip<P> = P extends `/v1${infer R}` ? R : never;
export type Path = Strip<keyof paths & string>;
type Full<P extends Path> = `/v1${P}` & keyof paths;
export type Answer<P extends Path, M extends Method = 'get'> = Ok<Op<Full<P>, M>>;
export type Input<P extends Path, M extends Method> = Op<Full<P>, M> extends { requestBody: { content: { 'application/json': infer B } } } ? B : undefined;
export type Order = Answer<'/orders/{id}'>;
export type Params = Record<string, string | number | boolean | null | undefined>;

let access: { token: string; until: number } | null = null, language = 'en', refreshing: Promise<string> | null = null, signedOut: () => void = () => {};
export const setLanguage = (l: string) => { language = l; };
export const onSignedOut = (f: () => void) => { signedOut = f; };

async function raw<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const form = body instanceof FormData, stop = new AbortController(), timer = setTimeout(() => stop.abort(), form ? 60_000 : 20_000);
  try {
    const res = await fetch(`${API}/v1${path}`, { method, signal: stop.signal, headers: { ...(!form && { 'Content-Type': 'application/json' }), 'Accept-Language': language, ...(token && { Authorization: `Bearer ${token}` }) }, body: form ? body : body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, json.code ?? 'internal', json.message ?? '', json.details);
    return json as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'no_connection', language === 'ar' ? 'لا يوجد اتصال. حاول مرة أخرى.' : 'No connection. Try again.');
  } finally { clearTimeout(timer); }
}
type Tokens = { accessToken: string; expiresInSeconds: number; refreshToken: string };
const keep = (t: Tokens) => { access = { token: t.accessToken, until: Date.now() + (t.expiresInSeconds - 60) * 1000 }; secret.set(t.refreshToken); return t.accessToken; };
/** One refresh at a time, because each refresh key works only once. */
async function token(): Promise<string> {
  if (access && access.until > Date.now()) return access.token;
  refreshing ??= (async () => {
    const old = secret.get(); if (!old) throw new ApiError(401, 'unauthorized', '');
    try { return keep(await raw<Tokens>('POST', '/auth/refresh', { refreshToken: old })); } catch (e) { if ((e as ApiError).status === 401) { await secret.remove(); signedOut(); } throw e; }
  })().finally(() => { refreshing = null; });
  return refreshing;
}
async function signed<T>(method: string, path: string, body?: unknown): Promise<T> {
  try { return await raw<T>(method, path, body, await token()); } catch (e) {
    if ((e as ApiError).status !== 401 || !access) throw e;
    access = null; return raw<T>(method, path, body, await token());
  }
}
export const urlOf = (path: string, params: Params = {}) => {
  const rest = { ...params }, url = path.replace(/\{(\w+)\}/g, (_, k: string) => { const v = rest[k]; delete rest[k]; return encodeURIComponent(String(v)); });
  const query = Object.entries(rest).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');
  return query ? `${url}?${query}` : url;
};
export const api = {
  get: <P extends Path>(path: P, params?: Params) => signed<Answer<P>>('GET', urlOf(path, params)),
  post: <P extends Path>(path: P, body?: Input<P, 'post'>, params?: Params) => signed<Answer<P, 'post'>>('POST', urlOf(path, params), body),
  put: <P extends Path>(path: P, body?: Input<P, 'put'>, params?: Params) => signed<Answer<P, 'put'>>('PUT', urlOf(path, params), body),
  patch: <P extends Path>(path: P, body?: Input<P, 'patch'>, params?: Params) => signed<Answer<P, 'patch'>>('PATCH', urlOf(path, params), body),
  /** `uri` is a file on this phone. */
  async upload(uri: string): Promise<string> {
    const form = new FormData(), png = /\.png$|image\/png/i.test(uri.slice(0, 40) + uri.slice(-6));
    if (/^(blob|data):/.test(uri)) form.append('file', await (await fetch(uri)).blob(), png ? 'file.png' : 'file.jpg');
    else form.append('file', { uri, name: png ? 'file.png' : 'file.jpg', type: png ? 'image/png' : 'image/jpeg' } as unknown as Blob);
    return (await signed<{ id: string }>('POST', '/files', form)).id;
  },
};
export const auth = {
  signedIn: () => !!secret.get(),
  login: (login: string, password: string) => raw<{ challengeId: string }>('POST', '/auth/login', { login, password }),
  verify: async (challengeId: string, code: string) => { keep(await raw<Tokens>('POST', '/auth/verify-code', { challengeId, code, client: 'mobile' })); },
  logout: async () => { try { await signed('POST', '/auth/logout'); } catch { /* offline: the key is removed from this phone all the same */ } access = null; await secret.remove(); },
  /** Only a developer computer has this route. */
  localCode: async (login: string) => { try { return (await raw<{ items: { body: string }[] }>('GET', `/dev/messages?limit=1&recipient=${encodeURIComponent(login)}`)).items[0]?.body.match(/\d{6}/)?.[0] ?? null; } catch { return null; } },
};
