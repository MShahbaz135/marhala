/** Signs in the way a phone does, and reads the code from the local message page. */
const API = process.env.API_URL ?? 'http://localhost:4000/v1';
if (!['localhost', '127.0.0.1'].includes(new URL(API).hostname)) throw new Error('These tools only talk to this computer.');

export async function call<T = any>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const res = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body ? JSON.stringify(body) : undefined }).catch(() => { throw new Error('The API is not answering. Is `pnpm dev` running?'); });
  const json = await res.json().catch(() => ({})) as T;
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(json)}`);
  return json;
}
export async function signIn(login: string, password: string): Promise<string> {
  const { challengeId } = await call('POST', '/auth/login', undefined, { login, password });
  const { items } = await call('GET', `/dev/messages?limit=1&recipient=${encodeURIComponent(login)}`);
  const { accessToken } = await call('POST', '/auth/verify-code', undefined, { challengeId, code: items[0].body.match(/\d{6}/)[0] });
  return accessToken;
}
