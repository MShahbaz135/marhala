import { createHash, randomBytes, randomInt } from 'node:crypto';
import { hash, verify } from 'argon2';
import { jwtVerify, SignJWT } from 'jose';
import { config } from '../config';

const key = new TextEncoder().encode(config.JWT_SECRET);
export const ACCESS_MINUTES = 15;
export const REFRESH_DAYS = 30;

export const hashPassword = (password: string) => hash(password, { type: 2, memoryCost: config.APP_ENV === 'test' ? 1024 : 19_456, timeCost: 2 });
export const checkPassword = (stored: string, password: string) => verify(stored, password);
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export const newSecret = () => randomBytes(32).toString('base64url');
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export const signAccess = (userId: string, sessionId: string) =>
  new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime(`${ACCESS_MINUTES}m`).setAudience('freight').sign(key);
export async function readAccess(token: string): Promise<{ userId: string; sessionId: string } | null> {
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'], audience: 'freight' });
    return { userId: payload.sub!, sessionId: payload.sid as string };
  } catch { return null; }
}
